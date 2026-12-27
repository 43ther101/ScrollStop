package expo.modules.scrollstopscreentime

import android.app.AppOpsManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Process
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

class ScrollStopMonitorService : Service() {
  companion object {
    const val PREFS_NAME = "scrollstop_monitor_prefs"
    const val KEY_RESTRICTED_PACKAGES = "restricted_packages"
    const val KEY_IS_LOCKED_OUT = "is_locked_out"
    const val KEY_LOCKOUT_UNTIL_ISO = "lockout_until_iso"

    const val ACTION_START = "expo.modules.scrollstopscreentime.ACTION_START_MONITORING"
    const val ACTION_STOP = "expo.modules.scrollstopscreentime.ACTION_STOP_MONITORING"

    const val EXTRA_RESTRICTED_PACKAGES = "restricted_packages"
    const val EXTRA_IS_LOCKED_OUT = "is_locked_out"
    const val EXTRA_LOCKOUT_UNTIL_ISO = "lockout_until_iso"

    private const val CHANNEL_ID = "scrollstop_monitoring"
    private const val CHANNEL_NAME = "ScrollStop Monitoring"
    private const val NOTIFICATION_ID = 4102
    private const val POLL_INTERVAL_MS = 2000L
    private const val QUERY_WINDOW_MS = 10_000L
    private const val LOCKOUT_COOLDOWN_MS = 2500L

    @Volatile
    var isRunning: Boolean = false

    fun createLockoutIntent(context: Context, packageName: String, untilIso: String): Intent {
      val uri = Uri.parse(
        "scrollstop://lockout?app=${Uri.encode(packageName)}&until=${Uri.encode(untilIso)}"
      )
      return Intent(Intent.ACTION_VIEW, uri).apply {
        setPackage(context.packageName)
        addFlags(
          Intent.FLAG_ACTIVITY_NEW_TASK or
            Intent.FLAG_ACTIVITY_SINGLE_TOP or
            Intent.FLAG_ACTIVITY_CLEAR_TOP
        )
      }
    }

    fun hasUsageAccessPermission(context: Context): Boolean {
      val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
      val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        appOps.unsafeCheckOpNoThrow(
          AppOpsManager.OPSTR_GET_USAGE_STATS,
          Process.myUid(),
          context.packageName
        )
      } else {
        @Suppress("DEPRECATION")
        appOps.checkOpNoThrow(
          AppOpsManager.OPSTR_GET_USAGE_STATS,
          Process.myUid(),
          context.packageName
        )
      }
      return if (mode == AppOpsManager.MODE_DEFAULT) {
        context.checkCallingOrSelfPermission(android.Manifest.permission.PACKAGE_USAGE_STATS) ==
          PackageManager.PERMISSION_GRANTED
      } else {
        mode == AppOpsManager.MODE_ALLOWED
      }
    }
  }

  private val handler = Handler(Looper.getMainLooper())
  private var restrictedPackages: Set<String> = emptySet()
  private var isLockedOut: Boolean = false
  private var lockoutUntilIso: String = ""
  private var lastLockoutLaunchMs: Long = 0L

  private val pollRunnable = object : Runnable {
    override fun run() {
      pollForegroundApp()
      handler.postDelayed(this, POLL_INTERVAL_MS)
    }
  }

  override fun onCreate() {
    super.onCreate()
    createNotificationChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      stopMonitoring()
      return START_NOT_STICKY
    }

    loadOrUpdateConfig(intent)
    startAsForeground()
    isRunning = true

    handler.removeCallbacks(pollRunnable)
    handler.post(pollRunnable)

    return START_STICKY
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onDestroy() {
    handler.removeCallbacks(pollRunnable)
    isRunning = false
    super.onDestroy()
  }

  private fun stopMonitoring() {
    handler.removeCallbacks(pollRunnable)
    isRunning = false
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } else {
      @Suppress("DEPRECATION")
      stopForeground(true)
    }
    stopSelf()
  }

  private fun loadOrUpdateConfig(intent: Intent?) {
    val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val editor = prefs.edit()

    if (intent != null) {
      if (intent.hasExtra(EXTRA_RESTRICTED_PACKAGES)) {
        val packages = intent.getStringArrayListExtra(EXTRA_RESTRICTED_PACKAGES) ?: arrayListOf()
        restrictedPackages = packages.toSet()
        editor.putStringSet(KEY_RESTRICTED_PACKAGES, restrictedPackages)
      } else {
        restrictedPackages = prefs.getStringSet(KEY_RESTRICTED_PACKAGES, emptySet())?.toSet() ?: emptySet()
      }

      if (intent.hasExtra(EXTRA_IS_LOCKED_OUT)) {
        isLockedOut = intent.getBooleanExtra(EXTRA_IS_LOCKED_OUT, false)
        editor.putBoolean(KEY_IS_LOCKED_OUT, isLockedOut)
      } else {
        isLockedOut = prefs.getBoolean(KEY_IS_LOCKED_OUT, false)
      }

      if (intent.hasExtra(EXTRA_LOCKOUT_UNTIL_ISO)) {
        lockoutUntilIso = intent.getStringExtra(EXTRA_LOCKOUT_UNTIL_ISO) ?: ""
        editor.putString(KEY_LOCKOUT_UNTIL_ISO, lockoutUntilIso)
      } else {
        lockoutUntilIso = prefs.getString(KEY_LOCKOUT_UNTIL_ISO, "") ?: ""
      }
      editor.apply()
    } else {
      restrictedPackages = prefs.getStringSet(KEY_RESTRICTED_PACKAGES, emptySet())?.toSet() ?: emptySet()
      isLockedOut = prefs.getBoolean(KEY_IS_LOCKED_OUT, false)
      lockoutUntilIso = prefs.getString(KEY_LOCKOUT_UNTIL_ISO, "") ?: ""
    }
  }

  private fun startAsForeground() {
    val notification = buildMonitoringNotification()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      startForeground(
        NOTIFICATION_ID,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
      )
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
  }

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val channel = NotificationChannel(
        CHANNEL_ID,
        CHANNEL_NAME,
        NotificationManager.IMPORTANCE_LOW
      ).apply {
        description = "Keeps ScrollStop active to enforce your daily app limits."
        setShowBadge(false)
      }
      manager.createNotificationChannel(channel)
    }
  }

  private fun buildMonitoringNotification(): Notification {
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
    val pendingIntentFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    } else {
      PendingIntent.FLAG_UPDATE_CURRENT
    }
    val contentIntent = launchIntent?.let {
      PendingIntent.getActivity(this, 0, it, pendingIntentFlags)
    }

    val smallIcon = applicationInfo.icon.takeIf { it != 0 } ?: android.R.drawable.ic_lock_idle_lock
    val statusText = if (isLockedOut) {
      "Daily limit reached — restricted apps paused"
    } else {
      "Monitoring ${restrictedPackages.size} restricted app(s)"
    }

    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }

    return builder
      .setContentTitle("ScrollStop active")
      .setContentText(statusText)
      .setSmallIcon(smallIcon)
      .setOngoing(true)
      .apply {
        if (contentIntent != null) {
          setContentIntent(contentIntent)
        }
      }
      .build()
  }

  private fun pollForegroundApp() {
    // Re-read preferences so updates from the RN module take effect immediately
    val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    restrictedPackages = prefs.getStringSet(KEY_RESTRICTED_PACKAGES, emptySet())?.toSet() ?: emptySet()
    isLockedOut = prefs.getBoolean(KEY_IS_LOCKED_OUT, false)
    lockoutUntilIso = prefs.getString(KEY_LOCKOUT_UNTIL_ISO, "") ?: ""

    if (!isLockedOut || restrictedPackages.isEmpty()) {
      return
    }

    val now = System.currentTimeMillis()
    if (isLockoutExpired(lockoutUntilIso, now)) {
      return
    }

    if (!hasUsageAccessPermission(applicationContext)) {
      return
    }

    val foregroundPackage = detectForegroundPackage(now) ?: return
    if (foregroundPackage == applicationContext.packageName) {
      return
    }
    if (!restrictedPackages.contains(foregroundPackage)) {
      return
    }
    if (now - lastLockoutLaunchMs < LOCKOUT_COOLDOWN_MS) {
      return
    }

    lastLockoutLaunchMs = now
    launchLockoutScreen(foregroundPackage, lockoutUntilIso)
  }

  private fun detectForegroundPackage(nowMs: Long): String? {
    val usageStatsManager =
      getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return null
    val events = usageStatsManager.queryEvents(nowMs - QUERY_WINDOW_MS, nowMs) ?: return null
    val event = UsageEvents.Event()
    var lastPackage: String? = null
    var lastTimestamp = 0L

    val resumeEventType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      UsageEvents.Event.ACTIVITY_RESUMED
    } else {
      @Suppress("DEPRECATION")
      UsageEvents.Event.MOVE_TO_FOREGROUND
    }

    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      if (event.eventType == resumeEventType && event.timeStamp >= lastTimestamp) {
        lastTimestamp = event.timeStamp
        lastPackage = event.packageName
      }
    }

    return lastPackage
  }

  private fun isLockoutExpired(untilIso: String, nowMs: Long): Boolean {
    if (untilIso.isBlank()) {
      return false
    }
    val parsedMs = parseIsoTimestampMs(untilIso) ?: return false
    return parsedMs <= nowMs
  }

  private fun parseIsoTimestampMs(iso: String): Long? {
    val patterns = arrayOf(
      "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
      "yyyy-MM-dd'T'HH:mm:ss'Z'"
    )
    for (pattern in patterns) {
      try {
        val formatter = SimpleDateFormat(pattern, Locale.US).apply {
          timeZone = TimeZone.getTimeZone("UTC")
        }
        val parsed: Date? = formatter.parse(iso)
        if (parsed != null) {
          return parsed.time
        }
      } catch (_: Exception) {
        // Try next ISO format pattern
      }
    }
    return null
  }

  private fun launchLockoutScreen(targetPackage: String, untilIso: String) {
    val lockoutIntent = createLockoutIntent(applicationContext, targetPackage, untilIso)
    try {
      applicationContext.startActivity(lockoutIntent)
    } catch (_: Exception) {
      val fallbackIntent = packageManager.getLaunchIntentForPackage(applicationContext.packageName)
      if (fallbackIntent != null) {
        fallbackIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        try {
          applicationContext.startActivity(fallbackIntent)
        } catch (_: Exception) {
          // Avoid crashing the foreground service if the OS blocks background activity launch
        }
      }
    }
  }
}

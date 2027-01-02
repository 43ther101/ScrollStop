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
import android.os.PowerManager
import android.os.Process
import java.util.Calendar
import kotlin.math.max
import kotlin.math.min

class ScrollStopMonitorService : Service() {
  companion object {
    const val PREFS_NAME = "scrollstop_monitor_prefs"
    const val KEY_RESTRICTED_PACKAGES = "restricted_packages"
    const val KEY_IS_LOCKED_OUT = "is_locked_out"
    const val KEY_LOCKOUT_UNTIL_ISO = "lockout_until_iso"

    // Enforcement state synced from JS (syncEnforcementStateAsync / syncBonusMinutesAsync).
    const val KEY_DATE_KEY = "enf_date_key"
    const val KEY_REMAINING_BUDGET_MS = "enf_remaining_budget_ms"
    const val KEY_CAN_EARN_BONUS = "enf_can_earn_bonus"
    const val KEY_CONSUMED_MS = "enf_consumed_since_sync_ms"
    const val KEY_BONUS_REMAINING_MS = "enf_bonus_remaining_ms"
    const val KEY_BONUS_EXPIRES_ISO = "enf_bonus_expires_iso"

    const val DEFAULT_DAILY_BUDGET_MS = 120L * 60_000L

    const val ACTION_START = "expo.modules.scrollstopscreentime.ACTION_START_MONITORING"
    const val ACTION_STOP = "expo.modules.scrollstopscreentime.ACTION_STOP_MONITORING"

    const val EXTRA_RESTRICTED_PACKAGES = "restricted_packages"
    const val EXTRA_IS_LOCKED_OUT = "is_locked_out"
    const val EXTRA_LOCKOUT_UNTIL_ISO = "lockout_until_iso"

    private const val CHANNEL_ID = "scrollstop_monitoring"
    private const val CHANNEL_NAME = "ScrollStop Monitoring"
    private const val NOTIFICATION_ID = 4102
    private const val POLL_INTERVAL_MS = 2000L
    private const val MAX_TICK_CREDIT_MS = 5000L
    private const val EVENT_OVERLAP_MS = 1000L
    private const val MAX_EVENT_LOOKBACK_MS = 3_600_000L

    @Volatile
    var isRunning: Boolean = false

    fun currentDateKey(nowMs: Long = System.currentTimeMillis()): String {
      val cal = Calendar.getInstance().apply { timeInMillis = nowMs }
      return String.format(
        java.util.Locale.US,
        "%04d-%02d-%02d",
        cal.get(Calendar.YEAR),
        cal.get(Calendar.MONTH) + 1,
        cal.get(Calendar.DAY_OF_MONTH)
      )
    }

    private fun startOfLocalDayMs(nowMs: Long): Long {
      val cal = Calendar.getInstance().apply {
        timeInMillis = nowMs
        set(Calendar.HOUR_OF_DAY, 0)
        set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
      }
      return cal.timeInMillis
    }

    fun createLockoutIntent(context: Context, packageName: String, untilIso: String): Intent {
      val uri = Uri.parse(
        "scrollstop://lockout?pkg=${Uri.encode(packageName)}&until=${Uri.encode(untilIso)}"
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

  private var lastPollMs: Long = 0L
  private var lastEventQueryMs: Long = 0L
  private var lastProcessedEventTimeMs: Long = 0L
  private var currentForegroundPackage: String? = null
  private var currentForegroundClass: String? = null

  private val pollRunnable = object : Runnable {
    override fun run() {
      try {
        pollForegroundApp()
      } catch (_: Exception) {
        // Never let a single bad tick kill the monitoring loop.
      }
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

    lastPollMs = 0L
    handler.removeCallbacks(pollRunnable)
    handler.post(pollRunnable)

    return START_STICKY
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onDestroy() {
    handler.removeCallbacks(pollRunnable)
    LockoutOverlayManager.hide()
    isRunning = false
    super.onDestroy()
  }

  private fun stopMonitoring() {
    handler.removeCallbacks(pollRunnable)
    LockoutOverlayManager.hide()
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
        val untilIso = intent.getStringExtra(EXTRA_LOCKOUT_UNTIL_ISO) ?: ""
        editor.putString(KEY_LOCKOUT_UNTIL_ISO, untilIso)
      }
      editor.apply()
    } else {
      restrictedPackages = prefs.getStringSet(KEY_RESTRICTED_PACKAGES, emptySet())?.toSet() ?: emptySet()
      isLockedOut = prefs.getBoolean(KEY_IS_LOCKED_OUT, false)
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
      "Daily limit reached - restricted apps paused"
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

  /**
   * One 2-second enforcement tick. All state lives in SharedPreferences so the RN module's
   * syncEnforcementStateAsync / syncBonusMinutesAsync writes take effect on the next tick.
   */
  private fun pollForegroundApp() {
    val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val nowMs = System.currentTimeMillis()
    val elapsedMs = if (lastPollMs == 0L) {
      0L
    } else {
      min(max(0L, nowMs - lastPollMs), MAX_TICK_CREDIT_MS)
    }
    lastPollMs = nowMs

    restrictedPackages = prefs.getStringSet(KEY_RESTRICTED_PACKAGES, emptySet())?.toSet() ?: emptySet()
    var locked = prefs.getBoolean(KEY_IS_LOCKED_OUT, false)
    var consumedMs = prefs.getLong(KEY_CONSUMED_MS, 0L)
    var remainingBudgetMs = prefs.getLong(KEY_REMAINING_BUDGET_MS, DEFAULT_DAILY_BUDGET_MS)
    val canEarnBonus = prefs.getBoolean(KEY_CAN_EARN_BONUS, false)
    val storedDateKey = prefs.getString(KEY_DATE_KEY, "") ?: ""
    val todayKey = currentDateKey(nowMs)

    val editor = prefs.edit()
    var dirty = false

    if (storedDateKey != todayKey) {
      if (storedDateKey.isNotEmpty()) {
        // Local day rolled over: fresh budget, lock lifted, nothing consumed yet.
        locked = false
        consumedMs = 0L
        remainingBudgetMs = DEFAULT_DAILY_BUDGET_MS
        editor.putBoolean(KEY_IS_LOCKED_OUT, false)
        editor.putLong(KEY_CONSUMED_MS, 0L)
        editor.putLong(KEY_REMAINING_BUDGET_MS, DEFAULT_DAILY_BUDGET_MS)
        editor.putLong(KEY_BONUS_REMAINING_MS, 0L)
        editor.putString(KEY_BONUS_EXPIRES_ISO, "")
      }
      editor.putString(KEY_DATE_KEY, todayKey)
      dirty = true
    }

    val topPackage = if (hasUsageAccessPermission(applicationContext)) {
      updateForegroundPackage(nowMs)
    } else {
      null
    }

    val powerManager = getSystemService(Context.POWER_SERVICE) as? PowerManager
    val isInteractive = powerManager?.isInteractive ?: true

    val isRestrictedTop = topPackage != null &&
      topPackage != applicationContext.packageName &&
      restrictedPackages.contains(topPackage)

    if (!isInteractive || !isRestrictedTop || topPackage == null) {
      // Screen off, Home, ScrollStop, dialer, system UI, or any unrestricted app: never block.
      LockoutOverlayManager.hide()
      if (dirty) {
        editor.apply()
      }
      return
    }

    if (!locked) {
      consumedMs += elapsedMs
      editor.putLong(KEY_CONSUMED_MS, consumedMs)
      dirty = true
      if (consumedMs >= remainingBudgetMs) {
        locked = true
        editor.putBoolean(KEY_IS_LOCKED_OUT, true)
      }
    }

    if (dirty) {
      editor.apply()
    }

    if (locked) {
      LockoutOverlayManager.show(
        applicationContext,
        topPackage,
        resolveAppLabel(topPackage),
        canEarnBonus
      )
    } else {
      LockoutOverlayManager.hide()
    }
  }

  /**
   * Tracks the current foreground package incrementally from UsageEvents so a long session in
   * one app (no new events) is still detected.
   */
  private fun updateForegroundPackage(nowMs: Long): String? {
    val usageStatsManager =
      getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return currentForegroundPackage

    if (lastProcessedEventTimeMs > nowMs) {
      lastProcessedEventTimeMs = 0L
      lastEventQueryMs = 0L
    }

    val fromMs = if (lastEventQueryMs == 0L) {
      max(startOfLocalDayMs(nowMs), nowMs - MAX_EVENT_LOOKBACK_MS)
    } else {
      max(lastEventQueryMs - EVENT_OVERLAP_MS, nowMs - MAX_EVENT_LOOKBACK_MS)
    }
    val events = usageStatsManager.queryEvents(fromMs, nowMs) ?: return currentForegroundPackage
    lastEventQueryMs = nowMs

    val event = UsageEvents.Event()
    val resumedType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      UsageEvents.Event.ACTIVITY_RESUMED
    } else {
      @Suppress("DEPRECATION")
      UsageEvents.Event.MOVE_TO_FOREGROUND
    }
    val pausedType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      UsageEvents.Event.ACTIVITY_PAUSED
    } else {
      @Suppress("DEPRECATION")
      UsageEvents.Event.MOVE_TO_BACKGROUND
    }

    // Snapshot previous cutoff so EVENT_OVERLAP_MS never replays prior events, while same-ms
    // PAUSED + RESUMED pairs within a single query batch are both processed in order.
    val previousCutoffMs = lastProcessedEventTimeMs
    var newestEventTimeMs = lastProcessedEventTimeMs

    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      if (event.timeStamp <= previousCutoffMs) {
        continue
      }
      if (event.timeStamp > newestEventTimeMs) {
        newestEventTimeMs = event.timeStamp
      }
      val pkg = event.packageName ?: continue
      when (event.eventType) {
        resumedType -> {
          currentForegroundPackage = pkg
          currentForegroundClass = event.className
        }
        pausedType -> {
          if (
            currentForegroundPackage == pkg &&
            (currentForegroundClass == null ||
              event.className == null ||
              currentForegroundClass == event.className)
          ) {
            currentForegroundPackage = null
            currentForegroundClass = null
          }
        }
      }
    }
    lastProcessedEventTimeMs = newestEventTimeMs
    return currentForegroundPackage
  }

  private fun resolveAppLabel(targetPackage: String): String {
    return try {
      val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        packageManager.getApplicationInfo(targetPackage, PackageManager.ApplicationInfoFlags.of(0L))
      } else {
        @Suppress("DEPRECATION")
        packageManager.getApplicationInfo(targetPackage, 0)
      }
      packageManager.getApplicationLabel(info).toString().ifBlank { targetPackage }
    } catch (_: PackageManager.NameNotFoundException) {
      targetPackage
    }
  }
}

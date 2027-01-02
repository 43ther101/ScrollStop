package expo.modules.scrollstopscreentime

import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.max
import kotlin.math.min
import kotlin.math.round

class ScrollStopScreenTimeModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("ScrollStopScreenTime")

    AsyncFunction("checkPermissionsAsync") {
      val usageAccessGranted = ScrollStopMonitorService.hasUsageAccessPermission(context)
      val overlayGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        Settings.canDrawOverlays(context)
      } else {
        true
      }
      val batteryOptimizationIgnored = isIgnoringBatteryOptimizations()

      return@AsyncFunction mapOf(
        "usageAccessGranted" to usageAccessGranted,
        "overlayGranted" to overlayGranted,
        "batteryOptimizationIgnored" to batteryOptimizationIgnored,
        "allRequiredGranted" to (usageAccessGranted && overlayGranted),
        "platformSupported" to true
      )
    }

    AsyncFunction("openUsageAccessSettingsAsync") {
      openSettingsIntent(
        primaryAction = Settings.ACTION_USAGE_ACCESS_SETTINGS,
        packageUri = Uri.parse("package:${context.packageName}"),
        fallbackAction = Settings.ACTION_USAGE_ACCESS_SETTINGS
      )
    }

    AsyncFunction("openOverlaySettingsAsync") {
      val action = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        Settings.ACTION_MANAGE_OVERLAY_PERMISSION
      } else {
        Settings.ACTION_APPLICATION_DETAILS_SETTINGS
      }
      openSettingsIntent(
        primaryAction = action,
        packageUri = Uri.parse("package:${context.packageName}"),
        fallbackAction = Settings.ACTION_APPLICATION_DETAILS_SETTINGS
      )
    }

    AsyncFunction("openBatteryOptimizationSettingsAsync") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        openSettingsIntent(
          primaryAction = Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
          packageUri = Uri.parse("package:${context.packageName}"),
          fallbackAction = Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS
        )
      } else {
        false
      }
    }

    AsyncFunction("getInstalledAppsAsync") {
      return@AsyncFunction queryInstalledLaunchableApps()
    }

    AsyncFunction("getUsageStatsAsync") { dateKey: String ->
      return@AsyncFunction queryDailyUsageStats(dateKey)
    }

    AsyncFunction("startMonitoringServiceAsync") {
        restrictedPackages: List<String>,
        isLockedOut: Boolean,
        lockoutUntilIso: String? ->
      val prefs = context.getSharedPreferences(
        ScrollStopMonitorService.PREFS_NAME,
        Context.MODE_PRIVATE
      )
      prefs.edit()
        .putStringSet(ScrollStopMonitorService.KEY_RESTRICTED_PACKAGES, restrictedPackages.toSet())
        .putBoolean(ScrollStopMonitorService.KEY_IS_LOCKED_OUT, isLockedOut)
        .putString(ScrollStopMonitorService.KEY_LOCKOUT_UNTIL_ISO, lockoutUntilIso ?: "")
        .apply()

      val serviceIntent = Intent(context, ScrollStopMonitorService::class.java).apply {
        action = ScrollStopMonitorService.ACTION_START
        putStringArrayListExtra(
          ScrollStopMonitorService.EXTRA_RESTRICTED_PACKAGES,
          ArrayList(restrictedPackages)
        )
        putExtra(ScrollStopMonitorService.EXTRA_IS_LOCKED_OUT, isLockedOut)
        putExtra(ScrollStopMonitorService.EXTRA_LOCKOUT_UNTIL_ISO, lockoutUntilIso ?: "")
      }

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(serviceIntent)
      } else {
        context.startService(serviceIntent)
      }
      return@AsyncFunction true
    }

    AsyncFunction("stopMonitoringServiceAsync") {
      val serviceIntent = Intent(context, ScrollStopMonitorService::class.java).apply {
        action = ScrollStopMonitorService.ACTION_STOP
      }
      context.stopService(serviceIntent)
      return@AsyncFunction true
    }

    AsyncFunction("triggerLockoutAsync") { appId: String, untilIso: String ->
      val prefs = context.getSharedPreferences(
        ScrollStopMonitorService.PREFS_NAME,
        Context.MODE_PRIVATE
      )
      prefs.edit()
        .putString(ScrollStopMonitorService.KEY_DATE_KEY, ScrollStopMonitorService.currentDateKey())
        .putBoolean(ScrollStopMonitorService.KEY_IS_LOCKED_OUT, true)
        .putString(ScrollStopMonitorService.KEY_LOCKOUT_UNTIL_ISO, untilIso)
        .apply()

      val lockoutIntent = ScrollStopMonitorService.createLockoutIntent(context, appId, untilIso)
      try {
        context.startActivity(lockoutIntent)
      } catch (_: Exception) {
        val fallbackIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
        if (fallbackIntent != null) {
          fallbackIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
          context.startActivity(fallbackIntent)
        }
      }
      return@AsyncFunction true
    }

    AsyncFunction("isMonitoringServiceRunningAsync") {
      return@AsyncFunction ScrollStopMonitorService.isRunning
    }

    AsyncFunction("syncEnforcementStateAsync") { state: Map<String, Any> ->
      return@AsyncFunction syncEnforcementState(state)
    }

    AsyncFunction("getEnforcementStateAsync") {
      return@AsyncFunction getEnforcementState()
    }

    AsyncFunction("syncBonusMinutesAsync") { bonusMinutesRemaining: Int, expiresAtIso: String ->
      return@AsyncFunction syncBonusMinutes(bonusMinutesRemaining, expiresAtIso)
    }

    Function("getDeviceManufacturer") {
      return@Function Build.MANUFACTURER ?: ""
    }
  }

  private fun getEnforcementState(): Map<String, Any> {
    val prefs = context.getSharedPreferences(
      ScrollStopMonitorService.PREFS_NAME,
      Context.MODE_PRIVATE
    )
    val dateKey = prefs.getString(ScrollStopMonitorService.KEY_DATE_KEY, "") ?: ""
    val isLockedOut = prefs.getBoolean(ScrollStopMonitorService.KEY_IS_LOCKED_OUT, false)
    val remainingBudgetMs = prefs.getLong(
      ScrollStopMonitorService.KEY_REMAINING_BUDGET_MS,
      ScrollStopMonitorService.DEFAULT_DAILY_BUDGET_MS
    )
    val consumedMs = prefs.getLong(ScrollStopMonitorService.KEY_CONSUMED_MS, 0L)

    return mapOf(
      "dateKey" to dateKey,
      "isLockedOut" to isLockedOut,
      "remainingBudgetMs" to remainingBudgetMs,
      "consumedMs" to consumedMs
    )
  }

  private fun syncEnforcementState(state: Map<String, Any>): Boolean {
    val dateKey = state["dateKey"] as? String ?: return false
    val restricted = (state["restrictedPackages"] as? List<*>)
      ?.filterIsInstance<String>()
      ?.toSet()
      ?: emptySet()
    val remainingBudgetMs = max(0L, (state["remainingBudgetMs"] as? Number)?.toLong() ?: return false)
    val isLockedOut = state["isLockedOut"] as? Boolean ?: false
    val canEarnBonus = state["canEarnBonus"] as? Boolean ?: false

    val prefs = context.getSharedPreferences(
      ScrollStopMonitorService.PREFS_NAME,
      Context.MODE_PRIVATE
    )
    val previousDateKey = prefs.getString(ScrollStopMonitorService.KEY_DATE_KEY, "") ?: ""
    val previousLocked = prefs.getBoolean(ScrollStopMonitorService.KEY_IS_LOCKED_OUT, false)
    val previousRemainingMs = prefs.getLong(ScrollStopMonitorService.KEY_REMAINING_BUDGET_MS, -1L)

    // A lock set natively (real-time countdown) is sticky within the day until the JS budget
    // genuinely grows (bonus) - a stale JS snapshot must not lift it.
    val keepNativeLock = previousDateKey == dateKey &&
      previousLocked &&
      !isLockedOut &&
      remainingBudgetMs <= previousRemainingMs

    val editor = prefs.edit()
      .putString(ScrollStopMonitorService.KEY_DATE_KEY, dateKey)
      .putStringSet(ScrollStopMonitorService.KEY_RESTRICTED_PACKAGES, restricted)
      .putBoolean(ScrollStopMonitorService.KEY_CAN_EARN_BONUS, canEarnBonus)
    if (!keepNativeLock) {
      editor
        .putLong(ScrollStopMonitorService.KEY_REMAINING_BUDGET_MS, remainingBudgetMs)
        .putBoolean(ScrollStopMonitorService.KEY_IS_LOCKED_OUT, isLockedOut)
        .putLong(ScrollStopMonitorService.KEY_CONSUMED_MS, 0L)
    }
    editor.apply()

    if (!isLockedOut && !keepNativeLock) {
      LockoutOverlayManager.hide()
    }
    return true
  }

  /**
   * A bonus hour is only earnable once the base budget is exhausted, so while it is active the
   * bonus minutes are the entire remaining budget.
   */
  private fun syncBonusMinutes(bonusMinutesRemaining: Int, expiresAtIso: String): Boolean {
    val bonusMs = max(0, bonusMinutesRemaining).toLong() * 60_000L
    val editor = context.getSharedPreferences(
      ScrollStopMonitorService.PREFS_NAME,
      Context.MODE_PRIVATE
    ).edit()
      .putLong(ScrollStopMonitorService.KEY_BONUS_REMAINING_MS, bonusMs)
      .putString(ScrollStopMonitorService.KEY_BONUS_EXPIRES_ISO, expiresAtIso)

    if (bonusMinutesRemaining > 0) {
      editor
        .putBoolean(ScrollStopMonitorService.KEY_IS_LOCKED_OUT, false)
        .putLong(ScrollStopMonitorService.KEY_REMAINING_BUDGET_MS, bonusMs)
        .putLong(ScrollStopMonitorService.KEY_CONSUMED_MS, 0L)
    }
    editor.apply()

    if (bonusMinutesRemaining > 0) {
      LockoutOverlayManager.hide()
    }
    return true
  }

  private fun isIgnoringBatteryOptimizations(): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
      return true
    }
    val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
    return powerManager?.isIgnoringBatteryOptimizations(context.packageName) ?: false
  }

  private fun openSettingsIntent(
    primaryAction: String,
    packageUri: Uri,
    fallbackAction: String
  ): Boolean {
    val withUri = Intent(primaryAction, packageUri).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    try {
      context.startActivity(withUri)
      return true
    } catch (_: ActivityNotFoundException) {
      // Fall through to plain intent without package URI
    } catch (_: SecurityException) {
      // Fall through to fallback intent
    }

    val fallback = Intent(fallbackAction).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    return try {
      context.startActivity(fallback)
      true
    } catch (_: ActivityNotFoundException) {
      false
    } catch (_: SecurityException) {
      false
    }
  }

  private fun queryInstalledLaunchableApps(): List<Map<String, Any>> {
    val pm = context.packageManager
    val launcherIntent = Intent(Intent.ACTION_MAIN, null).apply {
      addCategory(Intent.CATEGORY_LAUNCHER)
    }

    val resolveInfos = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      pm.queryIntentActivities(
        launcherIntent,
        PackageManager.ResolveInfoFlags.of(0L)
      )
    } else {
      @Suppress("DEPRECATION")
      pm.queryIntentActivities(launcherIntent, 0)
    }

    val ownPackage = context.packageName
    val appsByPackage = linkedMapOf<String, Map<String, Any>>()

    for (resolveInfo in resolveInfos) {
      val activityInfo = resolveInfo.activityInfo ?: continue
      val packageName = activityInfo.packageName ?: continue
      if (packageName == ownPackage || appsByPackage.containsKey(packageName)) {
        continue
      }

      val appInfo = activityInfo.applicationInfo
      val label = resolveInfo.loadLabel(pm)?.toString()?.trim().orEmpty()
      val appName = if (label.isNotEmpty()) label else packageName
      val isSystemApp = (appInfo.flags and ApplicationInfo.FLAG_SYSTEM) != 0
      val category = classifyAppCategory(packageName, appName, appInfo)

      appsByPackage[packageName] = mapOf(
        "packageName" to packageName,
        "appName" to appName,
        "category" to category,
        "isSystemApp" to isSystemApp
      )
    }

    return appsByPackage.values.sortedBy {
      (it["appName"] as? String)?.lowercase(Locale.getDefault()) ?: ""
    }
  }

  private fun queryDailyUsageStats(dateKey: String): List<Map<String, Any>> {
    if (!ScrollStopMonitorService.hasUsageAccessPermission(context)) {
      return emptyList()
    }

    val range = parseLocalDayRange(dateKey) ?: return emptyList()
    val startMs = range.first
    val nowMs = System.currentTimeMillis()
    val endMs = min(nowMs, range.second)
    if (endMs <= startMs) {
      return emptyList()
    }

    val usageStatsManager =
      context.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return emptyList()
    val pm = context.packageManager
    val ownPackage = context.packageName

    val aggregated = queryEventBasedUsage(usageStatsManager, startMs, endMs, ownPackage)
    if (aggregated.isNotEmpty()) {
      return aggregated.values
        .filter { it.totalMs >= 1000L }
        .map { stats -> buildUsageRecordMap(pm, dateKey, stats) }
        .sortedByDescending { (it["minutesUsed"] as? Int) ?: 0 }
    }

    // Fallback to daily buckets when queryEvents returns no foreground intervals
    val dailyStats = usageStatsManager.queryUsageStats(
      UsageStatsManager.INTERVAL_DAILY,
      startMs,
      endMs
    ) ?: return emptyList()

    val fallbackByPackage = linkedMapOf<String, MutableUsageAccumulator>()
    for (entry in dailyStats) {
      val pkg = entry.packageName ?: continue
      if (pkg == ownPackage || entry.totalTimeInForeground < 1000L) {
        continue
      }
      val acc = fallbackByPackage.getOrPut(pkg) { MutableUsageAccumulator(pkg) }
      acc.totalMs += entry.totalTimeInForeground
      acc.sessionCount = max(acc.sessionCount, 1)
      if (entry.firstTimeStamp > 0L) {
        acc.firstUsedMs = if (acc.firstUsedMs == 0L) entry.firstTimeStamp else min(acc.firstUsedMs, entry.firstTimeStamp)
      }
      if (entry.lastTimeUsed > 0L) {
        acc.lastUsedMs = max(acc.lastUsedMs, entry.lastTimeUsed)
        val hour = getLocalHour(entry.lastTimeUsed)
        acc.hourDurationsMs[hour] = acc.hourDurationsMs[hour] + entry.totalTimeInForeground
      }
    }

    return fallbackByPackage.values
      .map { stats -> buildUsageRecordMap(pm, dateKey, stats) }
      .sortedByDescending { (it["minutesUsed"] as? Int) ?: 0 }
  }

  private data class MutableUsageAccumulator(
    val packageName: String,
    var totalMs: Long = 0L,
    var sessionCount: Int = 0,
    var firstUsedMs: Long = 0L,
    var lastUsedMs: Long = 0L,
    val hourDurationsMs: LongArray = LongArray(24)
  )

  private fun queryEventBasedUsage(
    usageStatsManager: UsageStatsManager,
    startMs: Long,
    endMs: Long,
    ownPackage: String
  ): Map<String, MutableUsageAccumulator> {
    val events = usageStatsManager.queryEvents(startMs, endMs) ?: return emptyMap()
    val event = UsageEvents.Event()

    val activeStartByPackage = mutableMapOf<String, Long>()
    val statsByPackage = linkedMapOf<String, MutableUsageAccumulator>()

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

    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      val pkg = event.packageName ?: continue
      if (pkg == ownPackage) {
        continue
      }

      when (event.eventType) {
        resumedType -> {
          val acc = statsByPackage.getOrPut(pkg) { MutableUsageAccumulator(pkg) }
          acc.sessionCount += 1
          if (acc.firstUsedMs == 0L) {
            acc.firstUsedMs = event.timeStamp
          }
          acc.lastUsedMs = max(acc.lastUsedMs, event.timeStamp)
          activeStartByPackage[pkg] = event.timeStamp
        }
        pausedType -> {
          val sessionStart = activeStartByPackage.remove(pkg) ?: continue
          if (event.timeStamp > sessionStart) {
            val acc = statsByPackage.getOrPut(pkg) { MutableUsageAccumulator(pkg) }
            val duration = event.timeStamp - sessionStart
            acc.totalMs += duration
            acc.lastUsedMs = max(acc.lastUsedMs, event.timeStamp)
            val hour = getLocalHour(sessionStart)
            acc.hourDurationsMs[hour] = acc.hourDurationsMs[hour] + duration
          }
        }
      }
    }

    // Close any app still active at endMs
    for ((pkg, sessionStart) in activeStartByPackage) {
      if (endMs > sessionStart) {
        val acc = statsByPackage.getOrPut(pkg) { MutableUsageAccumulator(pkg) }
        val duration = endMs - sessionStart
        acc.totalMs += duration
        acc.lastUsedMs = max(acc.lastUsedMs, endMs)
        val hour = getLocalHour(sessionStart)
        acc.hourDurationsMs[hour] = acc.hourDurationsMs[hour] + duration
      }
    }

    return statsByPackage
  }

  private fun buildUsageRecordMap(
    pm: PackageManager,
    dateKey: String,
    stats: MutableUsageAccumulator
  ): Map<String, Any> {
    val appInfo = getApplicationInfoOrNull(pm, stats.packageName)
    val appName = if (appInfo != null) {
      pm.getApplicationLabel(appInfo)?.toString()?.trim().orEmpty().ifEmpty { stats.packageName }
    } else {
      stats.packageName
    }
    val category = classifyAppCategory(stats.packageName, appName, appInfo)
    val minutesUsed = round(stats.totalMs / 60_000.0).toInt()
    val lastUsedMs = if (stats.lastUsedMs > 0L) stats.lastUsedMs else System.currentTimeMillis()
    val firstUsedMs = if (stats.firstUsedMs > 0L) stats.firstUsedMs else lastUsedMs
    val peakHour = findPeakHour(stats.hourDurationsMs)

    return mapOf(
      "packageName" to stats.packageName,
      "appName" to appName,
      "category" to category,
      "dateKey" to dateKey,
      "minutesUsed" to minutesUsed,
      "sessionCount" to max(1, stats.sessionCount),
      "firstUsedIso" to formatIsoUtc(firstUsedMs),
      "lastUsedIso" to formatIsoUtc(lastUsedMs),
      "peakHour" to peakHour
    )
  }

  private fun getApplicationInfoOrNull(pm: PackageManager, packageName: String): ApplicationInfo? {
    return try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        pm.getApplicationInfo(packageName, PackageManager.ApplicationInfoFlags.of(0L))
      } else {
        @Suppress("DEPRECATION")
        pm.getApplicationInfo(packageName, 0)
      }
    } catch (_: PackageManager.NameNotFoundException) {
      null
    }
  }

  private fun parseLocalDayRange(dateKey: String): Pair<Long, Long>? {
    val parts = dateKey.split("-")
    if (parts.size != 3) {
      return null
    }
    val year = parts[0].toIntOrNull() ?: return null
    val month = parts[1].toIntOrNull() ?: return null
    val day = parts[2].toIntOrNull() ?: return null
    if (month !in 1..12 || day !in 1..31) {
      return null
    }

    val startCalendar = Calendar.getInstance().apply {
      set(Calendar.YEAR, year)
      set(Calendar.MONTH, month - 1)
      set(Calendar.DAY_OF_MONTH, day)
      set(Calendar.HOUR_OF_DAY, 0)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    val endCalendar = (startCalendar.clone() as Calendar).apply {
      add(Calendar.DAY_OF_MONTH, 1)
    }
    return Pair(startCalendar.timeInMillis, endCalendar.timeInMillis)
  }

  private fun getLocalHour(timestampMs: Long): Int {
    val cal = Calendar.getInstance().apply {
      timeInMillis = timestampMs
    }
    return cal.get(Calendar.HOUR_OF_DAY).coerceIn(0, 23)
  }

  private fun findPeakHour(hourDurationsMs: LongArray): Int {
    var bestHour = 0
    var bestDuration = -1L
    for (hour in hourDurationsMs.indices) {
      if (hourDurationsMs[hour] > bestDuration) {
        bestDuration = hourDurationsMs[hour]
        bestHour = hour
      }
    }
    return bestHour
  }

  private fun formatIsoUtc(timestampMs: Long): String {
    val formatter = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
      timeZone = TimeZone.getTimeZone("UTC")
    }
    return formatter.format(Date(timestampMs))
  }

  private fun classifyAppCategory(
    packageName: String,
    appName: String,
    appInfo: ApplicationInfo?
  ): String {
    val pkg = packageName.lowercase(Locale.US)
    val label = appName.lowercase(Locale.US)

    if (
      pkg.contains("instagram") ||
      pkg.contains("facebook") ||
      pkg.contains("twitter") ||
      pkg.contains("reddit") ||
      pkg.contains("snapchat") ||
      pkg.contains("tiktok") ||
      pkg.contains("musically") ||
      pkg.contains("threads") ||
      pkg.contains("pinterest") ||
      pkg.contains("tumblr") ||
      pkg.contains("linkedin")
    ) {
      return "social"
    }
    if (
      pkg.contains("youtube") ||
      pkg.contains("netflix") ||
      pkg.contains("twitch") ||
      pkg.contains("vimeo") ||
      pkg.contains("disney") ||
      pkg.contains("hulu") ||
      pkg.contains("primevideo") ||
      pkg.contains("video")
    ) {
      return "video"
    }
    if (
      pkg.contains("whatsapp") ||
      pkg.contains("telegram") ||
      pkg.contains("discord") ||
      pkg.contains("messenger") ||
      pkg.contains("signal") ||
      pkg.contains("viber") ||
      pkg.contains("slack")
    ) {
      return "messaging"
    }
    if (
      pkg.contains("game") ||
      pkg.contains("roblox") ||
      pkg.contains("minecraft") ||
      pkg.contains("supercell") ||
      pkg.contains("genshin") ||
      label.contains("game")
    ) {
      return "gaming"
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && appInfo != null) {
      return when (appInfo.category) {
        ApplicationInfo.CATEGORY_SOCIAL -> "social"
        ApplicationInfo.CATEGORY_VIDEO -> "video"
        ApplicationInfo.CATEGORY_GAME -> "gaming"
        ApplicationInfo.CATEGORY_AUDIO -> "entertainment"
        else -> "other"
      }
    }

    return "other"
  }
}

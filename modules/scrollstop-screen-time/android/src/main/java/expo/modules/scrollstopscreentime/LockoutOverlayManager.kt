package expo.modules.scrollstopscreentime

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Strict hard-lock overlay. All view/window state is only touched on the main thread;
 * public entry points marshal onto it through [runOnMain].
 */
object LockoutOverlayManager {
  private const val LOCKOUT_CHANNEL_ID = "scrollstop_lockout"
  private const val LOCKOUT_CHANNEL_NAME = "ScrollStop Lockout"
  private const val LOCKOUT_NOTIFICATION_ID = 4103
  private const val OVERLAY_DISMISS_DELAY_MS = 250L
  private const val DISMISS_COOLDOWN_MS = 1500L

  private val mainHandler = Handler(Looper.getMainLooper())

  private var overlayView: View? = null
  private var windowManager: WindowManager? = null
  private var shownPackage: String? = null
  private var shownCanEarnBonus: Boolean = false
  private var notifiedPackage: String? = null
  private var appContext: Context? = null
  private var dismissCooldownUntilElapsedMs: Long = 0L
  private var isDismissing: Boolean = false
  private val delayedRemoveRunnable = Runnable { removeOverlayOnMain() }

  fun buildLockoutDeepLinkIntent(context: Context, targetPackage: String, action: String): Intent {
    val uri = Uri.parse(
      "scrollstop://lockout?pkg=${Uri.encode(targetPackage)}&action=${Uri.encode(action)}"
    )
    return Intent(Intent.ACTION_VIEW, uri).apply {
      setPackage(context.packageName)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    }
  }

  fun show(context: Context, targetPackage: String, appLabel: String, canEarnBonus: Boolean) {
    val app = context.applicationContext
    runOnMain { showOnMain(app, targetPackage, appLabel, canEarnBonus) }
  }

  fun hide() {
    runOnMain { hideOnMain() }
  }

  private fun runOnMain(block: () -> Unit) {
    if (Looper.myLooper() == Looper.getMainLooper()) {
      block()
    } else {
      mainHandler.post(block)
    }
  }

  private fun showOnMain(
    context: Context,
    targetPackage: String,
    appLabel: String,
    canEarnBonus: Boolean
  ) {
    appContext = context
    if (SystemClock.elapsedRealtime() < dismissCooldownUntilElapsedMs) {
      return
    }
    if (
      overlayView != null &&
      shownPackage == targetPackage &&
      shownCanEarnBonus == canEarnBonus
    ) {
      return
    }
    removeOverlayOnMain()

    val canDraw = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(context)
    if (!canDraw) {
      postFallbackNotification(context, targetPackage, appLabel)
      return
    }

    val wm = context.getSystemService(Context.WINDOW_SERVICE) as? WindowManager
    if (wm == null) {
      postFallbackNotification(context, targetPackage, appLabel)
      return
    }

    val view = buildOverlayView(context, targetPackage, appLabel, canEarnBonus)
    val overlayType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
    } else {
      @Suppress("DEPRECATION")
      WindowManager.LayoutParams.TYPE_PHONE
    }
    val params = WindowManager.LayoutParams(
      ViewGroup.LayoutParams.MATCH_PARENT,
      ViewGroup.LayoutParams.MATCH_PARENT,
      overlayType,
      WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
        WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS or
        WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
      PixelFormat.OPAQUE
    ).apply {
      gravity = Gravity.TOP or Gravity.START
    }

    try {
      wm.addView(view, params)
    } catch (_: Exception) {
      // Permission revoked mid-flight or window token rejected: degrade to notification.
      postFallbackNotification(context, targetPackage, appLabel)
      return
    }

    windowManager = wm
    overlayView = view
    shownPackage = targetPackage
    shownCanEarnBonus = canEarnBonus
    view.post { view.requestFocus() }
  }

  private fun hideOnMain() {
    removeOverlayOnMain()
    notifiedPackage = null
    val context = appContext
    if (context != null) {
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
      manager?.cancel(LOCKOUT_NOTIFICATION_ID)
    }
  }

  private fun removeOverlayOnMain() {
    mainHandler.removeCallbacks(delayedRemoveRunnable)
    isDismissing = false
    val view = overlayView
    val wm = windowManager
    overlayView = null
    windowManager = null
    shownPackage = null
    shownCanEarnBonus = false
    if (view != null && wm != null) {
      try {
        wm.removeViewImmediate(view)
      } catch (_: Exception) {
        // View already detached.
      }
    }
  }

  private fun goHome(context: Context) {
    if (isDismissing) {
      return
    }
    isDismissing = true
    dismissCooldownUntilElapsedMs = SystemClock.elapsedRealtime() + DISMISS_COOLDOWN_MS

    // Launch Home FIRST while the overlay window is still visible (preserves Android BAL exemption).
    val homeIntent = Intent(Intent.ACTION_MAIN)
      .addCategory(Intent.CATEGORY_HOME)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    try {
      context.startActivity(homeIntent)
    } catch (_: Exception) {
      // Proceed to delayed overlay removal.
    }
    mainHandler.removeCallbacks(delayedRemoveRunnable)
    mainHandler.postDelayed(delayedRemoveRunnable, OVERLAY_DISMISS_DELAY_MS)
  }

  private fun openLockoutScreen(context: Context, targetPackage: String) {
    if (isDismissing) {
      return
    }
    isDismissing = true
    dismissCooldownUntilElapsedMs = SystemClock.elapsedRealtime() + DISMISS_COOLDOWN_MS

    // Launch ScrollStop FIRST while the overlay window is still visible (preserves Android BAL exemption).
    try {
      context.startActivity(buildLockoutDeepLinkIntent(context, targetPackage, "tasks"))
    } catch (_: Exception) {
      val fallback = context.packageManager.getLaunchIntentForPackage(context.packageName)
      if (fallback != null) {
        fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        try {
          context.startActivity(fallback)
        } catch (_: Exception) {
          // Background launch blocked by the OS.
        }
      }
    }
    mainHandler.removeCallbacks(delayedRemoveRunnable)
    mainHandler.postDelayed(delayedRemoveRunnable, OVERLAY_DISMISS_DELAY_MS)
  }

  private class OverlayRoot(context: Context, private val onBack: () -> Unit) :
    FrameLayout(context) {
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
      if (event.keyCode == KeyEvent.KEYCODE_BACK) {
        if (event.action == KeyEvent.ACTION_UP) {
          onBack()
        }
        return true
      }
      return super.dispatchKeyEvent(event)
    }

    // Swallow every touch so nothing reaches the restricted app underneath.
    override fun onTouchEvent(event: android.view.MotionEvent): Boolean = true
  }

  private fun dp(context: Context, value: Int): Int {
    return (value * context.resources.displayMetrics.density).toInt()
  }

  private fun roundedBackground(context: Context, color: Int): GradientDrawable {
    return GradientDrawable().apply {
      shape = GradientDrawable.RECTANGLE
      cornerRadius = dp(context, 14).toFloat()
      setColor(color)
    }
  }

  private fun buildOverlayView(
    context: Context,
    targetPackage: String,
    appLabel: String,
    canEarnBonus: Boolean
  ): View {
    val root = OverlayRoot(context) { goHome(context) }
    root.setBackgroundColor(Color.parseColor("#0B1120"))
    root.isClickable = true
    root.isFocusable = true
    root.isFocusableInTouchMode = true

    val column = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setPadding(dp(context, 28), dp(context, 48), dp(context, 28), dp(context, 48))
    }

    val title = TextView(context).apply {
      text = if (canEarnBonus) "Daily Limit Reached" else "Daily Limit Reached - Resets at Midnight"
      setTextColor(Color.parseColor("#F8FAFC"))
      textSize = 26f
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
    }
    val appLine = TextView(context).apply {
      text = "$appLabel is blocked for today"
      setTextColor(Color.parseColor("#94A3B8"))
      textSize = 16f
      gravity = Gravity.CENTER
      setPadding(0, dp(context, 12), 0, dp(context, 32))
    }
    column.addView(
      title,
      LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
      )
    )
    column.addView(
      appLine,
      LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
      )
    )

    if (canEarnBonus) {
      val earnButton = Button(context).apply {
        text = "Earn +60m"
        isAllCaps = false
        textSize = 16f
        typeface = Typeface.DEFAULT_BOLD
        setTextColor(Color.parseColor("#0B1120"))
        background = roundedBackground(context, Color.parseColor("#818CF8"))
        setOnClickListener { openLockoutScreen(context, targetPackage) }
      }
      column.addView(
        earnButton,
        LinearLayout.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          dp(context, 52)
        ).apply { bottomMargin = dp(context, 12) }
      )
    }

    val closeButton = Button(context).apply {
      text = "Close App"
      isAllCaps = false
      textSize = 16f
      typeface = Typeface.DEFAULT_BOLD
      setTextColor(Color.parseColor("#F8FAFC"))
      background = roundedBackground(context, Color.parseColor("#1E293B"))
      setOnClickListener { goHome(context) }
    }
    column.addView(
      closeButton,
      LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(context, 52))
    )

    root.addView(
      column,
      FrameLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT
      )
    )
    return root
  }

  private fun postFallbackNotification(context: Context, targetPackage: String, appLabel: String) {
    if (notifiedPackage == targetPackage) {
      return
    }
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
      ?: return

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(
        LOCKOUT_CHANNEL_ID,
        LOCKOUT_CHANNEL_NAME,
        NotificationManager.IMPORTANCE_HIGH
      ).apply {
        description = "Alerts you when a restricted app is blocked by your daily limit."
      }
      manager.createNotificationChannel(channel)
    }

    val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    } else {
      PendingIntent.FLAG_UPDATE_CURRENT
    }
    val contentIntent = PendingIntent.getActivity(
      context,
      1,
      buildLockoutDeepLinkIntent(context, targetPackage, "tasks"),
      flags
    )

    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(context, LOCKOUT_CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(context).setPriority(Notification.PRIORITY_HIGH)
    }
    val notification = builder
      .setContentTitle("Daily limit reached")
      .setContentText("$appLabel is blocked. Tap to open ScrollStop.")
      .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
      .setContentIntent(contentIntent)
      .setAutoCancel(true)
      .build()

    try {
      manager.notify(LOCKOUT_NOTIFICATION_ID, notification)
      notifiedPackage = targetPackage
    } catch (_: Exception) {
      // Notification permission missing; nothing else we can surface.
    }
  }
}

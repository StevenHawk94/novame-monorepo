package com.burrow.touchruntime

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import androidx.annotation.RequiresApi
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class TouchRuntimeModule : Module() {
  private var liveVibrator: Vibrator? = null
  private var playbackScope: Int? = null
  private var playbackEndsAt = 0L

  override fun definition() = ModuleDefinition {
    Name("TouchRuntime")
    AsyncFunction("capabilities") {
      val context = requireNotNull(appContext.reactContext)
      val info = ActivityManager.MemoryInfo()
      (context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).getMemoryInfo(info)
      val runtime = Runtime.getRuntime()
      val heapHeadroom = (runtime.maxMemory() - (runtime.totalMemory() - runtime.freeMemory())).coerceAtLeast(0)
      val vibrator = vibratorFor(context)
      mapOf("availableBytes" to minOf(heapHeadroom, info.availMem), "lowMemory" to info.lowMemory,
        "hasVibrator" to vibrator.hasVibrator(), "systemHaptics" to if (systemHapticsEnabled(context)) "enabled" else "disabled")
    }

    AsyncFunction("prepareLiveHaptics") {
      appContext.reactContext?.let { liveVibrator = vibratorFor(it) }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("playLiveHaptic") { scope: Int, name: String, requestedAt: Double ->
      val cue = LiveTouchCue.fromName(name) ?: return@AsyncFunction
      val context = appContext.reactContext ?: return@AsyncFunction
      val lifecycle = (appContext.currentActivity as? LifecycleOwner)?.lifecycle
      val age = System.currentTimeMillis() - requestedAt
      if (age !in 0.0..180.0 || lifecycle?.currentState != Lifecycle.State.RESUMED ||
        !systemHapticsEnabled(context)) return@AsyncFunction
      val vibrator = liveVibrator ?: vibratorFor(context).also { liveVibrator = it }
      if (!vibrator.hasVibrator()) return@AsyncFunction

      // One native effect per beat. Android replaces the previous vibration on
      // this vibrator, so no delayed secondary pulse can outlive a newer beat.
      val duration = cue.play(vibrator)
      playbackScope = scope
      playbackEndsAt = SystemClock.uptimeMillis() + duration
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stopLiveHaptics") { scope: Int ->
      if (scope == playbackScope) stopLivePlayback()
    }.runOnQueue(Queues.MAIN)

    OnActivityEntersBackground { stopLivePlayback() }
    OnDestroy {
      if (Looper.myLooper() == Looper.getMainLooper()) stopLivePlayback()
      else Handler(Looper.getMainLooper()).post { stopLivePlayback() }
    }
  }

  private fun stopLivePlayback() {
    if (playbackScope != null && SystemClock.uptimeMillis() < playbackEndsAt) liveVibrator?.cancel()
    playbackScope = null
    playbackEndsAt = 0
  }

  private fun vibratorFor(context: Context): Vibrator =
    if (Build.VERSION.SDK_INT >= 31) context.getSystemService(VibratorManager::class.java).defaultVibrator
    else @Suppress("DEPRECATION") (context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator)

  private fun systemHapticsEnabled(context: Context): Boolean =
    Settings.System.getInt(context.contentResolver, Settings.System.HAPTIC_FEEDBACK_ENABLED, 1) != 0
}

private enum class LiveTouchCue(
  val wireName: String,
  private val times: LongArray,
  private val amplitudes: IntArray,
  private val fallbackDuration: Long,
) {
  TAP("tap", longArrayOf(43), intArrayOf(50), 43),
  HOLD_TAP("holdTap", longArrayOf(20), intArrayOf(38), 20),
  RUB("rub", longArrayOf(10, 15, 20, 15, 20, 15, 15, 10), intArrayOf(20, 40, 68, 47, 66, 48, 32, 16), 20),
  SQUEEZE("squeeze", longArrayOf(15, 20, 25, 35, 25, 25, 20, 15, 5, 15),
    intArrayOf(18, 39, 70, 95, 74, 53, 34, 18, 0, 38), 20),
  BONK("bonk", longArrayOf(18, 67, 14), intArrayOf(145, 0, 92), 20);

  fun play(vibrator: Vibrator): Long {
    if (Build.VERSION.SDK_INT >= 36 && this == RUB && vibrator.areEnvelopeEffectsSupported()) {
      // Prefer the smooth envelope when the actuator accepts all control points.
      val effect = runCatching { rubEnvelope() }.getOrNull()
      if (effect != null) {
        vibrator.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_TOUCH))
        return 120
      }
    }
    if (Build.VERSION.SDK_INT >= 26) {
      val hasAmplitude = vibrator.hasAmplitudeControl()
      val effect = if (hasAmplitude) VibrationEffect.createWaveform(times, amplitudes, -1)
      else VibrationEffect.createOneShot(fallbackDuration, VibrationEffect.DEFAULT_AMPLITUDE)
      if (Build.VERSION.SDK_INT >= 33)
        vibrator.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_TOUCH))
      else vibrator.vibrate(effect)
      return if (hasAmplitude) times.sum() else fallbackDuration
    }
    @Suppress("DEPRECATION")
    vibrator.vibrate(fallbackDuration)
    return fallbackDuration
  }

  // Keep every control-point interval at least 20 ms. Squeeze and Bonk use
  // a single waveform so the 185 ms accent and 85 ms second strike stay timed.
  @RequiresApi(36)
  private fun rubEnvelope(): VibrationEffect =
    VibrationEffect.BasicEnvelopeBuilder()
      .setInitialSharpness(0.25f)
      .addControlPoint(0.36f, 0.25f, 25)
      .addControlPoint(0.26f, 0.25f, 30)
      .addControlPoint(0.36f, 0.25f, 25)
      .addControlPoint(0f, 0.25f, 40)
      .build()

  companion object {
    fun fromName(name: String): LiveTouchCue? = entries.firstOrNull { it.wireName == name }
  }
}

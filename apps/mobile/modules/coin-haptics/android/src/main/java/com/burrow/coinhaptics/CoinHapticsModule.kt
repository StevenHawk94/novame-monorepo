package com.burrow.coinhaptics

import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CoinHapticsModule : Module() {
  private val handler = Handler(Looper.getMainLooper())
  private val pending = mutableMapOf<String, Any>()
  private var foreground = true
  private fun stopAll() { pending.clear(); handler.removeCallbacksAndMessages(null) }
  override fun definition() = ModuleDefinition {
    Name("CoinHaptics")
    AsyncFunction("start") { id: String, age: Double ->
      val requestedAt = SystemClock.uptimeMillis()
      handler.post {
      val currentAge = age + (SystemClock.uptimeMillis() - requestedAt)
      if (!foreground || !age.isFinite() || age < 0 || currentAge >= 1200 || pending.containsKey(id)) return@post
      val context = appContext.reactContext ?: return@post
      val vibrator = if (Build.VERSION.SDK_INT >= 31) (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
        else @Suppress("DEPRECATION") (context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator)
      val token = Any(); pending[id] = token
      val now = SystemClock.uptimeMillis()
      for (index in 0..6) {
        val due = 900 + index * 50
        if (due < currentAge) continue
        val deadline = now + (due - currentAge).toLong()
        handler.postAtTime({
          if (foreground && pending[id] === token) {
            // Keep Light amplitude, but leave 30ms of silence between 20ms
            // pulses. Seven 50ms waves at 50ms spacing merge into one buzz.
            // Keep independent absolute slots: a later Soft click cannot
            // cancel all remaining coins as it would with one long waveform.
            if (SystemClock.uptimeMillis() - deadline < 50) {
              if (Build.VERSION.SDK_INT >= 26) vibrator.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 20), intArrayOf(0, 30), -1))
              else { @Suppress("DEPRECATION") vibrator.vibrate(longArrayOf(0, 20), -1) }
            }
            if (index == 6) pending.remove(id)
          }
        }, token, deadline)
      }
    } }
    AsyncFunction("stop") { handler.post { stopAll() } }
    OnActivityEntersBackground { foreground = false; handler.post { stopAll() } }
    OnActivityEntersForeground { foreground = true }
    OnDestroy { foreground = false; handler.post { stopAll() } }
  }
}

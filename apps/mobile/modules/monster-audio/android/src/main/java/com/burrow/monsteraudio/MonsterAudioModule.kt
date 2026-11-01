package com.burrow.monsteraudio

import android.media.AudioAttributes
import android.media.SoundPool
import android.net.Uri
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

class MonsterAudioModule : Module() {
  private val gate = Any()
  private val threadLazy = lazy { HandlerThread("BurrowMonsterAudio").apply { start() } }
  private val workerLazy = lazy { Handler(threadLazy.value.looper) }
  private val worker get() = workerLazy.value
  private var token: String? = null
  private var ready = false
  private var pending: Pair<String, Long>? = null
  private var scheduled = false
  // Worker-owned resources. One decoded sample; at most one audible stream.
  private var pool: SoundPool? = null
  private var sound = 0
  private var stream = 0
  private var loading: Promise? = null

  private fun current(value: String) = synchronized(gate) { token == value }
  private fun clear() {
    loading?.resolve(false); loading = null
    pool?.release(); pool = null; sound = 0; stream = 0
  }
  private fun stop(value: String? = null) {
    synchronized(gate) {
      if (value != null && token != value) return
      token = null; ready = false; pending = null
    }
    if (workerLazy.isInitialized()) worker.post { if (synchronized(gate) { token == null }) clear() }
  }
  private fun hit(value: String): Boolean {
    synchronized(gate) {
      if (token != value || !ready) return false
      pending = value to SystemClock.uptimeMillis()
      if (scheduled) return true
      scheduled = true
    }
    worker.post {
      val request = synchronized(gate) { val r = pending; pending = null; scheduled = false; r }
      if (request != null && current(request.first) && SystemClock.uptimeMillis() - request.second < 50) {
        pool?.let { p ->
          if (stream != 0) p.stop(stream)
          stream = p.play(sound, .7f, .7f, 1, 0, 1f)
          if (!current(request.first) && stream != 0) { p.stop(stream); stream = 0 }
        }
      }
    }
    return true
  }
  override fun definition() = ModuleDefinition {
    Name("MonsterAudio")
    Function("activate") { value: String ->
      synchronized(gate) { token = value; ready = false; pending = null }
      worker.post { if (current(value)) clear() }
    }
    AsyncFunction("prepare") { uri: String, value: String, promise: Promise ->
      worker.post {
        if (!current(value)) { promise.resolve(false); return@post }
        clear()
        try {
          val url = Uri.parse(uri)
          val file = File(requireNotNull(url.path))
          require(url.scheme == "file" && file.extension.lowercase() == "wav" && file.length() in 44..200000)
          val p = SoundPool.Builder().setMaxStreams(1).setAudioAttributes(
            AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME)
              .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
          ).build()
          pool = p; loading = promise
          p.setOnLoadCompleteListener { loaded, id, status ->
            worker.post {
              if (pool === loaded && current(value)) {
                val success = status == 0 && id == sound
                synchronized(gate) { ready = success }
                loading?.resolve(success); loading = null
                if (!success) clear()
              }
            }
          }
          sound = p.load(file.absolutePath, 1)
          if (sound == 0) clear()
        } catch (_: Exception) {
          val wasLoading = loading === promise
          clear()
          if (!wasLoading) promise.resolve(false)
        }
      }
    }
    Function("hit") { value: String -> hit(value) }
    Function("stop") { value: String -> stop(value) }
    OnActivityEntersBackground { stop() }
    OnDestroy { stop(); if (workerLazy.isInitialized()) worker.post { threadLazy.value.quitSafely() } }
  }
}

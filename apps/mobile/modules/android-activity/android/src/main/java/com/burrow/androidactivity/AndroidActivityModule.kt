package com.burrow.androidactivity

import android.app.Activity
import android.app.Application
import android.os.Bundle
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.lang.ref.WeakReference
import java.util.concurrent.atomic.AtomicInteger

/** OS permission dialogs pause a visible Activity. Home/lock/other activities
 * actually stop it. Keep this distinction local to a permission continuation. */
class AndroidActivityModule : Module() {
  private val generation = AtomicInteger(0)
  @Volatile private var watched: WeakReference<Activity>? = null
  private var application: Application? = null
  private val callbacks = object : Application.ActivityLifecycleCallbacks {
    override fun onActivityStopped(activity: Activity) {
      if (watched?.get() === activity) generation.incrementAndGet()
    }
    override fun onActivityDestroyed(activity: Activity) {
      if (watched?.get() === activity) generation.incrementAndGet()
    }
    override fun onActivityCreated(activity: Activity, state: Bundle?) {}
    override fun onActivityStarted(activity: Activity) {}
    override fun onActivityResumed(activity: Activity) {}
    override fun onActivityPaused(activity: Activity) {}
    override fun onActivitySaveInstanceState(activity: Activity, state: Bundle) {}
  }
  override fun definition() = ModuleDefinition {
    Name("BurrowAndroidActivity")
    OnCreate {
      application = appContext.reactContext?.applicationContext as? Application
      application?.registerActivityLifecycleCallbacks(callbacks)
    }
    Function("checkpoint") {
      val activity = appContext.currentActivity
      if (activity == null || application == null) -1 else {
        if (watched?.get() !== activity) {
          generation.incrementAndGet()
          watched = WeakReference(activity)
        }
        generation.get()
      }
    }
    Function("isCurrent") { token: Int ->
      val activity = watched?.get()
      token >= 0 && generation.get() == token && activity != null && !activity.isFinishing && !activity.isDestroyed
    }
    OnDestroy {
      generation.incrementAndGet()
      application?.unregisterActivityLifecycleCallbacks(callbacks)
      application = null
      watched = null
    }
  }
}

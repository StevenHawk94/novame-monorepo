package com.burrow.androidscene

import android.content.Context
import android.graphics.Canvas
import android.view.View
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView

/** Keep Yoga/native bounds and mounted children. React/screen mounting can
 * restore visibility flags, so omit only hidden children from this display
 * list. This is presentation, never focus or authorization. */
class AndroidSceneView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  init { clipChildren = false; clipToPadding = false }
  private var drawContent = true
  fun setDrawContent(draw: Boolean) {
    drawContent = draw
    super.setVisibility(if (draw) View.VISIBLE else View.INVISIBLE)
    invalidate()
  }
  override fun setVisibility(visibility: Int) {
    // Screen/Fabric mounting may restore VISIBLE after custom props. Retain
    // INVISIBLE for off-history content so display-list preparation skips it.
    super.setVisibility(if (drawContent) visibility else View.INVISIBLE)
  }
  override fun dispatchDraw(canvas: Canvas) {
    if (drawContent) super.dispatchDraw(canvas)
  }
}
class AndroidSceneModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BurrowAndroidScene")
    View(AndroidSceneView::class) {
      Prop("drawContent") { view: AndroidSceneView, draw: Boolean -> view.setDrawContent(draw) }
      GroupView<AndroidSceneView> {
        AddChildView<View> { parent, child, index -> parent.addView(child, index) }
        GetChildCount { parent -> parent.childCount }
        GetChildViewAt<View> { parent, index -> parent.getChildAt(index) }
        RemoveChildViewAt { parent, index -> parent.removeViewAt(index) }
      }
    }
  }
}

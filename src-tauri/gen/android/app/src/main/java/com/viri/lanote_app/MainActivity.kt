package com.viri.lanote_app

import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.LayerDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  private val content by lazy { findViewById<View>(android.R.id.content) }
  private var topInset = 0
  private var barColors: Pair<Int, Int>? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    // Keep the page clear of the status bar, navigation bar, camera cutout and keyboard.
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val bars = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or
          WindowInsetsCompat.Type.displayCutout() or
          WindowInsetsCompat.Type.ime()
      )
      view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
      topInset = bars.top
      paintBars()
      WindowInsetsCompat.CONSUMED
    }
  }

  override fun onWebViewCreate(webView: WebView) {
    webView.addJavascriptInterface(SystemBars(), "SystemBars")
  }

  /** Colours the strips the padding leaves: one for the status bar, one for the rest. */
  private fun paintBars() {
    val (top, bottom) = barColors ?: return
    content.background = LayerDrawable(arrayOf(ColorDrawable(bottom), ColorDrawable(top))).apply {
      setLayerGravity(1, Gravity.TOP or Gravity.FILL_HORIZONTAL)
      setLayerHeight(1, topInset)
    }
  }

  /** Called from the page, see src/settings/systemBars.ts. */
  inner class SystemBars {
    @JavascriptInterface
    fun setColors(top: String, bottom: String, dark: Boolean) {
      val colors = Color.parseColor(top) to Color.parseColor(bottom)
      runOnUiThread {
        barColors = colors
        paintBars()
        // Light or dark icons. The scrim is for Android 7, which only has light ones.
        val style =
          if (dark) SystemBarStyle.dark(Color.TRANSPARENT)
          else SystemBarStyle.light(Color.TRANSPARENT, Color.argb(0x80, 0x1b, 0x1b, 0x1b))
        enableEdgeToEdge(style, style)
      }
    }
  }
}

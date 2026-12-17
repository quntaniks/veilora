package com.veilora.vpn

import android.app.Activity
import android.os.Bundle
import android.webkit.*
import android.widget.Button
import android.widget.LinearLayout

class FilteredYoutubeActivity : Activity() {
  private lateinit var browser: WebView

  private fun allowed(url: android.net.Uri) =
    url.scheme == "https" && YoutubeFilter.isPage(url.host.orEmpty()) && url.port in setOf(-1, 443)

  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    val layout = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      fitsSystemWindows = true
    }
    layout.addView(Button(this).apply {
      text = "Close YouTube"
      setOnClickListener { finish() }
    })
    browser = try {
      WebView(this)
    } catch (_: RuntimeException) {
      android.widget.Toast.makeText(this, "Android System WebView is unavailable", android.widget.Toast.LENGTH_LONG).show()
      finish()
      return
    }
    browser.settings.apply {
      javaScriptEnabled = true
      domStorageEnabled = true
      allowFileAccess = false
      allowContentAccess = false
      mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
    }
    CookieManager.getInstance().setAcceptThirdPartyCookies(browser, false)
    browser.webViewClient = object : WebViewClient() {
      override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) =
        request.isForMainFrame && !allowed(request.url)

      override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
        val url = request.url
        if ((request.isForMainFrame && !allowed(url)) ||
          YoutubeFilter.blocks(url.host.orEmpty(), url.path.orEmpty())) {
          return WebResourceResponse("text/plain", "UTF-8", 204, "No Content", emptyMap(), null)
        }
        return null
      }

      override fun onPageFinished(view: WebView, url: String) {
        if (!allowed(android.net.Uri.parse(url))) return
        view.evaluateJavascript("""
          (() => {
            if (document.getElementById('veilora-filter')) return;
            const style = document.createElement('style');
            style.id = 'veilora-filter';
            style.textContent = 'ytm-ad-slot-renderer,ytm-promoted-video-renderer,ytd-ad-slot-renderer,#masthead-ad,#player-ads {display:none!important}';
            document.head.appendChild(style);
            const skip = () => {
              const button = document.querySelector('.ad-showing .ytp-ad-skip-button, .ad-showing .ytp-skip-ad-button, .ad-showing .ytp-ad-skip-button-modern');
              if (button && !button.disabled && button.getClientRects().length && getComputedStyle(button).visibility === 'visible') button.click();
            };
            let pending = false;
            new MutationObserver(() => {
              if (pending || document.hidden) return;
              pending = true;
              setTimeout(() => { pending = false; skip(); }, 300);
            }).observe(document.body, {childList:true, subtree:true, attributes:true, attributeFilter:['class','disabled','hidden']});
            skip();
          })()
        """.trimIndent(), null)
      }
    }
    layout.addView(browser, LinearLayout.LayoutParams(-1, 0, 1f))
    setContentView(layout)
    browser.loadUrl("https://m.youtube.com/")
  }

  @Deprecated("Activity back navigation")
  override fun onBackPressed() {
    if (::browser.isInitialized && browser.canGoBack()) browser.goBack() else finish()
  }

  override fun onPause() {
    if (::browser.isInitialized) browser.onPause()
    super.onPause()
  }

  override fun onResume() {
    super.onResume()
    if (::browser.isInitialized) browser.onResume()
  }

  override fun onDestroy() {
    if (::browser.isInitialized) {
      (browser.parent as? LinearLayout)?.removeView(browser)
      browser.destroy()
    }
    super.onDestroy()
  }
}

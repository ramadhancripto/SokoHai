package com.sokohai.app.mobile.ui.web

import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.webkit.WebViewFeature
import org.junit.Assert.assertEquals
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/** Device-side regression for the actual AndroidX WebView message-listener origin policy. */
@RunWith(AndroidJUnit4::class)
class SokoHaiWebBridgeOriginTest {
    @Test
    fun bridgeExistsOnlyForTrustedSokoHaiHttpsMainFrameOrigin() {
        assumeTrue("Android System WebView does not support WEB_MESSAGE_LISTENER", WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER))

        assertEquals("true", bridgeProbe("https://sokohai.com"))
        assertEquals("true", bridgeProbe("https://www.sokohai.com"))
        assertEquals("false", bridgeProbe("http://sokohai.com"))
        assertEquals("false", bridgeProbe("https://evil.example"))
        assertEquals("false", bridgeProbe("https://sokohai.com.evil.example"))
    }

    private fun bridgeProbe(origin: String): String {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        val result = AtomicReference<String?>(null)
        val finished = CountDownLatch(1)
        val viewRef = AtomicReference<WebView?>(null)

        instrumentation.runOnMainSync {
            val view = WebView(context)
            view.settings.javaScriptEnabled = true
            view.webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView, url: String?) {
                    view.evaluateJavascript(
                        "String(typeof window.SokoHaiNative === 'object' && typeof window.SokoHaiNative.postMessage === 'function')"
                    ) { value ->
                        result.set(value?.trim('"'))
                        finished.countDown()
                    }
                }
            }
            val bridge = SokoHaiWebBridge(context) { onResult -> onResult(false) }
            bridge.install(view)
            viewRef.set(view)
            view.loadDataWithBaseURL(origin, "<!doctype html><html><body>bridge-origin-test</body></html>", "text/html", "UTF-8", null)
        }

        try {
            check(finished.await(15, TimeUnit.SECONDS)) { "WebView did not finish bridge probe for $origin" }
            return checkNotNull(result.get()) { "WebView returned no bridge probe result for $origin" }
        } finally {
            instrumentation.runOnMainSync {
                viewRef.getAndSet(null)?.apply { stopLoading(); destroy() }
            }
        }
    }
}

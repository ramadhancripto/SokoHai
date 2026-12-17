/*
 * Copyright 2020 Google Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.sokohai.app;

import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;



public class LauncherActivity
        extends com.google.androidbrowserhelper.trusted.LauncherActivity {

    /** Google Play in-app updates. Inert on sideloaded/debug installs. */
    private InAppUpdateManager inAppUpdateManager;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Setting an orientation crashes the app due to the transparent background on Android 8.0
        // Oreo and below. We only set the orientation on Oreo and above. This only affects the
        // splash screen and Chrome will still respect the orientation.
        // See https://github.com/GoogleChromeLabs/bubblewrap/issues/496 for details.
        if (Build.VERSION.SDK_INT > Build.VERSION_CODES.O) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_USER_PORTRAIT);
        } else {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        }

        inAppUpdateManager = new InAppUpdateManager(this);
        inAppUpdateManager.checkForUpdate();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (inAppUpdateManager != null) {
            inAppUpdateManager.onResume();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (inAppUpdateManager != null) {
            inAppUpdateManager.onActivityResult(requestCode, resultCode);
        }
    }

    @Override
    protected void onDestroy() {
        if (inAppUpdateManager != null) {
            inAppUpdateManager.onDestroy();
            inAppUpdateManager = null;
        }
        super.onDestroy();
    }

    @Override
    protected Uri getLaunchingUrl() {
        Uri uri = super.getLaunchingUrl();
        if (SokoHaiWebViewFallbackActivity.isTrustedOrigin(uri)) {
            return uri;
        }
        return Uri.parse("https://sokohai.com/index.html?source=pwa");
    }

    /**
     * When Chrome (or another TWA provider) is missing, open our origin-locked WebView
     * that can request camera / microphone / location instead of the stock helper
     * WebView which ignores getUserMedia.
     */
    @Override
    protected com.google.androidbrowserhelper.trusted.TwaLauncher.FallbackStrategy getFallbackStrategy() {
        return (context, twaBuilder, providerPackage, completionCallback) -> {
            Uri uri = twaBuilder.getUri();
            String url = SokoHaiWebViewFallbackActivity.isTrustedOrigin(uri)
                    ? uri.toString()
                    : "https://sokohai.com/index.html?source=pwa";
            Intent intent = new Intent(context, SokoHaiWebViewFallbackActivity.class);
            intent.putExtra(SokoHaiWebViewFallbackActivity.EXTRA_URL, url);
            context.startActivity(intent);
            if (completionCallback != null) {
                completionCallback.run();
            }
        };
    }
}

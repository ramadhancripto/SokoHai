# SokoHai native-app R8 rules.
# This file was referenced by build.gradle but missing, so release builds ran
# with no app-specific keep rules.

# Keep source/line info for readable Crashlytics stack traces.
-keepattributes SourceFile,LineNumberTable,Signature,*Annotation*,InnerClasses,EnclosingMethod
-renamesourcefileattribute SourceFile

# --- Firestore model mapping (CustomClassMapper uses reflection) ---
# Models are passed to DocumentReference.set(...) (UserProfile, Order, Product).
# Without these rules R8 renames getters/fields and Firestore would write
# obfuscated field names ("a", "b", ...) to production documents.
-keep class com.sokohai.app.mobile.data.model.** { *; }
-keepclassmembers class com.sokohai.app.mobile.data.model.** {
    public <init>();
    public *** get*();
    public *** is*();
    public void set*(***);
}
-keepclassmembers enum com.sokohai.app.mobile.data.model.** { *; }

# --- kotlinx.serialization ---
-keepclassmembers @kotlinx.serialization.Serializable class ** {
    *** Companion;
    kotlinx.serialization.KSerializer serializer(...);
}
-keepclasseswithmembers class **$$serializer { *; }
-dontnote kotlinx.serialization.**

# --- WebView JS bridge (if any @JavascriptInterface methods exist) ---
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# --- Moshi reflective adapters (moshi-kotlin) ---
-keep class kotlin.Metadata { *; }
-keepclassmembers class kotlin.Metadata { public <methods>; }

# --- WebRTC (JNI-bound classes) ---
-keep class org.webrtc.** { *; }
-dontwarn org.webrtc.**

# --- FCM service entry points (declared in manifest; kept by AAPT but explicit for safety) ---
-keep class com.sokohai.app.mobile.notifications.SokoHaiFirebaseMessagingService { *; }

# Android test APK

The Android wrapper is a native WebView app that serves the existing live web app from local assets. It does not expose a network server.

## APK

The signed debug test APK is:

```text
D:\iit-hackathon\dist\blind-turn-live.apk
```

It is signed with the Android debug key and is not a production release.

## Install

1. Copy the APK to an Android 8+ phone.
2. Open it with a file manager.
3. Approve installation from that file manager if prompted.
4. Open **Blind Turn Live**.
5. Grant camera permission.
6. Tap **Load local detector**.
7. Tap **Run generated test input**.

The generated test input is a 640x640 gray pattern. It exercises real ONNX model inference but is not a real vehicle or road result.

## Build

The current local build used:

- Android SDK platform `android-34`
- Android build-tools `34.0.0`
- Gradle `8.7`
- Android Gradle Plugin `8.5.2`
- JDK 21

Run:

```powershell
$env:JAVA_HOME='C:\Users\ADMIN\AppData\Local\Programs\OpenJDK\jdk-21'
$env:ANDROID_HOME='C:\Users\ADMIN\AppData\Local\Android\Sdk'
& 'C:\Users\ADMIN\.gradle\wrapper\dists\gradle-8.7-bin\bhs2wmbdwecv87pi65oeuq5iu\gradle-8.7\bin\gradle.bat' -p android --offline clean assembleDebug
```

The output is:

```text
android\app\build\outputs\apk\debug\app-debug.apk
```

## Limitations

- No physical phone test was performed here.
- Camera permission and real camera behavior remain untested.
- Real detector accuracy, calibration, position, speed, direction, and collision-risk accuracy remain unvalidated.
- Two-phone WebRTC, network traversal, battery, thermal, and road behavior remain untested.
- This is a test APK, not a production or road-ready app.

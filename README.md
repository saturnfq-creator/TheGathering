# The Gathering 0.20.0 Beta

Android project for GitHub Actions (source ZIP, not the APK).

## Update
1. Extract the archive and upload its **contents** to the root of your GitHub repository, including `app`, `.github`, and all Gradle files.
2. Commit changes. Check `app/build.gradle.kts` has `versionCode = 20` and `versionName = "0.20.0-beta1"`.
3. In Actions, open the latest successful run, download `TheGathering-v0.20-beta1-APK`, extract the artifact ZIP, and install `app-debug.apk`.

## Test on Android
- Play 10 minutes with audio-reactive lighting **off**, then 10 minutes **on**, under the same conditions. Compare temperature, smoothness and battery draw.
- In Settings, enable **Экономия энергии** to check if GPU effects are the main cause of heat. Use that mode on weaker devices.
- When the music is quiet, the supplemental light should fade; on loud peaks it should flash and grow noticeably. Actual movement depends on RMS/peak dynamics and device Visualizer support.
- Play/Pause should remain visible over either timeline.
- Recheck rapid cover swipes, shuffle on 1500 tracks and background audio.
- On compatible Android versions, the audio visualizer requires the system audio-capture permission. The feature is opt-in and does not create an audio recording.
- If the phone is genuinely hot, stop the test rather than leaving the beta running.

**Build/runtime caution:** This environment has no Android SDK, so the APK has not been compiled or run on a phone here.
See `CHANGELOG-0.20.md` for implementation details.

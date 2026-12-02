# The Gathering 0.20.0 Beta — thermal and audio-reactive pass

- **Audio-reactive light**: the established artwork-coloured ambient light is unchanged. A new overlay lights up primarily on measured loudness attacks and decays between hits; scale and intensity now vary substantially. This responds to amplitude, not BPM detection.
- **Visualizer lifecycle**: native RMS sampling is suspended when the player is paused, behind the library/queue/settings, or when the app is backgrounded; it resumes only in the foreground with permission and user opt-in.
- **GPU/CPU efficiency**: do not animate the full-screen ambient background at audio sample rate; turn off the duplicate fixed rim; stop idle pulsing of the large album glow; reduce static-timeline timer from ~9 Hz to ~5 Hz; avoid requesting graphics frames when panels are obscured; keep classic waveform on its separate lower-rate schedule. Preserve moving card rim.
- **Play/Pause visibility**: smoked dark translucent glass button and solid light icon for contrast even when the white progress fill is beneath it.
- **Optional energy saver**: a settings switch disables costly blur/backdrop surfaces and reduces animation activity, including on phones Android doesn't classify as low-RAM.
- **Large library Media3 fixes**: parse initial playlist JSON on a background bridge worker; when a reorder starts with the actively playing track, replace only the future tail without another prepare().
- **Extra safety**: unsupported Visualizer devices stop sampling after repeated unavailable reads; prevent stale metering while the decoder is buffering; cache low-RAM detection.
- **Less DOM churn**: Play/Pause SVG and timeline accessibility labels aren't unnecessarily rebuilt at every Media3 state tick.

## Limitations
Code and browser tests cannot measure thermal behaviour on real Android hardware. For objective comparisons use Android Studio Profiler or `adb shell dumpsys gfxinfo`, system battery stats, and a consistent 10-minute playlist/stress test. Do not equate browser success with measured 60 FPS or resolved overheating.

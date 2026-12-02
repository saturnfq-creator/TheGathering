# The Gathering 0.19.0 beta1 — patch release

1. Queue shuffle no longer calls `setMediaItems()` or `prepare()` on the current audio stream. The native bridge only updates upcoming Media3 items, removes already-passed duplicates, and keeps the playing media item intact. JavaScript preserves listening history, and reuses current cover and queue rows instead of rebuilding them on each toggle.
2. Play/Pause glyph is opaque warm white on modern and classic timeline layouts.
3. Freeze the continuously animated stack aura during a horizontal cover drag/transition and use a cheap stationary shadow while moving.
4. Reactive ambient audio light follows the measured level with a transient-sensitive envelope. Disabled/off/quiet states are dimmer; peaks raise light opacity and scale. The meter updates at about 12 Hz, still without expensive FFT/canvas processing.
5. Track title and artist have a higher layer than ambient art lighting.
6. Artists are dedicated library pages, with small anchored dropdown to sort tracks by title or album. Track rows are loaded in batches, including 1000+ one-song albums.
7. Album detail has more compact actions and a bold clickable artist name that opens the artist page. Back returns to the album.
8. Remove explanatory text from settings while preserving accessibility labels.
9. Remove the off-centre lower ambient colour spot while preserving the centred playing-cover ambient gradient.

## Checks

- `node tests/logic-smoke-test.cjs`: passed
- `python tests/v019-regressions.py`: passed (browser UI, 1500-song shuffle, artist navigation/sorting, two play icon states, visualizer reaction)
- `python tests/v018-settings-navigation.py`: passed
- `python tests/v015-pointer-stress.py`: passed
- `python tests/v018-short-flick.py`: passed

This version has **not** been built or tested on a physical Android device in this environment. Cloud building is required and Android-specific playback continuity must be verified there.

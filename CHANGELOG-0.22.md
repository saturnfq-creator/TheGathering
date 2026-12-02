# The Gathering 0.22.0-beta1

## Lighting composition: back to 0.20, response redesigned

- Restored the approved 0.20 ambient placement. The existing soft light stays behind the cover, and the original cover rim/halo remains the visual anchor; removed the extra chord/kick blobs added in 0.21.
- Replaced raw per-frequency lighting triggers with an adaptive onset envelope. Bass and midrange bands are independently measured but feed only **two** restrained visual reactions: a small expansion behind the existing cover halo and a slow, soft ambient response.
- Calibrate the first eight samples after a track change. Avoids immediate brightness spikes on the first frame.
- Bass transients must exceed a learned baseline/jitter floor; cooldown ~240 ms. Midrange accents have a higher threshold and ~310 ms cooldown. High-frequency activity no longer fires an independent light layer, avoiding flicker from cymbals and noisy recordings.
- Longer decays, upper bounds on size/intensity, and throttled style writes (~12Hz normal / ~8Hz low-power) reduce strobing and redundant WebView work. On quiet sections the extra layers fade down; the static artwork color remains.
- During deck browsing or horizontal swipes the reactive overlays are muted. Native sampling is disabled while playback is paused or the player is obscured, consistent with earlier power optimizations.

## Optional navigation buttons

- New setting **«Кнопки переключения треков»**, OFF by default, stored in the same WebView preferences as other visual settings.
- When enabled, small smoked-glass Previous and Next buttons appear beneath the timeline, flanking the Play/Pause button on the modern timeline.
- Uses precisely the same `prev()` and `next()` functions as the existing swipe gestures. Previous follows the user's actual playback history. If the vertical queue was browsed, the deck returns to normal before button navigation.
- The classic timeline remains unchanged: Play/Pause stays in the glass timeline, with skip buttons below it. The buttons hide automatically when settings, library or queue overlay the player.

## Verification

- `node --check app/src/main/assets/app.js`
- `node tests/logic-smoke-test.cjs`
- `node tests/v020-native-contract.cjs`
- `node tests/v022-native-contract.cjs`
- `python tests/v022-balanced-glow.py`
- `python tests/v022-track-buttons.py`
- `python tests/v018-settings-navigation.py`
- `python tests/v017-swipes.py`

Browser simulation checks the relative response to quiet/steady/bass/mid-frequency signals; it is **not** a test of real Android audio input, GPU load or temperature. Build the APK with GitHub Actions and verify behavior on the phone. Music visualization depends on Visualizer access and device support.

# The Gathering 0.15 Beta — swipe stability and library selection

- Fixed a root cause of the spurious last-in-queue cover: `.prev-card` could remain over the stack, because inline opacity and high `z-index` from deck browsing survived role handoff.
- Reworked the six-card horizontal handoff so the parked card gets new artwork only after the visible transition has finished, with no motion from its old slot.
- Removed leftover `.gesture` classes after swipes so CSS transitions are not accidentally disabled; restore/cancel gestures are deterministic.
- Five permanent visible covers and virtualized vertical deck remain unchanged.
- Removed long-press hint; replaced the hidden-tracks text button with a compact eye icon.
- The **Скрыть** bulk-selection action now stays pinned to the top corner even when the library is scrolled deep into a large list.
- Full integration tests must pass before publishing; APK must still be compiled via GitHub Actions and tested on a real Android device.

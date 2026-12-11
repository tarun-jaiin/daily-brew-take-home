# Scroll smoothness (headless Chrome, 2026-12-11)

Command: `node tests/scroll_perf.mjs` (whole page, classic product, includes the pinned 3D pour scene). 16.7 ms between frames = 60 fps. Headless Chrome on a laptop, not a real phone: a regression guard, not a device benchmark.

| Viewport | Frames | Median | p95 | p99 | Frames > 33 ms |
|---|---|---|---|---|---|
| 390×844 @2x | 497 | 16.7 ms | 16.7 ms | 16.8 ms | 0 |
| 1440×900 @2x | 511 | 16.7 ms | 16.7 ms | 16.8 ms | 0 |

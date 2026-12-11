# Scroll smoothness (tests/scroll_perf.mjs)

Run 2026-12-11, headless Chrome on an Apple M1 (real GPU via ANGLE/Metal), page served by `brewbuddy/server.py`,
`?product=classic-cold-brew`, scrolling the whole page at 18 px per frame. All three WebGL scenes (hero, perfect pour,
how it's made) were running. Headless Chrome on a laptop is not a phone: this is a regression guard, not a device benchmark.

| Viewport | Frames | Median | p95 | p99 | Frames > 33 ms | 3D scenes started | WebGL renderer |
|---|---|---|---|---|---|---|---|
| 390×844 @2x | 678 | 16.7 ms | 16.7 ms | 16.8 ms | 1 | 3 of 3 | ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version) |
| 1440×900 @2x | 703 | 16.7 ms | 16.8 ms | 16.8 ms | 1 | 3 of 3 | ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version) |

Before the scroll scenes were built in idle time after load (they were built as they came near), the same run had
5 and 2 frames over 33 ms: shader compilation landing mid-scroll.

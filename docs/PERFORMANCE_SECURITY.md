# Performance and security review

Implemented and checked on 12 December 2026. Online scores remain disabled;
personal bests continue to save locally. No backend or hosted-service changes
are required by this work.

## Changes

- Vite 8.4.2 and a refreshed lockfile replace the vulnerable build toolchain.
  CI uses Node 24, audits dependencies, runs tests and builds before publishing.
  Only the Vite workflow deploys Pages, and only its deployment job receives
  Pages write and identity-token permissions. Pull requests run checks only.
- The unchanged GeneralUser GS bank is cached persistently by SHA-256. Cache
  reads verify size and digest; invalid entries download again. Storage denial,
  quota failures and missing Web Crypto retain the network loading path.
  Failed loads can retry, and concurrent loads share one in-memory promise.
- Sorted-chart searches replace whole-chart scans for notes, houses, target
  highlighting and upcoming-note previews. Instrument-segment clefs are cached
  by chart identity using a WeakMap. House geometry has a 256-entry bound and
  clears on resizing or region changes; bloom sprites have a 32-entry bound.
- HUD measurements are invalidated by layout changes. Stable text, progress,
  accessibility attributes and datasets no longer trigger repeated DOM writes.

## Browser measurements

The same headless Chrome session and five source-time samples were used before
and after the changes, collecting 300 warm draws per viewport. The renderer
benchmark uses the complete 1,788-target world chart and an all-unresolved
session. Indexed note access is instrumented with a Proxy, so these CPU draw
submission timings include counter overhead. They are not device FPS results.

| Viewport | Median draw before / after | p95 before / after | Chart accesses per draw before / after |
| --- | --- | --- | --- |
| 1366 × 768 | 6.0 / 3.6 ms | 11.6 / 5.6 ms | 9,954 / 85 |
| 390 × 844 | 4.6 / 2.5 ms | 9.9 / 3.7 ms | 10,595 / 85 |
| 568 × 320 | 5.0 / 4.0 ms | 9.3 / 5.7 ms | 9,743 / 84 |

The stationary world screen produced 1,680 DOM mutations over 120 frames before
the changes and zero afterward. Its refresh intervals were unchanged.
Cached-bloom versus vector-bloom captures differed by less than 0.001 on average
per 8-bit colour channel in the sampled scenes (largest individual difference: 5).
The SoundFont SHA-256 is unchanged. Gzip was investigated but saved only about 9%,
so the implementation prioritises repeat-visit caching without changing audio.

## Validation and reproduction

`npm test` passed 237 tests. `npm run build` passed TypeScript, bank integrity,
license and release checks. `npm audit` returned zero advisories across production
and development dependencies. Production browser checks passed 74 menu/layout
checks and 32 difficulty/startup checks. Cache checks verified a cold download,
a warm reload with downloads blocked, corrupt-cache recovery, failed-download
retry, and three reduced-motion layouts. The menu review observed no requests
to the leaderboard service.

For browser reviews, launch a disposable headless Chrome profile with its remote
debugging port bound to localhost on 9335. Start Vite on localhost port 5182 for
`node scripts/review-performance.mjs after`; start the production preview on
localhost port 4173 for `node scripts/review-audio-cache.mjs`. Run the existing
menu and difficulty review scripts with `REVIEW_DEBUG_ORIGIN` set to
`http://127.0.0.1:9335`. Reports and captures are written under `.artifacts/`.

Real-phone sustained performance, listening acceptance and live GitHub Actions
deployment remain separate from these local checks. The first visit still
downloads the original 32.3 MB bank, and the production build retains its large
JavaScript chunk warning. Changes have not been pushed or deployed.

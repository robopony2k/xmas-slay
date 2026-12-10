# World Journey

The first playable world is a fixed twelve-chapter campaign using the nine
bundled SheetSound arrangements. Its complete soundtrack lasts 1167.602317
source seconds (about 19:28). Departure, eleven regional travel shots and the
homeward landing add 83 seconds, for approximately 20:51 at cruise speed.
Playback speed still ranges from 0.8× to 2× during playable flight.
The route is a broad westward story with regional north/south sweeps, not an
exact time-zone or population simulation. Country lists identify representative
destinations rather than limiting who receives presents.

Each map pin has a named representative anchor on land, rather than marking the
region's geometric centre or the exact end of the flight. Hovering a pin reveals
that anchor; the US/Canada chapter is pinned to the mainland. The departure,
travel and results maps use the same coordinates. Automated checks locate the
rendered pin centres inside the bundled SVG coastlines.

| Chapter | Region | Actual soundtrack | Intended future replacement |
| --- | --- | --- | --- |
| 1 | Pacific & Oceania | Christmas Eve Lights | — |
| 2 | East & Southeast Asia | We Wish You a Merry Christmas | Ang Pasko ay Sumapit |
| 3 | South & West Asia | The First Noel | — |
| 4 | Eastern & Southern Africa | Joy to the World | — |
| 5 | Eastern Europe | Carol of the Bells | — |
| 6 | Central & Northern Europe | O Christmas Tree | — |
| 7 | Western Europe | God Rest Ye Merry Gentlemen | Patapan |
| 8 | Western & Central Africa | Joy to the World | Betelehemu |
| 9 | Eastern South America | Silent Night | — |
| 10 | Northern & Andean South America | The First Noel | Niño Lindo |
| 11 | Central America & Caribbean | We Wish You a Merry Christmas | Campana sobre campana |
| 12 | United States & Canada | Jingle Bells | — |

The interface and credits always identify the actual playing song. This edition
adds no new music, external map tiles, fonts, or runtime network dependencies.
The coastline SVG uses Natural Earth's public-domain 1:110m land outlines.
It shares the markers' equirectangular projection and is bundled locally for all
three map views. Source data, licensing and regeneration instructions are in
[the map provenance record](../sources/maps/README.md).

## Campaign rules

- Every attempt departs from the snowy North Pole workshop. The front reindeer
  lift first, the other pairs follow, and the sleigh leaves the runway last.
  Once airborne, Santa climbs offscreen, the camera pans above the ground, and a
  tiny silhouette streaks across the moon. The camera descends into Pacific &
  Oceania and Santa enters from the upper left before the source count-in starts.
  Regional borders repeat this flight without another takeoff. After the final
  song releases, Santa returns through the moonlit sky and lands at the workshop;
  only then do results appear. The map and readout identify departure and return.
- One start, one takeoff and one complete attempt. No chapter selection,
  retries, seeking or skipping during flight. Inspecting map nodes only changes
  the preflight description. A native selector also makes every node accessible
  on small screens.
- A single audio-context timeline schedules all source notes and chapter
  count-ins. All complete source intros, endings and final releases survive;
  no added loading breaks or audio crossfades truncate the arrangements.
- One GameSession owns Spirit, tier progress, streaks, scores, target-weighted
  approach-speed samples and the rolling half-second speed window. The final
  speed bonus applies once to the combined delivery subtotal.
- The pitch projection and keyboard lane assist use each chapter's own melody;
  incoming preview notes use their own chapter projection. Note glyph lengths
  use their source song's BPM. The notation and horizontal scrolling scale do
  not zoom with Spirit or travel effects.
- Flight pose, pointer/keyboard input, tempo and the trailing team continue
  between chapters. The next destination is announced in the last ten source
  seconds; travel locks steering and eases tempo to cruise, then delivers Santa
  to the incoming song's first pitch lane. Each full source count-in follows
  arrival. Travel uses quiet gaps in the same clock without truncating audio.
- Current region, chapter, next destination and route percentage sit in a
  compact top-bar readout, leaving the houses unobscured. Narrow screens use a
  small progress bar instead of the twelve numbered stops.
- Pause, focus loss and audio interruption freeze the current attempt. There is
  no saved in-progress campaign across reloads. Ending the flight returns to the
  departure map without recording an incomplete score.
- All players can reach the end. Final nodes mean visited, not every household
  served; each node shows its own target delivery accuracy.

## Edition identity and records

`src/game/campaign.ts` defines the route, representative destinations, scenery,
actual song IDs and intended replacements. A compiled chart prefixes target and
source-note identities with the chapter number and ID, so repeated songs remain
independent. Source files and standalone instrument preferences are unchanged.

World scores use `xmas-slay:world-scores`, separately from instrument-setup
records. Their identity contains the world edition, scoring version, fixed
arranged-melody setup and each ordered chapter/song/source SHA-256. Replacing a
placeholder produces a different record identity. Increment the world edition
when changing campaign rules enough to invalidate comparisons. Future music
requires its own provenance, usable arrangement and playing validation.

Online world leaderboard provisioning, exact local clocks, population weights,
larger buildings and branching present delivery are deferred.

## Distant landmarks

Each chapter has two original Canvas landmark groups, joined by low terrain into
a repeating regional panorama. These are stylized sequences of representative
places, not one geographically continuous city. The silhouettes draw behind
clouds and wooded hills and scroll at 0.02× route distance; the wooded bands
remain at 0.08×, 0.15× and 0.20×. Haze colours follow the regional sky, with sparse
fixed lights and restrained mountain snow. Portrait layouts keep the landmark
foundations close to the far hill line so the skyline remains visible.

| Region | Landmark groups |
| --- | --- |
| Pacific & Oceania | New Zealand alpine peaks; Sydney harbour |
| East & Southeast Asia | Tokyo and Mount Fuji; Singapore |
| South & West Asia | Taj Mahal; Beirut |
| Eastern & Southern Africa | Cape Town and Table Mountain; Kilimanjaro |
| Eastern Europe | Kyiv domes; Athens Acropolis |
| Central & Northern Europe | Brandenburg Gate; Alpine peaks |
| Western Europe | Paris and Eiffel Tower; London and Westminster |
| Western & Central Africa | Lagos National Theatre; Mount Cameroon |
| Eastern South America | Rio mountain skyline; Buenos Aires Obelisk |
| Northern & Andean South America | Quito and volcanic peaks; Machu Picchu ridge |
| Central America & Caribbean | Mexico City and volcanoes; Panama City |
| United States & Canada | Manhattan; Canadian Rockies |

Landmark profiles live in `src/game/landmarks.ts` and are optional on `Scenery`.
Standalone carols keep their existing scenery. The regional landmark layer also
follows the camera during journey travel shots; its one-source-second dissolve
starts at the destination switch. Ordinary chapter changes use the chapter's
start time. Explicit outgoing regions make direct preview seeks reproducible,
and source time keeps pauses and tempo changes consistent. The polar departure
and homecoming keep their own scenery.

The art is authored directly in this repository, with no downloaded imagery,
fonts, new dependencies or runtime requests. Inspect the game and all 24 landmark
specimens in `docs/scenery-preview.html` using the existing Vite dev server.
`npm.cmd test` includes rendered motion, wrap, transition, resize and travel
layer checks. For optional PNG contact sheets using the existing local Canvas
review tool, run `node scripts/render-landmark-review.mjs` after the tests;
images are written under `.artifacts/landmarks-*`.

## Review

### Storybook houses

Both village depths use shared, seeded house geometry. Foreground houses retain
one or two storeys; distant houses use 46% scale, muted colours and reduced detail.
Shaded walls, softened eaves, framed warm windows and restrained festive trim
match the illustrated team. Snow follows each chapter's existing setting.

| Region | Domestic architectural mix |
| --- | --- |
| Pacific & Oceania | Weatherboard veranda cottages; raised island timber homes |
| East & Southeast Asia | Swept tiled timber homes; shuttered veranda homes |
| South & West Asia | Plastered parapet homes; tiled veranda houses |
| Eastern & Southern Africa | Stucco veranda cottages; whitewashed gabled homes |
| Eastern Europe | Painted timber cottages; steep tiled plaster cottages |
| Central & Northern Europe | Timber-framed cottages; wooden chalets |
| Western Europe | Stone cottages; shuttered plaster townhouses |
| Western & Central Africa | Earth-toned courtyard-front homes; painted veranda houses |
| Eastern South America | Colourful tiled plaster homes; shuttered veranda townhouses |
| Northern & Andean South America | Adobe-style tiled cottages; stone and plaster balcony homes |
| Central America & Caribbean | Bright stucco courtyard-front homes; timber veranda cottages |
| United States & Canada | Clapboard porch houses; timber and stone cabins |

These are illustrative mixtures within broad regions. Chimneys receive gifts
where they fit; other styles have small open rooftop parcel nooks. The receiver,
target feedback and present endpoint share the same geometry. Each foreground
house follows its note's chapter, so an incoming house and an in-flight present
retain their architecture across a border. House styling does not alter timing,
scoring, music or record identities. Individual carols use snowy stone cottages
and wooden chalets.

Run `npm.cmd run dev`, then open
`http://localhost:5173/xmas-slay/docs/house-preview.html` for a silent contact
sheet, regional close-ups, feedback states and desktop/phone/landscape views.
After `npm.cmd test`, `node scripts/render-house-review.mjs` saves PNG reviews
under `.artifacts/` if the optional local Canvas preview dependency is installed
in `.tools/notation-preview`. That dependency is not needed to play or build.

### Campaign checks

Run `npm.cmd test` and `npm.cmd run build`. Campaign tests cover full perfect and
all-missed flights, event completeness, repeated editions, cross-boundary speed
sampling, global bonus arithmetic, local record separation, all regional
renderers at phone/desktop sizes, and the actual app's twelve automatic
transitions, pause/interruption, replay and no-retry controls.

For a manual pass, run `npm.cmd run dev`, open the printed URL, choose **World
Journey**, inspect a late stop, then launch. Confirm that the flight still starts
at the North Pole, then arrives in the Pacific before the first count-in. Fly
through the first boundary, pause during the moon flyby, resume, and confirm
the camera freezes and Spirit persists. Finish the
whole route, watch Santa land at the North Pole, and review the twelve visited
accuracies and world best. Repeat at
a narrow phone viewport. Automated geometry checks do not replace visual review
or listening to the complete campaign.

For a quick visual review, open `/xmas-slay/docs/journey-preview.html` on the dev
server. Choose departure, any regional approach or return; use the time slider,
pause and phone sizes to inspect each shot. `node scripts/render-journey-review.mjs`
also writes desktop/portrait/landscape filmstrips after `npm.cmd test` compiles
the game modules (using the optional local Canvas preview dependency).

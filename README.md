# Xmas Slay

A browser rhythm game with nine multi-track MIDI arrangements supplied from
SheetSound. Fly through the lead melody while piano/strings, bass, percussion,
and additional instruments accompany you automatically. Missing a target leaves
a gap in the lead; the ensemble continues. Flight speed changes the tempo and
passing village together, without transposing the instruments.

## Play

The next offscreen note has a faint glow at the right edge showing its general
height. It brightens briefly before entry: 0.95 seconds on Easy, 0.75 on Normal,
0.5 on Hard and 0.35 on Expert, adjusted for flight speed. Higher difficulties
also dim the glow. It does not reveal exact pitches, chord targets or gold notes.

Choose **Christmas Eve** on the main menu to explore a twelve-stop world map,
then **Begin world flight**. The campaign runs continuously for approximately
20:51 at Normal cruise speed including travel, using bundled songs as placeholders for five future
regional arrangements. Inspecting a map stop does not change the starting point.
You take off once from Santa’s North Pole workshop, then reach the Pacific and travel through all twelve chapters, with
regional scenery, current/next destination labels and an overall progress strip.

Spirit, streaks, precision and speed history continue across borders. There are
no chapter retries or skips; misses affect the score but never stop the journey.
The 2×, 4× and 8× Spirit tiers visibly charge Santa, the sleigh and reindeer,
with attached glow and independently pulsing translucent energy. Musical notes
and stars launch only from the sleigh, spreading farther and faster at higher
tiers while flight leaves the cheer behind. The lead receiver stays clear;
1× cruise emits nothing. Smaller screens use fewer cheer particles, and reduced
motion keeps the glow steady. The Spirit meter gradually warms the team's
colours toward the next tier; once charged, it also builds glow and cheer
strength. Earning a tier starts its effects immediately, while losses fade
quickly to the lower appearance. Collect 5, 15 and 30 consecutive deliveries to
reach the three charged tiers; a miss or roof contact drops one tier.
Pause or audio interruption freezes the flight. **End world flight** abandons the
attempt; reloading also ends it. One final score and each chapter's delivery
accuracy appear at the end. World personal bests save separately from carol and
instrument-setup scores. The online boards remain for standalone carols.
See the [world route and soundtrack guide](docs/WORLD_JOURNEY.md).

Houses share the team's layered storybook style, with two domestic architectural
inspirations per region, warm framed windows and region-appropriate roof receivers.
Solo carols use a snowy cottage mix. Open `/xmas-slay/docs/house-preview.html` on
the dev server for a silent study of all 24 styles and phone/desktop compositions.

Regional trees use varied storybook silhouettes, cottage-based proportions, and
seeded groves with clearings. A silent scenery study at
`/xmas-slay/docs/scenery-preview.html` on the dev server offers all twelve regions,
desktop/phone sizes, seed and tempo controls, takeoff, and real world borders.

Each world region also has two distant landmark groups: recognizable city
silhouettes and mountain profiles, softened into the regional sky. These scroll
at one quarter of the farthest hills' speed and dissolve between destinations.
The scenery study includes all 24 original landmark silhouettes and a chapter
gallery for reviewing their placement behind the hills, clouds and notation.

For an individual song, choose **Single Song** from the main menu. **How to Play**
opens four animated lessons with optional sound. **High Scores** includes default-setup
song bests and the separate local Christmas Eve best. **Credits & Licenses** and
**Sound** are available below the four choices; the player bar appears during setup/play.

Run `npm run dev` from this folder, then open the URL Vite prints, normally
**http://localhost:5173/xmas-slay/**. Open **Single Song**, choose a carol,
then click **Take flight** to play. The picker shows duration, target count, and
cruise tempo. **Choose another carol** on pause or results returns to selection,
clearing the run while keeping volume and mute. Replay keeps the current song.
Use Vite instead of VS Code's **Go Live**: this project needs TypeScript compilation.

Instrument selection and whole-song review are hidden developer tools. Add
`?dev=1` to the game URL, then open **Developer instruments**. Normal players
always use the released per-song defaults, ignoring saved developer choices.
Custom setups retain local bests, but only runs matching the bundled defaults
can submit online scores. Local developer defaults cannot change eligibility.
The [developer instrument guide](docs/INSTRUMENT_SETUPS.md) covers editing and
exporting defaults. Development guest login is configured; online boards still
need provisioning. Follow the
[LootLocker setup guide](docs/LOOTLOCKER_SETUP.md) to connect the Game API key,
generate matching boards and test submissions before publishing.

## Difficulty

Choose a difficulty using the compact Easy / Normal / Hard / Expert button row
before starting either a single song or the World Tour. One
selection is remembered across both screens and browser visits. Normal is the
default; difficulty stays fixed through the flight, pauses, borders and replays.

| Mode | Minimum speed | Cruise speed | Maximum speed | Hit-zone scale |
| --- | --- | --- | --- | --- |
| Easy | 0.6x | 0.8x | 1.25x | 150% |
| Normal | 0.8x | 1x | 2x | 100% |
| Hard | 1x | 1.25x | 2.5x | 80% |
| Expert | 1.2x | 1.5x | 3x | 60% |

Zone scale affects Perfect, Good and roof heights, plus late Good and roof timing
allowances. These are provisional playtest values in `src/game/difficulty.ts`.
The visible receiver halos and accuracy-based pitch feedback follow the same rules.
World travel also uses the selected speed. Large jumps may be unreachable at
Expert maximum speed; steering assistance remains the same.

Personal bests and online rankings are separated by difficulty. Existing Normal
keys and records are retained. World bests remain independent of song bests.
High Scores uses difficulty tabs: each shows only that mode's song scores, total
and Christmas Eve best. The selected tab also filters online rankings; browsing
scores does not change the difficulty selected for play.
The original exponential speed bonus is unchanged: the maximum final-score
multipliers are approximately 1.41x, 4x, 8x and 16x respectively.

| Control | Action |
| --- | --- |
| Move the mouse | Steer the lead reindeer; right speeds up, left slows down |
| Drag the left steering strip | Guide altitude directly and use deliberate sideways drags for speed |
| W/S or Up/Down | Fly up/down; release to settle onto the nearest melody lane |
| A/D or Left/Right | Slow down / speed up within the selected difficulty |
| Space (ready screen) | Start the flight |
| Escape | Pause / resume |

The sleigh and reindeer begin on the snow at the North Pole, with Santa’s workshop
and a striped departure pole. Clicking **Take flight** starts a three-second
automatic ground run and climb. The front pair lifts
first, followed by the middle and rear pairs; the taut harness lifts the sleigh
last. Santa climbs off the top of the screen; the camera pans up until the ground
disappears, and a tiny silhouetted team crosses the moon. The camera pans down
into the destination and Santa swoops in from the upper left. The song's complete
count-in starts after this nine-second departure; controls unlock on arrival.
World borders use a six-second version of the same travel shot. After the final
song's release, an eight-second homeward sequence ends with a North Pole landing,
then results appear. Travel adds silence around the complete arrangements.
Pausing or an audio interruption freezes travel too. Restarting repeats takeoff.
Open `/xmas-slay/docs/journey-preview.html` for a silent, seekable study of every
departure, regional transition and homeward landing at desktop and phone sizes.

The lead reindeer and its halo follow the mouse within the playable
sky. Up/down sets altitude; moving forward/right of the cruise position increases
tempo smoothly toward the selected maximum; moving backward/left slows it toward
the selected minimum. Neutral steering returns to that mode’s cruise speed. The
lead and halo stay visible at the left edge while Santa's sleigh trails off-screen.
On touchscreens, drag up or down in the left steering strip to move the lead
the same distance on screen. Small sideways movements keep cruise speed. Drag
farther right or left to speed up or slow down. Lift your thumb to hold altitude
and ease back to cruise. Moving the mouse out of the sky also returns to cruise.
The game runs in landscape. Use **Fullscreen** on song or tour setup or in **Pause**
where your browser supports it. Touchscreen audio controls are under **Pause → Audio**.
Rotating to portrait or leaving fullscreen during flight pauses the song. Keyboard
flight gently settles onto the nearest pitch used by the carol when you release
the vertical keys, then holds that lane. It does not follow upcoming notes for you.
Switch between pointer and keyboard by moving the pointer or pressing a direction key.

The storybook team flies in three staggered pairs, with a shared articulated
gallop and smaller, darker far animals. The reindeer follow the leader's path with a progressively longer delay, and
Santa's sleigh trails by about a quarter second. The harness bends through climbs,
descents, and changes of speed. The leading halo still owns note judgments;
presents leave from the trailing sleigh. Pausing freezes the entire team.
On contact Santa reaches for a parcel, winds up, and throws it from his hand;
his other hand keeps the reins. The short wind-up leaves scoring and note feedback immediate.
The curved sleigh settles into turns, while Santa, his hat and the sack respond
with restrained secondary motion. Ground-run hooves track the passing snow;
the flying cadence follows the music tempo. A silent visual study with desktop
and phone views is available at `/xmas-slay/docs/team-preview.html` on the dev server.

Sheet music keeps the same spacing as you move forward or backward. Faster tempo
makes the notes scroll past faster: at 2x they travel twice as fast and give you
half the real time to react. Notes and foreground houses share the same scrolling
speed, including during takeoff. Moving the lead forward closes the distance to
the notes without moving them away, and leaves less preview space ahead.
Missed notes keep travelling behind the team until they leave the screen.
Collected notes burst into snowflakes that scatter and fall. Hitting any member
of a chord bursts every notehead into snow; gold notes make larger explosions
with more flakes and a wider spread. Falling snow and note fragments are swept
aside by the reindeer, Santa and the sleigh, then curl and drift in their wake.
The disturbance follows the trailing team's turns and grows with flight speed.

Fly up and down to meet the approaching musical notes in the leading reindeer's
halo. At cruise, crossings match the musical beat; moving ahead reaches notes
earlier and hanging back reaches them later. Ordinary notes automatically launch presents and build
Xmas Spirit. Maintain altitude through repeated notes. Larger gold notes marked
**2×** collect automatically with the same accuracy rules and earn double points.
Space has no effect during flight. Release the
horizontal control to ease back to cruise speed. Obstacles and collectibles are
deferred.

You make the music as you fly:

| Contact | What you hear |
| --- | --- |
| Perfect | In tune at the center, with subtle detuning as precision falls |
| Good | The lead slightly flat, with more detuning for lower height/timing precision |
| Roof | A quieter, flatter lead; wider near-passes sound further off-key |
| Miss | A gap until you fly back through the note and play it late |

Only actual contacts play the lead melody, including gold notes. Chord
accompaniment, bass, percussion, and additional instruments play their original
MIDI parts automatically, including during missed passages. Some editions use
pitched timpani instead of a drum kit; Silent Night remains a piano arrangement.
No invented drum loop is added to those scores. The MIDI drum part uses its
actual GM keys: for example, key 54 is tambourine, even where the source page
calls the part sleigh bells.

The melody can pass between instruments during a song. Explicit source mappings
follow these handoffs. Exact melody doubles in named lead instruments are gated
with the player, so they do not leak automatically when the target is missed.
Fly through any member of a joined lead group to play all its voices once. Each
voice retains its source instrument, velocity, pitch, and length. Silent Night's
highest right-hand notes are playable; its lower chord tones and left hand are
automatic. Points and deliveries count once per target.

The five-line staves share the same pitch projection as the notes and flight
targets. Normal melodies use treble (E4–F5); low parts use bass or a grand staff.
High lead sections use a labelled octave clef such as **Treble · 8va**, selected
for the whole instrument section so passing notes do not make the staff jump.
The complete staff and note range fit within the playable sky. Notes just beyond
a staff use short ledger lines that extend to their actual pitch.

The active choices are Jingle Bells, Carol of the Bells, God Rest Ye Merry
Gentlemen, Joy to the World, O Christmas Tree, Silent Night, The First Noel,
We Wish You a Merry Christmas, and Christmas Eve Lights. The latter is an
original SheetSound composition; the arrangements are licensed for game use,
rather than being CC0. Each route has a four-second count-in, the source MIDI's
complete intro and ending, and two seconds for the final release. Jingle Bells
is the default, with 208 melody targets and a 2:01 route.

A locally bundled GeneralUser GS SoundFont and SpessaSynth's audio engine supply
real GM instruments. The approximately 32 MB bank loads once; changing songs
reuses the same context, engine, and bank. Verified bank bytes also persist in
browser Cache Storage, so later visits can reuse them without a download.
Blocked storage or quota limits fall back to normal loading. Bank changes need
an updated byte count and SHA-256 in `src/config/audio-bank.json`; the release
build checks this metadata against the original bank before publishing.
The **Mix** button beside the master
volume opens a live audio mixer, including on phones. Player notes,
accompaniment (including bass), drums, and count-in each have their own level
and mute; master controls the whole ensemble. Defaults are Master 75%, Player
100%, Accompaniment 45%, Drums 35%, and Count-in 50%. These are provisional
listening defaults. Preferences persist across songs and reloads on this browser.
Mute preserves the chosen level; moving a slider unmutes only that row.
**Reset audio defaults** restores every level and clears all mutes. Escape closes
the mixer before pausing the game. Opening the mixer keeps the flight running.
Pausing silences it, and resuming restores held accompaniment without replaying
old lead contacts or percussion attacks. Tempo changes keep pitch fixed and
retime remaining note lengths. Credits and the
[active MIDI audit](sources/music/MIDI_AUDIT.md) document source coverage and roles.

Every note is Perfect within 1.8% of viewport height when the lead crosses it,
or Good within 3.5%. A late altitude correction within 150 ms can still be Good.
Near passes within 6% during the 240 ms window hit the roof; other passes miss.
Sharing a note's altitude does not collect it before the lead reaches it.
Missed notes remain playable while visible: flying back through one at the right
altitude collects and sounds it once, even out of sequence. The accompaniment
and song clock keep moving. Return pickups count as Good with at least the full
late timing penalty; they retain the first approach speed and do not restore a
broken streak. The miss becomes a delivery in results. Already played notes,
including roof contacts, cannot sound or score again.

These are source-song timing windows measured along the chart relative to the
lead, so slower playback gives more real time to react when holding a steady
horizontal position. Gold notes count as one delivery and gain the same Spirit
and combo increment as ordinary notes.
Each chimney scores once. Xmas Spirit builds through **1× → 2× → 4× → 8×**.
It takes 5 consecutive deliveries to reach 2×, then 10 more for 4×, then 15 more
for 8×. The delivery completing a tier earns the new multiplier. Perfect and
Good both advance one step; gold notes and chords also count once. A roof hit or
miss resets streak and tier progress and halves the multiplier, down to 1×.
Earned points stay banked. Spirit and progress do not decay during rests.
There are no lives. The level ends at the selected score's authored duration, then shows your results.

Closer hits and faster flying earn more. Each successful delivery scores:

```text
points = round(100 × goldBonus × heightFactor × timingFactor × streakMultiplier)
goldBonus = 2 for gold notes, otherwise 1
heightFactor = 1 − 0.5 × clamp(heightError / 0.035, 0, 1)
timingFactor = 1 − 0.5 × clamp(abs(timingError) / 0.15, 0, 1)
```

Height error is a fraction of viewport height; timing error is in source-song
seconds along the chart. All notes use height at their crossing, or height and lateness at their
first successful late crossing. Points
vary continuously within Perfect and Good. Roof hits and misses earn zero.
Only the delivery's final points are rounded, after applying its earned Spirit
tier. The HUD shows this delivery subtotal and a projected final speed bonus.

At each target's first lead crossing, average actual playback speed over the
preceding **0.5 seconds of active playback**. A quick flick forward earns only
a partial reward. Pauses and interruptions add no time; short approaches use
only available playback. For example, 0.4 real seconds at 0.8× followed by 0.1
seconds at 2× gives a 1.04× approach speed. Late corrections and misses retain
the original crossing sample, including when the lead moves back and recrosses.

Average these samples equally across **all targets, including misses**. Gold
notes and grouped chords each contribute one sample. Empty passages add none.
Any targets still unresolved when finishing use available speed history without
adding synthetic playback. A new run clears all samples.

```text
speedBonus = 4 ^ (averageApproachSpeed − 1)
Christmas Magic = round(deliverySubtotal × speedBonus)
```

| Average approach speed | Final speed bonus | With a 10,000 delivery subtotal |
| --- | ---: | ---: |
| 0.8× | 0.76× | 7,579 |
| 1.0× | 1.00× | 10,000 |
| 1.25× | 1.41× | 14,142 |
| 1.5× | 2.00× | 20,000 |
| 1.75× | 2.83× | 28,284 |
| 2.0× | 4.00× | 40,000 |

Calculations use unrounded averages and multipliers. Speed is applied once at
the end, not to each delivery. Results show the subtotal, speed bonus, average
flight speed, best streak, peak Spirit, and **Hit precision** (the successful
deliveries' average heightFactor × timingFactor). No deliveries means zero
points and a dash for precision; missed targets still contribute speed.
Delivery accuracy remains the fraction of targets successfully delivered.
The final score rolls from subtotal to Christmas Magic over 1.2 seconds (or
appears immediately with reduced motion); replay and song selection stay usable.
Tier thresholds and speed-curve strength in `TUNING` are provisional playtest defaults.

The player provides volume, mute, pause/resume, progress, and credits. Switching
tabs or windows pauses the flight; resume explicitly when you return. Restart
the carol from the pause or results screen. Seeking during a run is disabled.

## Development and checks

See the [performance and security review](docs/PERFORMANCE_SECURITY.md) for the
current dependency, caching, rendering and browser-validation details.

```sh
npm ci
npm test
npm run build
npm run dev
```

Tests cover pointer steering and proportional tempo, trailing motion at 30/60/120 FPS,
keyboard lane holding, touch capture and automatic gold collection, continuous precision scoring,
active-time speed averaging and resistance to speed flicks,
two-dimensional judgments, swept note crossings, double-point gold notes,
ground contact and takeoff, transition reachability at maximum tempo, Spirit/scoring, and
the complete chart at 30/60/120 FPS with changing tempo. App and render checks
include launch pause/interruption, resizing, replay, and bounded particle counts.
All nine MIDI imports are checked independently against the source bytes:
notes, tracks, pitches, velocities, programs, onsets, lengths, meter, and total
duration. Every source note belongs exactly once to a playable lead or the
automatic arrangement. Tests cover melody handoffs, piano splitting, complete
all-missed backing at changing tempos, pause/resume, detuned contacts, song
switching, and desktop/phone rendering. Archived CC0 piano fixtures remain in
the test suite; they are not offered by the active song picker.

The production AudioWorklet is also rendered offline through its actual
SoundFont engine, checking finite, non-silent PCM and mix headroom for all nine
complete songs at the default mix and maximum settings, including all-pitched
playable setups. Isolated fixtures check each channel's gain, exact zero/mute,
and live mute/unmute on held notes and release tails. To regenerate the listening
examples and reports:

```sh
npm run build
node scripts/render-midi-review.mjs
```

This writes `.artifacts/audio-review/jingle-bells-perfect.wav`, a corresponding
`jingle-bells-miss.wav`, full-song metrics, and `isolation.json`. These are engineering checks and
listening examples; a live browser/device listening pass remains separate.

`levels.ts` registers the generated `levels/midi-carols.json`. The active source
files and role mappings live in `sources/music/catalog.json`, outside the public
asset folder. Regenerate with `node scripts/import_midi.mjs`, or verify without
writing with `node scripts/import_midi.mjs --check`. `@tonejs/midi` is used only at
build time. The importer rejects tempo/meter changes or controller automation
that this edition's format cannot yet represent, rather than silently losing it.
All supplied files use constant tempo/meter and no controller/pitch automation.

`orchestra-core.ts` schedules note-on/off events in source-song time inside an
AudioWorklet. Its position/anchor/rate come from the same AudioContext clock used
by flight and scoring. Tempo changes leave samples at their original pitch.
Lead instruments use isolated channels, so imperfect-hit detuning never affects
backing instruments. `soundfont-sink.ts` renders the source GM programs and drum
keys using SpessaSynth core. No external MIDI player, runtime CDN, or streaming
service is used. The GeneralUser bank and third-party licences are bundled in
`public/audio/`; music licensing is documented in
[public/music/CREDITS.md](public/music/CREDITS.md).

The old MusicXML importer and unchanged piano/MP3 sources are retained under
`sources/archive/music/` for historical audits, outside the shipped game. Its focused percussion-mapping regressions can be run with
`python -m unittest discover -s tests -p test_import_musicxml.py`.
These sources are not played during the current game. Keyboard, mouse, touch,
steering, collection, scoring, and scenery remain in their existing modules.

## Getting started
1. Install Node.js 24 LTS (24.12 or newer) (see instructions below).
2. From the project folder (the directory containing `package.json`), install dependencies:
   ```bash
   npm install
   ```
3. Start the dev server:
   ```bash
   npm run dev
   ```
4. Open the printed `http://localhost:...` URL in your browser.

### How to install Node.js 24 LTS (24.12 or newer)
- **Windows (recommended):**
  1. Download the latest 24.x LTS installer from [nodejs.org](https://nodejs.org/en/download/prebuilt-installer).
  2. Run the installer and keep the default options (it adds `node`/`npm` to your PATH).
  3. Restart any open terminals so they pick up the new PATH entries.
- **macOS & Linux (recommended):**
  1. Install `nvm` (Node Version Manager) by following the official instructions for your shell: <https://github.com/nvm-sh/nvm#installing-and-updating>.
  2. After installing `nvm`, run `nvm install 24` to install Node.js 24 and `nvm use 24` to activate it.
  3. Confirm the version with `node -v` (it should print something like `v24.x.x`).
- **Direct downloads:** If you prefer not to use `nvm`, download platform-specific installers or binaries from <https://nodejs.org/en/download> and ensure `node` and `npm` are on your PATH.

## GitHub Pages deployment

In the repository's **Settings → Pages → Build and deployment**, set **Source**
to **GitHub Actions**. Push the changes to `main`, including the deletion of
`.github/workflows/jekyll-gh-pages.yml` and `.github/workflows/webpack.yml`.
Only **Deploy to GitHub Pages** (`.github/workflows/deploy.yml`) should publish
the site: it installs dependencies, runs the checks, builds with Vite, and
uploads `dist/`. A Jekyll or branch-root deployment serves the development HTML
and leaves the screen black with 404s for `src/main.ts`, `style.css` and `world.css`.

Wait for that workflow's deployment to succeed, then open
**https://robopony2k.github.io/xmas-slay/**. The `/xmas-slay/` base in
`vite.config.ts` matches this repository URL. Do not upload the source
`index.html` by itself; Vite generates the deployable one in `dist/index.html`.
The release check verifies its compiled JavaScript and CSS links exist under
`/xmas-slay/assets/`.

To check the production build locally, run `npm run build`, then
`npm run preview` and open **http://localhost:4173/xmas-slay/**.

## Troubleshooting
- **CORS error when loading `main.js`**: Make sure you are visiting the local dev server URL (e.g., `http://localhost:5173`) instead of opening `index.html` via `file://`. Browsers block file-based script requests.
- **`ENOENT: no such file or directory, open '.../package.json'` during `npm install`**: Run the command from inside the project directory (`xmas-slay`) so Node can find `package.json`.

## Scripts
- `npm run dev` — start the Vite dev server.
- `npm run build` — type-check and build for production.
- `npm run preview` — preview the production build locally.

## Menu and release checks

The home screen has four choices, with song setup, the world map and visual help
on separate screens. The guide uses isolated real renderer/scoring state; it
never writes scores. Sound is opt-in and stops when navigating away or losing
focus. Reduced motion provides still examples and a **Next moment** control.

`npm run build` verifies the saved publisher license excerpt, builds the game,
and checks that release notices resolve and archived music assets are absent.
The shipped SheetSound license contains the complete saved license body without
the publisher website's scripts, fonts or navigation. Regenerate it with
`node scripts/build-licenses.mjs` if its retained source changes.

`scripts/review-menu.mjs` checks the production preview on port 4173 against a
disposable headless Chrome instance on debugging port 9334. It checks desktop
and short landscape layouts, the portrait pause, touch steering, guide audio,
credits links, and developer access. It saves screenshots and a report to
`.artifacts/menu-review/`.

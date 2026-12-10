# Per-song instrument setups

On the ready screen, select a carol and click **Review song & instruments**. The panel
shows tempo, time signature, route duration and source note count. Each part
shows its instrument, musical role, note count and pitch range.

- **Arranged melody** is the existing curated tune, including instrument handoffs
  and matching melody doubles. It is the fallback when no song default is configured.
- Tick individual pitched MIDI parts to add them to the playable chart.
- Untick Arranged melody to play only your chosen parts, such as both piano hands
  or the bass. At least one playable part is required.
- Drum-kit parts remain automatic. Pitched percussion, including glockenspiel and
  timpani, can be selected like other pitched instruments.
- Unselected parts play automatically. Simultaneous selected notes form one
  target; contact with any member plays the entire group once.

The live preview reports target, playable-note and automatic-note counts. **Use
these parts** applies the reviewed song and choice and resets the run. **Cancel**
discards unsaved drafts; an explicitly saved default remains saved.
**Melody preset** restores the curated melody draft. Choices are remembered separately
for each song on this browser. The panel cannot change a running or paused run;
return to song selection first. Edited setups use a stable staff layout across
their full pitch range, preventing rapid clef changes between concurrent parts.

## Review a whole song without flying

The reviewer builds the same chart as gameplay every time you toggle an instrument.
The entire song is visible as a density overview, with shaded bands for long waits.
Click the overview or move the **Inspect song time** slider to examine the pitch
chart. Choose 6, 12 or 24 seconds of detail, or display the full song. Dots are
playable pitches; vertical lines join members of one simultaneous target; gold
marks double-point targets; horizontal tails show source note lengths. Pitch
heights use the game's own projection.

Statistics show target count, average density, busiest rolling five seconds,
closest consecutive targets and longest wait. **Inspect busiest section** jumps
to the densest window. The wait buttons are sorted longest first and jump to
their respective gaps. Set the wait threshold to 1, 2, 3 or 5 real seconds and
compare 0.8×, 1×, 1.5× or 2× flight speeds. These are measured chart statistics,
not a difficulty rating or a claim that every target requires a separate movement.

Waits are between target attacks: a sustained note can still leave a long wait
before the next target. Intro and ending waits are included and labelled. Timeline
labels use source song time; the staged takeoff and return journey are excluded.
**Play selected parts** auditions just the checked playable voices with their
original instruments, pitches, velocities and note lengths. Unchecked parts,
automatic drums and count-in stay silent. Playback follows the inspection cursor
and flight speed: scrub or click a wait/busy section to listen there, pause to
retain the position, or **Stop** to return to the beginning. Changing instruments
updates the audition at the current time; switching songs stops and resets it.
The existing **Master** and **Player notes** mixer settings also control preview
audio. Closing/applying the panel or leaving the window pauses the preview.

The reviewer never starts a flight, modifies score records or advances the game
clock. Switch songs inside the panel to compare all levels;
unsaved instrument drafts are retained until the panel is closed.

## Choose and ship song defaults

**Save as song default** saves that song's reviewed setup in this browser and makes
it the remembered choice for its next selection. **Load song default** restores
the saved default to the draft. Custom playable choices and saved defaults remain
separate; **Use these parts** can still play a one-off variation.

After saving the desired defaults, **Export all defaults** reveals JSON for every
song. Copy it into `src/config/instrument-defaults.json` and build the game to ship
the reviewed defaults. Export includes saved defaults, with configured bundled
defaults or arranged melody for songs you have not saved; unsaved checkbox drafts
are not exported. No shipped instrument choices have been changed by adding the
reviewer. Personal choices still take precedence for returning players.

Both browser and bundled defaults contain the full MIDI source hash and are
validated against that song's pitched tracks. Invalid or changed-source settings
fall back safely to the bundled choice or curated melody. Browser storage key:
`xmas-slay:level-defaults:v1`. A failed save is reported. The leaderboard-plan
script uses bundled defaults, so exported setups and generated default boards agree
after the JSON is installed. World Journey retains its separate authored arrangement.

## Fair comparison

Each setup has its own identity containing:

1. Song ID and source MIDI fingerprint.
2. Scoring version and arrangement-rule version.
3. Whether Arranged melody is included.
4. A canonical set of selected MIDI track IDs.

Checkbox order and repeated IDs cannot create duplicate identities. Choosing a
different setup or a different source edition produces a separate identity.
The completed run captures that identity before score submission; later
selection changes cannot redirect it to another board. All five online periods
use the same captured setup identity.

**Your scores** lists separate bests for completed setups and the currently
chosen setup for each song. The combined personal total sums these setup bests;
it is not an online ranking. **Online top 10 → Playable parts** lets you view
your current setup, the default, and setups completed on this browser.

The current local namespace is `xmas-slay:scores:v3`, with return pickups scored
as late deliveries. Earlier v1 and v2 saves remain in
browser storage but are not mixed into the current setup comparisons. Invalid or
outdated source identities are excluded. Instrument preferences also include
the full source hash, so a changed track layout resets safely to the melody.

`src/game/arrangement.ts` owns selection validation, source reconstruction,
chart/backing partitioning, and identity generation. `PARTS_RULES` must be
incremented when playable grouping/selection semantics change; `SCORE_VERSION`
must be incremented when scoring changes make results incomparable.

## Online board activation

The current `src/config/leaderboards.json` has an empty `gameKey`; online scores
are not connected yet. Local setup bests work without an account. The game will
only read/write the exact setup's board and never fall back to a song-wide
leaderboard. An uncreated board reports that setup's leaderboard is unavailable.

Generate concrete LootLocker board definitions without making any API calls:

```sh
# All nine default melody setups, five periods each:
node scripts/leaderboard-plan.mjs

# Jingle Bells, both piano hands instead of the arranged melody:
node scripts/leaderboard-plan.mjs --song jingle-bells --tracks 3,4 --no-lead --output .artifacts/piano-boards.json

# Add chosen parts to the arranged melody:
node scripts/leaderboard-plan.mjs --song jingle-bells --tracks 3,4
```

Track IDs are the zero-based IDs in the source performance's `tracks` array.
Use `--challenge <key>` to generate definitions for a known setup identity.
The script bundles the actual game identity functions, so definitions and
browser requests use identical keys. It creates only a local reviewable JSON
file, by default `.artifacts/leaderboard-plan.json`.

For each definition, create a **Player** leaderboard in the LootLocker console
with the exact `request.key`, descending order, Game API writes enabled, and
**overwrite score on submit disabled**, so each player keeps their highest score.
Apply the supplied UTC reset schedule separately: midnight daily, Monday-start
weekly, first-of-month, first-of-year; all-time has no reset. Definitions include
both the create-board request fields and the required reset schedule. See
[LootLocker's board configuration](https://docs.lootlocker.com/game-systems/leaderboards/how-to/configure-leaderboard-in-web-console/)
and [create-board API](https://ref.lootlocker.com/admin/api-5291249).

Configure the public Game API key in `src/config/leaderboards.json` and use the
matching development/production environment. Admin tokens and server keys belong
only in management tools, not in the browser configuration. New custom setups
need their own board definitions activated in that environment. The game does
not create thousands of possible combinations from an unprivileged browser.

## Checks

`npm test` covers all nine songs' pitched parts, no duplicated/missing source
notes, canonical identity uniqueness, retained automatic drums, settings
persistence, source-version isolation, separate bests, all five leaderboard
periods, immutable submission identity, and actual app edit/cancel/apply flows.
Playback, grouped scoring, and desktop/phone canvas rendering are exercised for
solo parts and combined setups. Network API checks use a fake service; no live
LootLocker account or boards have been configured by these tests.

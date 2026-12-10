# Archived CC0 piano audit

The active game now uses the nine supplied multi-track MIDI files. See
[MIDI_AUDIT.md](MIDI_AUDIT.md) for current note coverage, roles, and audio checks.
The following describes the earlier piano editions, retained as test fixtures.

# Christmas carol library audit - 8 December 2026

## Sources and coverage

The library contains 15 [Open Score Library easy piano arrangements](https://musicnotesdir.com/christmas-carols-easy-piano/), each released under CC0 1.0.
Unchanged source files, their embedded license declarations, and a download
manifest are bundled under `public/music/`. The [credits](CREDITS.md) link every
source page and file; generated score metadata records individual SHA-256 hashes.

| Carol | Written pitch segments | Sounding attacks | Targets | Concurrent groups |
| --- | ---: | ---: | ---: | ---: |
| Jingle Bells | 161 | 161 | 97 | 32 |
| Angels We Have Heard on High | 155 | 155 | 77 | 39 |
| Away in a Manger | 76 | 76 | 44 | 16 |
| Deck the Halls | 122 | 122 | 68 | 27 |
| God Rest Ye Merry, Gentlemen | 137 | 137 | 68 | 35 |
| Hark! The Herald Angels Sing | 146 | 146 | 76 | 35 |
| It Came Upon the Midnight Clear | 104 | 98 | 66 | 16 |
| Joy to the World | 107 | 107 | 58 | 25 |
| O Come, All Ye Faithful | 128 | 128 | 62 | 33 |
| O Come, O Come, Emmanuel | 119 | 119 | 59 | 30 |
| O Little Town of Bethlehem | 105 | 105 | 57 | 24 |
| Silent Night | 70 | 70 | 46 | 12 |
| The First Noel | 121 | 121 | 73 | 24 |
| We Wish You a Merry Christmas | 48 | 48 | 30 | 9 |
| What Child Is This? | 105 | 103 | 71 | 16 |

Written segments include tied continuations. Those segments are merged into
single sustained attacks, preserving pitch and total written length without
retriggering them. Unison voices at the same onset are coalesced at their longest
length. The original Jingle Bells score still preserves all 161 attacks in 97
targets, including 32 concurrent groups.

`python scripts/import_musicxml.py --check` verifies deterministic regeneration
of the complete library and the compatible Jingle Bells chart/metadata files.
Independent Node tests read every source file and compare all sounding pitches,
octaves, onsets, and durations with the playable data. They also verify source
hashes, pickups, written segment counts, meter, and total route durations. Rests
do not become pitched targets. The importer rejects broken ties, unmatched
pickups, incomplete measures, repeats/endings, grace notes, and transpositions
that it cannot safely interpret.

## Selection and gameplay checks

The start screen offers a labeled native selector with duration, target count,
and tempo. Pause and results provide a route back to song selection. Changing
songs clears score, history, voices, progress, and scene state while preserving
volume/mute and reusing one audio context. The picker is disabled during flight
and startup. Replay and restart retain the selected song. Track labels, result
labels, timing, note heights, seeded scenery, and credits follow that selection.
All playable data is bundled, so choosing a song requires no network request.

All 15 songs are completed in automated gameplay checks at 0.8x and 2x. Their
scenes are checked at desktop and phone sizes. App-level tests choose and start
every song, play its first group, return from pause/results, and verify reset,
source credits, audio-context reuse, and master-volume retention. Accompaniment
checks align the first full bar after a pickup and use each score's meter.

## Earlier chart and listening review

The earlier recording-derived Jingle Bells chart held 300 single pitches over
three repeated sections and omitted bass, harmonies, opening material, and note
lengths. The unchanged Kevin MacLeod reference recording remains credited and
bundled, but is not played. Coverage is complete for the selected CC0 piano
editions; it does not claim to reproduce every verse or a different recording.
Bell timbre, mix, and imperfect-hit detuning remain subject to human listening
review, separate from the verified note and timing coverage.

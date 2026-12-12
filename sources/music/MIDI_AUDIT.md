# Active MIDI arrangement audit - 8 December 2026

The active song picker contains exactly the nine files supplied by the user from
[SheetSound](https://sheetsound.com/music/christmas). All source bytes are retained
unchanged outside the public asset folder; file hashes appear below. Every source
note belongs exactly once to either a player-triggered lead group or automatic
accompaniment. Count-in clicks are separate game cues and are not source notes.

| Song | Source notes | Gated lead voices | Melody targets | Automatic notes | Route seconds |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Jingle Bells](https://sheetsound.com/music/jingle-bells-festive) | 2488 | 320 | 208 | 2168 | 121.200 |
| [Carol of the Bells](https://sheetsound.com/music/carol-of-the-bells-orchestral) | 815 | 297 | 169 | 518 | 67.200 |
| [God Rest Ye Merry Gentlemen](https://sheetsound.com/music/god-rest-ye-merry-gentlemen-orchestral) | 746 | 206 | 139 | 540 | 104.571 |
| [Joy to the World](https://sheetsound.com/music/joy-to-the-world-orchestral) | 806 | 294 | 178 | 512 | 89.077 |
| [O Christmas Tree](https://sheetsound.com/music/o-christmas-tree-jazz) | 1231 | 124 | 124 | 1107 | 108.273 |
| [Silent Night](https://sheetsound.com/music/silent-night-piano) | 433 | 101 | 101 | 332 | 141.000 |
| [The First Noel](https://sheetsound.com/music/the-first-noel-orchestral) | 764 | 221 | 148 | 543 | 111.000 |
| [We Wish You a Merry Christmas](https://sheetsound.com/music/we-wish-you-a-merry-christmas) | 1465 | 272 | 167 | 1193 | 72.428 |
| [Christmas Eve Lights](https://sheetsound.com/music/christmas-eve-lights) | 503 | 79 | 61 | 424 | 80.348 |

Route lengths include a four-second count-in, the complete MIDI timeline, and
two seconds for the final release. MIDI velocity, GM program/channel, pitch,
onset and duration are preserved. Tempo is the MIDI microseconds-per-quarter
value, including its small integer-rounding differences from printed BPM.

## Lead handoffs and automatic roles

Handoff positions below are quarter-note beats from the start of the source
MIDI, before the count-in. They are curated musical roles, not a heuristic that
guesses every high note is melody. Named exact melody doublers are gated only
when onset, duration, and pitch class match the lead and the doubling track has
one note at that onset; chord accompaniments remain automatic.

### Jingle Bells

Lead: `flute` 0 to end.
Matching melody doublers: `glock`.

Other notes retain these automatic roles: `glock`: additional (glockenspiel, channel 1), `flute`: additional (flute, channel 2), `horn`: chords (french horn, channel 3), `pnoR`: chords (acoustic grand piano, channel 4), `pnoL`: bass (acoustic grand piano, channel 5), `vln`: chords (pizzicato strings, channel 6), `cb`: bass (pizzicato strings, channel 7), `drums`: percussion (standard kit, channel 10).

Source: `jingle-bells-festive.mid`

SHA-256: `ad500f036c111f4d3fd3bd229947099b5b2a1a4811d0df5f7c517a3866057a59`

### Carol of the Bells

Lead: `fl` 0 to 48; `glock` 48 to 144; `vln1` 144 to end.
Matching melody doublers: `fl`, `glock`, `hn`, `vln1`.

Other notes retain these automatic roles: `fl`: additional (flute, channel 1), `hn`: chords (french horn, channel 2), `glock`: additional (glockenspiel, channel 3), `timp`: percussion (timpani, channel 4), `harp`: additional (orchestral harp, channel 5), `vln1`: additional (violin, channel 6), `vln2`: chords (violin, channel 7), `vla`: chords (viola, channel 8), `vc`: bass (cello, channel 9).

Source: `carol-of-the-bells-orchestral.mid`

SHA-256: `53fac908a36fecc62c46753c746a9380bda6ec1a765cabab70b3022a3ad6646f`

### God Rest Ye Merry Gentlemen

Lead: `fl` 0 to 96; `glock` 96 to 176; `vln1` 176 to end.
Matching melody doublers: `fl`, `glock`, `vln1`.

Other notes retain these automatic roles: `fl`: additional (flute, channel 1), `hn`: chords (french horn, channel 2), `glock`: additional (glockenspiel, channel 3), `timp`: percussion (timpani, channel 4), `harp`: additional (orchestral harp, channel 5), `vln1`: additional (violin, channel 6), `vln2`: chords (violin, channel 7), `vla`: chords (viola, channel 8), `vc`: bass (cello, channel 9).

Source: `god-rest-ye-merry-gentlemen-orchestral.mid`

SHA-256: `908221713a43946aaae1d44f7cf4dbfa26f02192729fbad83752cc297362aa59`

### Joy to the World

Lead: `fl` 0 to 96; `glock` 96 to 136; `vln1` 136 to end.
Matching melody doublers: `fl`, `glock`, `hn`, `vln1`.

Other notes retain these automatic roles: `fl`: additional (flute, channel 1), `hn`: chords (french horn, channel 2), `glock`: additional (glockenspiel, channel 3), `timp`: percussion (timpani, channel 4), `harp`: additional (orchestral harp, channel 5), `vln1`: additional (violin, channel 6), `vln2`: chords (violin, channel 7), `vla`: chords (viola, channel 8), `vc`: bass (cello, channel 9).

Source: `joy-to-the-world-orchestral.mid`

SHA-256: `0994e4979f8213aef8e17766543f764658388e7c9e2376cfcc5374c3f26adfa9`

### O Christmas Tree

Lead: `tpt` 0 to end.
Matching melody doublers: none.

Other notes retain these automatic roles: `tpt`: additional (muted trumpet, channel 1), `pnoR`: chords (acoustic grand piano, channel 2), `pnoL`: bass (acoustic grand piano, channel 3), `cb`: bass (pizzicato strings, channel 4), `drums`: percussion (standard kit, channel 10).

Source: `o-christmas-tree-jazz.mid`

SHA-256: `98b08d2ee8ee068b633ad4a2dca7514f5dde58890eed269fb0fd4d14f077a9c3`

### Silent Night

Lead: `pnoR` 0 to end (highest note per onset).
Matching melody doublers: none.

Other notes retain these automatic roles: `pnoR`: chords (acoustic grand piano, channel 1), `pnoL`: bass (acoustic grand piano, channel 2).

Source: `silent-night-piano.mid`

SHA-256: `1a187c327570261bfc52dacbca6ca7c4205b84e1199e9163c60fec95305efe27`

### The First Noel

Lead: `fl` 0 to 87; `glock` 87 to 162; `vln1` 162 to end.
Matching melody doublers: `fl`, `glock`, `vln1`.

Other notes retain these automatic roles: `fl`: additional (flute, channel 1), `hn`: chords (french horn, channel 2), `glock`: additional (glockenspiel, channel 3), `timp`: percussion (timpani, channel 4), `harp`: additional (orchestral harp, channel 5), `vln1`: additional (violin, channel 6), `vln2`: chords (violin, channel 7), `vla`: chords (viola, channel 8), `vc`: bass (cello, channel 9).

Source: `the-first-noel-orchestral.mid`

SHA-256: `2be0b33ab1c3fe56ace0c430c23d40cf209f4b2dff7813d0bd3f7caf248a4048`

### We Wish You a Merry Christmas

Lead: `flute` 0 to end.
Matching melody doublers: `glock`.

Other notes retain these automatic roles: `glock`: additional (glockenspiel, channel 1), `flute`: additional (flute, channel 2), `horn`: chords (french horn, channel 3), `pnoR`: chords (acoustic grand piano, channel 4), `pnoL`: bass (acoustic grand piano, channel 5), `vln`: chords (pizzicato strings, channel 6), `cb`: bass (pizzicato strings, channel 7), `drums`: percussion (standard kit, channel 10).

Source: `we-wish-you-a-merry-christmas.mid`

SHA-256: `444776fffc795b9da7f4ee1406db58a3ca4837d32c85947ffd6c9c8aaed70759`

### Christmas Eve Lights

Lead: `fl` 0 to 84; `glock` 84 to 108; `vln1` 108 to end.
Matching melody doublers: `fl`, `glock`, `vln1`.

Other notes retain these automatic roles: `fl`: additional (flute, channel 1), `hn`: chords (french horn, channel 2), `glock`: additional (glockenspiel, channel 3), `timp`: percussion (timpani, channel 4), `harp`: additional (orchestral harp, channel 5), `vln1`: additional (violin, channel 6), `vln2`: chords (violin, channel 7), `vla`: chords (viola, channel 8), `vc`: bass (cello, channel 9).

Source: `christmas-eve-lights.mid`

SHA-256: `50139bdcd75bfe01c394292c3932dd9a4a84e3c2bd0115bf67e88ebf989101e9`

## Instrument handling

Only actual MIDI channel 10 notes select a GM drum key. Pitched glockenspiel,
harp, and timpani retain their pitched GM programs; timpani is an automatic
percussion-role track. The supplied festive files use keys 36 (bass drum),
39 (clap), 49 (crash) and 54 (tambourine); O Christmas Tree uses 36, 38 (snare)
and 51 (ride). The website describes sleigh bells, but its MIDI key 54 is not
silently relabelled or remapped. The GeneralUser GS bank renders the source keys.
No kit is invented for Silent Night or orchestral editions without one.

SpessaSynth core renders the unmodified GeneralUser GS bank inside a locally
bundled AudioWorklet. Source-song time controls note attacks and releases.
The main transport and worklet share the AudioContext time anchor and rate.
Lead contacts use isolated channels so detuning does not affect accompaniment.

## Verification and limits

- Independent MIDI-byte tests compare all source notes with the union of gated
  lead voices and automatic notes, including programs, channels and velocities.
- Regeneration: `node scripts/import_midi.mjs --check`.
- All-missed runs verify complete accompaniment at changing rates; focused
  checks cover lead duration, pause, resume of held bass, and clearing old songs.
- Every active chart is completed and rendered at desktop and phone sizes.
- App tests select, start, pause and switch all nine songs with one audio context.
- The production worklet is loaded in a minimal AudioWorklet-like global scope
  and renders all nine complete arrangements to finite, non-silent PCM. Full
  report and 30-second perfect/missed-lead WAV examples are generated by
  `node scripts/render-midi-review.mjs` after the production build.
- Hardware latency, live browser/device playback and subjective listening
  balance remain separate from source coverage and offline-render validation.

The MIDI importer currently rejects tempo/meter changes and controller or
pitch-bend automation, rather than omitting it. None of the supplied nine
files contains those unsupported changes. Roles and handoffs should be reviewed
explicitly when importing different arrangements.

## Licences

The SheetSound licence covers game use and adapting the accompanying MIDI,
with restrictions on standalone redistribution and Content ID. Christmas Eve
Lights is an original composition, not a public domain classic. These are
licensed arrangements even when the underlying tune is public domain. See
[music credits](CREDITS.md) and [software/instrument notices](../audio/THIRD_PARTY.md).
The source licence snapshot and raw MIDI remain with the game project; the
browser gets derived game performance data and the local instrument bank.

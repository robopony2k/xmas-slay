# Active MIDI music library

The nine active arrangements come from [SheetSound's Christmas collection](https://sheetsound.com/music/christmas),
using the MIDI files supplied by the user. The [SheetSound licence](https://sheetsound.com/licence)
(last updated 14 November 2026) covers use in games/apps, including adaptation
of the MIDI arrangements. A dated licence snapshot is retained with the game
sources. The game does not offer the raw MIDI files as standalone downloads.
Do not redistribute them as a MIDI pack or register these arrangements with
Content ID. The arrangements are SheetSound's licensed works, not CC0.
Christmas Eve Lights is also an original SheetSound composition. Carol of the
Bells is instrumental; no copyrighted English lyrics are included.

See the [MIDI audit](MIDI_AUDIT.md) for each song's source page, note counts,
melody handoffs, automatic parts, and source SHA-256. The lead is played by
contacts; piano/string chords, bass, drums, timpani, and other parts accompany
it automatically. Exact named melody doubles are grouped with the lead.
Notes retain their source instruments, octaves, velocities, and lengths.
No percussion is invented for source scores without a drum kit.

The instruments are rendered locally with **SpessaSynth core 4.4.16 (Apache 2.0)**
and **GeneralUser GS 2.0.3 by S. Christian Collins** under the bank's licence v2.0.
The MIDI importer uses **@tonejs/midi (MIT)**. Full software and instrument-bank
notices are bundled in [audio/THIRD_PARTY.md](../audio/THIRD_PARTY.md), including
the bank's sample provenance terms. Source MIDI files remain unchanged.

## Archived earlier piano editions and reference recording

These are historical fixtures, not active song-picker entries. Their licences
remain preserved below.

# Christmas carol library

The game bundles 15 easy piano arrangements published by Open Score Library
(musicnotesdir.com), whose collection states that the tunes and words are public
domain and the arrangements are released under CC0 1.0:

https://musicnotesdir.com/christmas-carols-easy-piano/
https://creativecommons.org/publicdomain/zero/1.0/

Every bundled MusicXML file is unchanged from its source and contains an embedded
CC0 declaration. Each score credits its composer or traditional origin; the
selected song's composer, arranger, source page, and coverage also appear in the
game's credits dialog. Download URLs are recorded in `catalog.json`; generated
metadata in `src/game/levels/carols.json` records each source's SHA-256, complete
rights statement, meter, pickup length, tempo, duration, and coverage counts.

| Carol and source page | Bundled score | Attacks | Playable groups | Cruise route |
| --- | --- | ---: | ---: | ---: |
| [Jingle Bells](https://musicnotesdir.com/piece/jingle-bells-easy-piano/) | [MusicXML](jingle-bells.musicxml) | 161 | 97 | 1:08 |
| [Angels We Have Heard on High](https://musicnotesdir.com/piece/angels-we-have-heard-on-high-easy-piano/) | [MusicXML](angels-we-have-heard-on-high.musicxml) | 155 | 77 | 0:42 |
| [Away in a Manger](https://musicnotesdir.com/piece/away-in-a-manger-easy-piano/) | [MusicXML](away-in-a-manger.musicxml) | 76 | 44 | 0:32 |
| [Deck the Halls](https://musicnotesdir.com/piece/deck-the-halls-easy-piano/) | [MusicXML](deck-the-halls.musicxml) | 122 | 68 | 0:37 |
| [God Rest Ye Merry, Gentlemen](https://musicnotesdir.com/piece/god-rest-ye-merry-gentlemen-easy-piano/) | [MusicXML](god-rest-ye-merry-gentlemen.musicxml) | 137 | 68 | 0:32 |
| [Hark! The Herald Angels Sing](https://musicnotesdir.com/piece/hark-the-herald-angels-sing-easy-piano/) | [MusicXML](hark-the-herald-angels-sing.musicxml) | 146 | 76 | 0:52 |
| [It Came Upon the Midnight Clear](https://musicnotesdir.com/piece/it-came-upon-a-midnight-clear-easy-piano/) | [MusicXML](it-came-upon-a-midnight-clear.musicxml) | 98 | 66 | 0:52 |
| [Joy to the World](https://musicnotesdir.com/piece/joy-to-the-world-easy-piano/) | [MusicXML](joy-to-the-world.musicxml) | 107 | 58 | 0:32 |
| [O Come, All Ye Faithful](https://musicnotesdir.com/piece/o-come-all-ye-faithful-easy-piano/) | [MusicXML](o-come-all-ye-faithful.musicxml) | 128 | 62 | 0:44 |
| [O Come, O Come, Emmanuel](https://musicnotesdir.com/piece/o-come-o-come-emmanuel-easy-piano/) | [MusicXML](o-come-o-come-emmanuel.musicxml) | 119 | 59 | 0:39 |
| [O Little Town of Bethlehem](https://musicnotesdir.com/piece/o-little-town-of-bethlehem-easy-piano/) | [MusicXML](o-little-town-of-bethlehem.musicxml) | 105 | 57 | 0:42 |
| [Silent Night](https://musicnotesdir.com/piece/silent-night-easy-piano/) | [MusicXML](silent-night.musicxml) | 70 | 46 | 0:40 |
| [The First Noel](https://musicnotesdir.com/piece/the-first-noel-easy-piano/) | [MusicXML](the-first-noel.musicxml) | 121 | 73 | 0:47 |
| [We Wish You a Merry Christmas](https://musicnotesdir.com/piece/we-wish-you-a-merry-christmas-easy-piano/) | [MusicXML](we-wish-you-a-merry-christmas.musicxml) | 48 | 30 | 0:14 |
| [What Child Is This?](https://musicnotesdir.com/piece/what-child-is-this-easy-piano/) | [MusicXML](what-child-is-this.musicxml) | 103 | 71 | 0:40 |

Route durations include a four-second rhythm count-in. These are the publisher's
short piano editions, with their own written tempos and lengths. Simultaneous
attacks share a gameplay target; contact with any member plays the whole group.
Tied notes sustain as a single attack, including ties across bar boundaries.
Written rests remain gaps. All sounding pitches, octaves, onsets, and lengths are
checked against the original source files. Phrase-ending gold targets are game
annotations, collect automatically, and earn double points.

Web Audio synthesizes bells and a quiet unpitched pulse. There are no external
instrument samples or automatically playing melody tracks. The backing pulse
follows the selected score's tempo, meter, and pickup phase. Good and roof
contacts detune the corresponding group; misses leave silence in the melody.

## Earlier reference recording (retained unchanged)

“Jingle Bells” — Kevin MacLeod (incompetech.com), 2007 stage-production arrangement.

Licensed under Creative Commons Attribution 3.0 Unported:
https://creativecommons.org/licenses/by/3.0/

Recording and license record:
https://commons.wikimedia.org/wiki/File:Jingle_Bells_(ISRC_USUAN1100187).mp3

Downloaded from the original source:
https://incompetech.com/music/royalty-free/mp3-royaltyfree/Jingle%20Bells%203.mp3

The bundled MP3 is unchanged and retained as the reference for the authored
melody chart. It is not played during gameplay. No endorsement is implied.

The active chart now comes from the CC0 score above. This recording supplied
the earlier partial melody chart and is not the source of the active arrangement.

Duration: 102.060408 seconds. Nominal tempo: 120 BPM.
SHA-1: aa4df64d6726ff75193d56ddd830954762bd529e
SHA-256: cb029b223a6e42c60714263616a1400f1a81141e298c29c7b20895030cba843b

The earlier main-melody chart used note-specific spectral attack timestamps from
this exact recording, with a 4-second introduction and three repeated
verse/refrain sections. Its explicit note kinds marked 279 fly-through notes and
21 phrase-ending Space accents. The replacement chart is also static; no runtime beat detection,
streaming music service, or external player is required.

That original chart omitted the bass, simultaneous harmonies, written note lengths,
and opening pitched material. See [the chart audit](CHART_AUDIT.md). It has been replaced by the complete CC0 score import described above.

# Source MIDI files

These are source assets for the Xmas Slay game, not a standalone MIDI library.
The active nine files were supplied by the user from the
[SheetSound Christmas collection](https://sheetsound.com/music/christmas).
`catalog.json` records the selected editions and explicit melody handoffs.
The source MIDI files are outside `public/` and are not offered as downloads in
the game. Derived performance data is embedded as part of the rhythm game.

SheetSound's licence, dated 14 November 2026, permits game/software use and
changes to arrangements and instruments. It covers the accompanying MIDI files.
It prohibits distributing the files as a standalone collection, claiming their
authorship, and registering these arrangements/recordings with Content ID.
The downloaded licence snapshot is `sheetsound-licence.html`; current terms:
https://sheetsound.com/licence

The arrangements are licensed works. Christmas Eve Lights is also an original
SheetSound composition, not a public domain Christmas classic. Carol of the
Bells uses the instrumental melody; no English lyrics are included.

The earlier `jingle-bells.mid` and `deck-the-halls.mid` research files are not
active entries. The supplied `jingle-bells-festive.mid` is the active Jingle Bells
source. The complete source hashes and roles are in the generated MIDI audit.

Regenerate the active library with `node scripts/import_midi.mjs`, or verify it
with `node scripts/import_midi.mjs --check`. No MIDI parser or source download is
needed by the browser. Keep the source licence with this game project.

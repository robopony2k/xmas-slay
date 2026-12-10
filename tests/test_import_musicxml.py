"""Importer regressions: notation position must never select a percussion sound."""
import sys
import unittest
from pathlib import Path
import xml.etree.ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from import_musicxml import compile_score, note_instrument


SCORE = '''<score-partwise><part-list><score-part id="P">
  <score-instrument id="G"><instrument-sound>pitched-percussion.glockenspiel</instrument-sound></score-instrument>
  <score-instrument id="D"><instrument-sound>drum.bass-drum</instrument-sound></score-instrument>
  <midi-instrument id="G"><midi-channel>1</midi-channel><midi-program>10</midi-program></midi-instrument>
  <midi-instrument id="D"><midi-channel>10</midi-channel><midi-unpitched>37</midi-unpitched></midi-instrument>
</score-part></part-list><part id="P"><measure number="1">
  <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
  <direction><sound tempo="120"/></direction>
  <note><pitch><step>C</step><octave>5</octave></pitch><duration>2</duration><instrument id="G"/></note>
  <note><chord/><pitch><step>E</step><octave>5</octave></pitch><duration>2</duration><instrument id="G"/></note>
  <note><unpitched><display-step>F</display-step><display-octave>5</display-octave></unpitched><duration>2</duration><instrument id="D"/></note>
</measure></part></score-partwise>'''
ENTRY = {'id': 'fixture', 'title': 'Fixture', 'sourceUrl': 'fixture', 'sourcePage': 'fixture'}


def compile_fixture(xml):
    return compile_score(xml.encode(), ENTRY)


class PercussionImportTests(unittest.TestCase):
    def test_unpitched_position_is_not_sound_identity(self):
        notes, meta = compile_fixture(SCORE)
        self.assertEqual([v['pitch'] for v in notes[0]['voices']], ['C5', 'E5'])
        self.assertTrue(all(v['program'] == 9 for v in notes[0]['voices']))
        self.assertEqual(meta['sourceNotes'], 2)
        self.assertEqual(meta['percussion'], [{'time': 5.0, 'duration': 1.0, 'velocity': 64,
                                             'track': 'P', 'midi': 36, 'sound': 'kick'}])
        # The same drum may be written anywhere on the percussion staff.
        moved = SCORE.replace('<display-step>F', '<display-step>B').replace('<display-octave>5', '<display-octave>2')
        moved_notes, moved_meta = compile_fixture(moved)
        self.assertEqual(moved_notes, notes)
        self.assertEqual(moved_meta['percussion'], meta['percussion'])

    def test_missing_and_unsupported_drum_mappings_fail_loudly(self):
        with self.assertRaisesRegex(ValueError, 'explicit instrument'):
            compile_fixture(SCORE.replace('<midi-unpitched>37</midi-unpitched>', ''))
        with self.assertRaisesRegex(ValueError, 'GM key 38'):
            compile_fixture(SCORE.replace('<midi-unpitched>37', '<midi-unpitched>39'))

    def test_pitched_mallet_sound_ids_without_midi_programs(self):
        for name, program in [('glockenspiel', 9), ('vibraphone', 11), ('marimba', 12), ('xylophone', 13)]:
            xml = SCORE.replace('glockenspiel', name).replace('<midi-program>10</midi-program>', '')
            root = ET.fromstring(xml)
            voice = root.find('part/measure/note')
            self.assertEqual(note_instrument(root, 'P', voice), {'program': program})

if __name__ == '__main__':
    unittest.main()

"""Compile the bundled, licensed MusicXML score into simultaneous gameplay targets.

Run with --check to verify the checked-in chart without writing anything.
This deliberately fails on unsupported notation rather than silently dropping music.
"""
import argparse
import hashlib
import json
from fractions import Fraction
from pathlib import Path
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / 'sources/archive/music/catalog.json'
INTRO = 4
DRUM_KEYS = {36: 'kick', 39: 'clap', 49: 'crash', 54: 'tambourine'}
MALLETS = {'glockenspiel': 9, 'vibraphone': 11, 'marimba': 12, 'xylophone': 13}


def note_instrument(root, part_id, note):
    """Resolve sound identity, never infer it from unpitched staff position.

    MusicXML midi-unpitched and midi-program are 1-based; MIDI file values are 0-based.
    A pitched mallet remains a playable pitch, even in a percussion-named part.
    """
    part = root.find(f"part-list/score-part[@id='{part_id}']")
    if part is None:
        raise ValueError('Missing score-part instrument definition')
    identifiers = [item.get('id') for item in part.findall('score-instrument')]
    ref = note.find('instrument')
    instrument_id = ref.get('id') if ref is not None else identifiers[0] if len(identifiers) == 1 else None
    midi = part.find(f"midi-instrument[@id='{instrument_id}']") if instrument_id else None
    definition = part.find(f"score-instrument[@id='{instrument_id}']") if instrument_id else None
    if note.find('unpitched') is not None:
        if note.find('pitch') is not None:
            raise ValueError('A note cannot be both pitched and unpitched')
        if midi is None or midi.find('midi-unpitched') is None:
            raise ValueError('Unpitched note needs an explicit instrument and midi-unpitched mapping')
        key = int(midi.findtext('midi-unpitched')) - 1
        if key not in DRUM_KEYS:
            raise ValueError(f'Unsupported unpitched instrument: GM key {key}')
        return {'midi': key, 'sound': DRUM_KEYS[key]}
    sound = definition.findtext('instrument-sound', '') if definition is not None else ''
    if sound.startswith('pitched-percussion.'):
        program = (int(midi.findtext('midi-program')) - 1 if midi is not None and midi.find('midi-program') is not None
                   else MALLETS.get(sound.split('.')[-1]))
        if program is None:
            raise ValueError(f'Unsupported pitched percussion sound: {sound}')
        return {'program': program}
    return {}


def compile_score(data, entry):
    root = ET.fromstring(data)
    if root.tag != 'score-partwise':
        raise ValueError('Expected uncompressed score-partwise MusicXML')
    for tag in ['repeat', 'ending', 'transpose', 'grace']:
        if root.findall('.//' + tag):
            raise ValueError(f'Unsupported {tag}; expand it explicitly before importing')
    tempos = {Fraction(sound.attrib['tempo']) for sound in root.findall('.//sound') if 'tempo' in sound.attrib}
    if len(tempos) != 1:
        raise ValueError('This importer requires one explicit, constant tempo')
    bpm = tempos.pop()
    groups = {}
    source_notes = 0
    written_notes = 0
    percussion = []
    measure_ends = set()
    part_lengths = []
    measure_count = 0
    pickup_beats = Fraction(0)
    beats_per_bar = None
    meter = None
    for part in root.findall('part'):
        start = Fraction(0)
        divisions = None
        bar_length = None
        measures = part.findall('measure')
        ties = {}
        pickup = Fraction(0)
        for index, measure in enumerate(measures):
            measure_count = max(measure_count, index + 1)
            attributes = measure.find('attributes')
            if attributes is not None:
                if attributes.find('divisions') is not None:
                    divisions = int(attributes.findtext('divisions'))
                time = attributes.find('time')
                if time is not None:
                    current_meter = (int(time.findtext('beats')), int(time.findtext('beat-type')))
                    if meter is not None and meter != current_meter:
                        raise ValueError('Changing meter requires an explicit accompaniment map')
                    meter = current_meter
                    bar_length = Fraction(int(time.findtext('beats')) * 4, int(time.findtext('beat-type')))
                    if beats_per_bar is not None and beats_per_bar != bar_length:
                        raise ValueError('Changing meter requires an explicit accompaniment map')
                    beats_per_bar = bar_length
            if not divisions or bar_length is None:
                raise ValueError('Missing divisions or meter')
            cursor = Fraction(0)
            last_attack = None
            furthest = Fraction(0)
            for element in measure:
                if element.tag in ['backup', 'forward']:
                    offset = Fraction(int(element.findtext('duration')), divisions)
                    cursor += offset * (-1 if element.tag == 'backup' else 1)
                    if cursor < 0:
                        raise ValueError('Voice backup crosses a measure boundary')
                elif element.tag == 'note':
                    length = Fraction(int(element.findtext('duration', '0')), divisions)
                    if length <= 0:
                        raise ValueError('Missing or non-positive note length')
                    chord = element.find('chord') is not None
                    if chord and last_attack is None:
                        raise ValueError('Chord member without a preceding attack')
                    attack = last_attack if chord else cursor
                    if not chord:
                        last_attack = cursor
                        cursor += length
                    furthest = max(furthest, attack + length)
                    if element.find('rest') is None:
                        instrument = note_instrument(root, part.get('id'), element)
                        if 'midi' in instrument:
                            if element.findall('tie'):
                                raise ValueError('Tied unpitched notes need explicit expansion')
                            percussion.append({'time': round(INTRO + float((start + attack) * 60 / bpm), 12),
                                               'duration': round(float(length * 60 / bpm), 12),
                                               'velocity': 64, 'track': part.get('id'), **instrument})
                            continue
                        pitch = element.find('pitch')
                        if pitch is None:
                            raise ValueError('Unpitched voice is not supported in this arrangement')
                        alteration = int(pitch.findtext('alter', '0'))
                        if alteration not in [-1, 0, 1]:
                            raise ValueError('Unsupported pitch alteration')
                        name = pitch.findtext('step') + {-1: 'b', 0: '', 1: '#'}[alteration] + pitch.findtext('octave')
                        written_notes += 1
                        key = (element.findtext('voice', '1'), element.findtext('staff', '1'), name, instrument.get('program'))
                        tie_types = {tie.get('type') for tie in element.findall('tie')}
                        if 'stop' in tie_types:
                            if key not in ties or ties[key]['end'] != start + attack:
                                raise ValueError('Broken or non-contiguous tie')
                            ties[key]['member']['beats'] += length
                            ties[key]['end'] += length
                            if 'start' not in tie_types:
                                del ties[key]
                        else:
                            if key in ties:
                                raise ValueError('Missing stop on tied note')
                            source_notes += 1
                            group = groups.setdefault(start + attack, {'measure': index + 1, 'members': []})
                            member = {'pitch': name, 'beats': length, 'staff': int(element.findtext('staff', '1')), **instrument}
                            group['members'].append(member)
                            if 'start' in tie_types:
                                ties[key] = {'member': member, 'end': start + attack + length}
            if index == 0 and measure.get('implicit') == 'yes' and 0 < furthest < bar_length:
                pickup = furthest
                pickup_beats = pickup
            elif furthest != bar_length and not (index == len(measures) - 1 and pickup and furthest + pickup == bar_length):
                raise ValueError(f'Measure {index + 1} is incomplete or overfull ({furthest} vs {bar_length})')
            start += furthest
            if int(measure.get('number', str(index + 1))) > 0 and int(measure.get('number', str(index + 1))) % 4 == 0:
                measure_ends.add(start)
        if ties:
            raise ValueError('Unclosed ties at end of score')
        part_lengths.append(start)
    if not groups or len(set(part_lengths)) != 1:
        raise ValueError('Missing music or inconsistent part lengths')
    attacks = sorted(groups)
    accents = {max(at for at in attacks if at < end) for end in measure_ends} | {attacks[-1]}
    notes = []
    for i, at in enumerate(attacks):
        members = sorted(groups[at]['members'], key=lambda member: member['staff'])
        # Primary melody first; coalesced unisons retain the longest written length.
        voices = {}
        for member in members:
            key = member['pitch'], member.get('program')
            voices[key] = max(voices.get(key, Fraction(0)), member['beats'])
        prefix = 'jb' if entry['id'] == 'jingle-bells' else entry['id']
        notes.append({'id': f'{prefix}-{i + 1:03}', 'time': round(INTRO + float(at * 60 / bpm), 12),
                      'pitch': members[0]['pitch'], 'kind': 'accent' if at in accents else 'fly',
                      'voices': [{'pitch': pitch, 'duration': round(float(length * 60 / bpm), 12),
                                  **({'program': program} if program is not None else {})}
                                 for (pitch, program), length in voices.items()]})
    metadata = {'title': entry['title'], 'arranger': 'Open Score Library',
                'composer': root.findtext("identification/creator[@type='composer']", 'Traditional'),
                'sourceUrl': entry['sourceUrl'], 'sourcePage': entry['sourcePage'], 'license': 'CC0-1.0',
                'rights': root.findtext('identification/rights'),
                'sha256': hashlib.sha256(data).hexdigest(), 'bpm': float(bpm), 'intro': INTRO,
                'duration': round(INTRO + float(part_lengths[0] * 60 / bpm), 12), 'measures': measure_count,
                'beatsPerBar': float(beats_per_bar), 'pickupBeats': float(pickup_beats),
                'meterBeats': meter[0], 'beatType': meter[1],
                'writtenNotes': written_notes,
                'sourceNotes': source_notes, 'importedVoices': sum(len(note['voices']) for note in notes),
                'groups': len(notes), 'chordGroups': sum(len(note['voices']) > 1 for note in notes),
                'accents': len(accents)}
    if percussion:
        metadata['percussion'] = sorted(percussion, key=lambda event: event['time'])
        metadata['percussionNotes'] = len(percussion)
    return notes, metadata


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    catalog = json.loads(CATALOG.read_text(encoding='utf-8'))
    outputs = []
    imported = []
    for entry in catalog:
        data = (ROOT / f"sources/archive/music/{entry['id']}.musicxml").read_bytes()
        notes, metadata = compile_score(data, entry)
        if 'CC0' not in (metadata['rights'] or ''):
            raise ValueError(f"Missing embedded CC0 declaration: {entry['id']}")
        percussion = metadata.pop('percussion', [])
        imported.append({'id': entry['id'], 'notes': notes, 'score': metadata,
                         **({'backing': {'label': 'Source MusicXML percussion', 'events': percussion}} if percussion else {})})
        if entry['id'] == 'jingle-bells':
            outputs += [(ROOT / 'src/game/levels/jingle-bells.json', notes),
                        (ROOT / 'src/game/levels/jingle-bells-score.json', metadata)]
        print(f"{entry['id']}: {metadata['sourceNotes']} attacks, {metadata['writtenNotes']} written segments, {metadata['groups']} targets, {metadata['duration']:.2f}s")
    outputs.append((ROOT / 'src/game/levels/carols.json', imported))
    for path, value in outputs:
        text = json.dumps(value, indent=2, ensure_ascii=False) + '\n'
        if args.check:
            if path.read_text(encoding='utf-8') != text:
                raise SystemExit(f'Generated file differs: {path.relative_to(ROOT)}')
        else:
            path.write_text(text, encoding='utf-8')

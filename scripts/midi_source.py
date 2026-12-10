"""Strict Standard MIDI File reader used by the ensemble score importer (stdlib only)."""
import struct
from collections import Counter


def read_midi(data):
    if data[:4] != b'MThd':
        raise ValueError('Not a MIDI file')
    size = int.from_bytes(data[4:8], 'big')
    format_, count, ppq = struct.unpack('>HHH', data[8:14])
    if format_ not in (0, 1) or ppq & 0x8000:
        raise ValueError('Only simultaneous PPQ MIDI tracks are supported')
    pos, notes, tracks, tempos, meters, end = 8 + size, [], [], [], [], 0
    for index in range(count):
        if data[pos:pos + 4] != b'MTrk':
            raise ValueError('Missing MIDI track')
        length = int.from_bytes(data[pos + 4:pos + 8], 'big')
        raw = data[pos + 8:pos + 8 + length]
        pos += 8 + length
        cursor, tick, running = 0, 0, None
        name, active, programs, channels = '', {}, {}, set()

        def vlq():
            nonlocal cursor
            value = 0
            for _ in range(4):
                byte = raw[cursor]
                cursor += 1
                value = value * 128 + (byte & 127)
                if byte < 128:
                    return value
            raise ValueError('Invalid MIDI variable length quantity')

        while cursor < len(raw):
            tick += vlq()
            status = raw[cursor]
            if status >= 128:
                cursor += 1
                if status < 240:
                    running = status
            elif running is not None:
                status = running
            else:
                raise ValueError('Missing running status')
            if status == 255:
                kind = raw[cursor]
                cursor += 1
                size = vlq()
                payload = raw[cursor:cursor + size]
                cursor += size
                if kind == 3:
                    name = payload.decode('utf-8', errors='replace')
                elif kind == 81:
                    tempos.append((tick, int.from_bytes(payload, 'big')))
                elif kind == 88:
                    meters.append((tick, payload[0], 2 ** payload[1]))
                elif kind == 47:
                    break
                continue
            if status in (240, 247):
                size = vlq()
                cursor += size
                running = None
                continue
            kind, channel = status >> 4, status & 15
            channels.add(channel)
            a = raw[cursor]
            cursor += 1
            b = None
            if kind not in (12, 13):
                b = raw[cursor]
                cursor += 1
            if kind == 12:
                programs[channel] = a
            elif kind == 9 and b:
                key = channel, a
                if key in active:
                    raise ValueError('Overlapping identical MIDI voices')
                active[key] = {'tick': tick, 'midi': a, 'velocity': b, 'channel': channel,
                               'program': programs.get(channel, 0), 'track': index}
            elif kind == 8 or (kind == 9 and not b):
                note = active.pop((channel, a), None)
                if note is None or tick <= note['tick']:
                    raise ValueError('Unmatched or non-positive MIDI note')
                notes.append({**note, 'ticks': tick - note['tick']})
            elif kind == 11 and a == 64 and b:
                raise ValueError('Sustain pedal must be expanded before import')
            elif kind == 14 and (a != 0 or b != 64):
                raise ValueError('Pitch bends require explicit rendering support')
        if active:
            raise ValueError('Unclosed MIDI notes')
        end = max(end, tick)
        tracks.append({'name': name, 'programs': programs, 'channels': sorted(channels)})
    if pos != len(data):
        raise ValueError('Unexpected trailing MIDI data')
    tempos = sorted(set(tempos))
    meters = sorted(set(meters))
    if not tempos or not meters:
        raise ValueError('Missing explicit MIDI tempo or meter')
    return {'ppq': ppq, 'notes': sorted(notes, key=lambda n: (n['tick'], n['track'], n['midi'])),
            'tracks': tracks, 'tempos': tempos, 'meters': meters, 'end': end}


if __name__ == '__main__':
    import sys
    from pathlib import Path
    for path in map(Path, sys.argv[1:]):
        score = read_midi(path.read_bytes())
        print(path.name, {key: score[key] for key in ['ppq', 'tempos', 'meters', 'end']})
        for index, track in enumerate(score['tracks']):
            notes = [n for n in score['notes'] if n['track'] == index]
            print(index, track, len(notes), dict(Counter(n['midi'] for n in notes if n['channel'] == 9)))

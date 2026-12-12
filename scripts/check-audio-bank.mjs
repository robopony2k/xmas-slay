import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const metadata = JSON.parse(await readFile(new URL('../src/config/audio-bank.json', import.meta.url), 'utf8'));
const bytes = await readFile(new URL(`../public/${metadata.file}`, import.meta.url));
assert.equal(bytes.length, metadata.bytes, 'Update audio-bank.json for a changed instrument bank');
assert.equal(createHash('sha256').update(bytes).digest('hex'), metadata.sha256, 'Instrument bank digest must match audio-bank.json');
console.log('Instrument bank size and SHA-256 verified.');

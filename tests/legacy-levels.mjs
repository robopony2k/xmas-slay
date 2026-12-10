// Archived CC0 piano fixtures remain useful for focused rule/notation regressions.
// They are not imported by the game or offered in its song picker.
import { readFile } from 'node:fs/promises';
import { pianoBacking } from '../.artifacts/unit/src/game/rhythm.mjs';
export const pianoCarols = JSON.parse(await readFile('src/game/levels/carols.json','utf8')).map(({id,notes,score},i) =>
  ({id,notes,score,title:score.title,artist:score.arranger,duration:score.duration,bpm:score.bpm,seed:1337+i*97,
    backing:pianoBacking(score.intro)}));
export const legacyJingleBells = pianoCarols[0];

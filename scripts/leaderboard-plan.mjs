// Produce concrete board definitions for review/import in LootLocker. No API calls.
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
const bundle = async path => {
  const result = await build({entryPoints:[resolve(path)],absWorkingDir:process.cwd(),
    tsconfigRaw:{compilerOptions:{target:'ES2022'}},bundle:true,platform:'node',format:'esm',write:false});
  return import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
};
const {challengeFor,challengeFromKey,defaultSelection,defaultChallenge} = await bundle('src/game/arrangement.ts');
const {boardKey,periods,periodLabels} = await bundle('src/game/leaderboards.ts');
const {difficultyIds,isDifficulty} = await bundle('src/game/difficulty.ts');
const config = JSON.parse(await readFile('src/config/leaderboards.json','utf8'));
const songs = JSON.parse(await readFile('src/game/levels/midi-carols.json','utf8')).map(entry =>
  ({...entry,title:entry.score.title,bpm:entry.score.bpm,duration:entry.score.duration,artist:entry.score.arranger,seed:1}));
const args = process.argv.slice(2);
const value = name => args.includes(name) ? args[args.indexOf(name)+1] : undefined;
const known = new Set(['--song','--tracks','--challenge','--output','--no-lead','--difficulty']);
for (let i=0;i<args.length;i++) {
  if(!known.has(args[i]))throw Error(`Unknown option: ${args[i]}`);
  if(args[i]!=='--no-lead') {if(!args[i+1]||args[i+1].startsWith('--'))throw Error(`Missing value for ${args[i]}`);i++;}
}
const difficulty = value('--difficulty');
if(difficulty && !isDifficulty(difficulty))throw Error('Unknown difficulty');
if(difficulty && value('--challenge'))throw Error('Use --challenge or --difficulty, not both');
let challenges;
if(value('--challenge')) {
  const item = challengeFromKey(songs,value('--challenge'));if(!item)throw Error('Unknown or outdated challenge key');challenges=[item];
} else {
  const selected = value('--song') ? songs.filter(song => song.id===value('--song')) : songs;
  if(!selected.length)throw Error('Unknown song');
  if((value('--tracks')||args.includes('--no-lead'))&&!value('--song'))throw Error('Choose --song for custom playable parts');
  const tracks = value('--tracks')?.split(',').map(Number)??[];
  const selection = value('--tracks')||args.includes('--no-lead') ? {lead:!args.includes('--no-lead'),tracks} : null;
  challenges=selected.flatMap(song => (difficulty ? [difficulty] : difficultyIds).map(id => challengeFor(song,selection ?? defaultSelection(song),id)));
}
const cron = {today:'0 0 * * *',week:'0 0 * * 1',month:'0 0 1 * *',year:'0 0 1 1 *','all-time':null};
if (challenges.some(challenge => !defaultChallenge(songs,challenge.key))) throw Error('Only released default setups can have submission boards.');
const plan = challenges.flatMap(challenge => periods.map(period => ({
  songId:challenge.songId,difficulty:challenge.difficulty,setup:challenge.label,selection:challenge.selection,period,
  request:{name:`${songs.find(song => song.id===challenge.songId).title} · ${challenge.label} · ${periodLabels[period]}`,
    key:boardKey(config,challenge.key,period),type:'player',direction_method:'descending',
    enable_game_api_writes:true,overwrite_score_on_submit:false,has_metadata:false},
  reset:cron[period] ? {timezone:'UTC',cron:cron[period],action:'reset'} : null,
})));
const output=value('--output')??'.artifacts/leaderboard-plan.json';
await mkdir(dirname(output),{recursive:true});await writeFile(output,JSON.stringify(plan,null,2)+'\n');
console.log(`${plan.length} separate board definitions written to ${output}. No online boards were created.`);

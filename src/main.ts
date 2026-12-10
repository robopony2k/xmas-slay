import { GameScene } from "./game/scene";
import { GameSession } from "./game/session";
import { MusicTransport } from "./game/transport";
import { carols } from "./game/levels";
import type { Delivery } from "./game/types";
import { tallyScore } from "./game/scoring";
import { flightKey } from "./game/input";
import { FlightController } from "./game/flight";
import { MelodyMap } from "./game/melody";
import { pointerTempo } from "./game/steering";
import { ScorePanel, scoresMarkup } from "./score-panel";
import { arrangeSong, InstrumentPreferences, type InstrumentSelection } from "./game/arrangement";
import { browserStorage, PersonalScores } from "./game/personal-scores";
import { InstrumentPanel, instrumentsMarkup } from "./instrument-panel";
import { AudioPanel, audioMarkup } from "./audio-panel";
import { AudioPreferences } from "./game/audio-mix";
import { compileWorld, chapterAt, WorldMelodyMap } from "./game/campaign";
import { worldMarkup, worldFlightMarkup, WorldView } from "./world-view";
import { stageCarol, stageWorld, journeyAt } from "./game/journey";
import { SongTitle, songTitleStart } from "./game/song-title";

const world = stageWorld(compileWorld());
const worldScores = new PersonalScores([world.key], browserStorage(), undefined, "xmas-slay:world-scores");
let isWorld = false;
let worldSceneIndex = -1;

const preferences = new InstrumentPreferences(browserStorage());
const initialSong = carols.find(carol => carol.id === "jingle-bells")!;
let level = stageCarol(arrangeSong(initialSong, preferences.load(initialSong)));
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]!));
}
const canvas = document.querySelector<HTMLCanvasElement>("#scene")!;
canvas.tabIndex = 0;
canvas.setAttribute("aria-label", "Move the mouse or drag to steer the lead reindeer. Forward speeds up, backward slows down. W/S or Up/Down snap to a melody lane on release. All notes collect automatically; gold notes earn double points. Escape pauses.");
const ctx = canvas.getContext("2d");
if (!ctx) throw new Error("Your browser couldn't start the winter scene.");

document.body.insertAdjacentHTML("beforeend", `
<main id="game-ui">
  <header class="topbar">
    <a class="wordmark" href="./" aria-label="Xmas Slay home"><span class="brand-star">✧</span> XMAS <b>SLAY</b></a>
    <span class="chapter">A CHRISTMAS RHYTHM FLIGHT <span>—</span> VOL. 01</span>
    ${worldFlightMarkup(world)}
    <div class="topbar-actions"><button id="scores-button" class="quiet-button">Scores</button><button id="pause" class="quiet-button" disabled aria-label="Pause flight">Ⅱ <span>Pause</span></button></div>
  </header>
  <section id="hud" class="hud" aria-label="Flight score" hidden>
    <div class="score-block"><span class="eyebrow">DELIVERY SCORE</span><strong id="score">0</strong><span id="deliveries">0 / ${level.notes.length} delivered</span><span id="speed-bonus">Projected speed bonus —</span></div>
    <div class="spirit-block"><div class="spirit-label"><span>✧ XMAS SPIRIT</span><b id="multiplier">1×</b></div>
      <div id="spirit-meter" class="spirit-meter" role="meter" aria-label="Progress to next Xmas Spirit tier" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="spirit-fill"></i></div>
      <span id="combo-copy">Find the melody. Keep the magic.</span>
    </div>
    <div class="speed-block"><span class="eyebrow">FLIGHT TEMPO</span><strong id="speed">1.00<span>×</span></strong><span>← slower · faster →</span></div>
  </section>
  <div id="feedback" class="feedback" role="status" aria-live="polite"></div>
  <section id="overlay" class="overlay">
    <div class="intro-card" id="intro">
      <div class="intro-heading">
      <span class="edition">THE FIRST FLIGHT <i></i> CHRISTMAS EVE</span><div class="ornament" aria-hidden="true">✧</div>
      <h1>Make spirits<br><em>bright.</em></h1>
      <p class="intro-copy">Your reindeer plays your part.<br>Perfect rings true. Miss a note, leave a gap.</p>
      <button id="world-open" class="quiet-button world-open">✧ World Journey <span>12 chapters · One continuous flight →</span></button>
      <div class="level-card"><span class="level-icon" aria-hidden="true">♫</span><div class="song-choice"><label class="eyebrow" for="song-select">CHOOSE YOUR CAROL</label><select id="song-select" aria-label="Choose a Christmas song">${carols.map(carol => `<option value="${carol.id}">${escapeHtml(carol.title)}</option>`).join("")}</select><span id="song-summary"></span></div><span id="song-number" class="level-number">01</span></div>
      </div>
      <div class="intro-details">
      <button id="instruments-button" class="quiet-button instruments-button">Review song & instruments</button><p id="parts-summary" class="small-note"></p>
      <div class="instructions"><div><kbd>MOVE / DRAG</kbd><span>Lead the reindeer</span></div><div><kbd>W</kbd><kbd>S</kbd><span>Release to hold a lane</span></div><div><kbd>GOLD 2×</kbd><span>Fly through for double points</span></div></div>
      <p class="small-note">Play the melody while the band accompanies you. Hit any note in a joined group to play it all.<br>Streaks build Spirit up to 8×; mistakes halve it.<br>Fly faster for up to 4× your final score. A/D or Left/Right also change tempo.</p>
      </div>
      <div class="intro-actions">
      <p id="personal-summary" class="personal-summary"></p>
      <button id="start" class="primary-button" disabled><span id="start-label">Loading the carol…</span><span aria-hidden="true">↗</span></button>
      <p id="load-message" class="load-message" role="status">Warming up the sleigh.</p>
      </div>
    </div>
    <div id="pause-card" class="modal-card" hidden>
      <span class="eyebrow">A MOMENT OF QUIET</span><h2>Christmas can wait.</h2><p id="pause-reason">Your flight is paused. Take your time.</p>
      <button id="resume" class="primary-button">Continue the flight <span>→</span></button><button id="restart-paused" class="text-button">Start this carol again</button><button id="choose-song-paused" class="text-button">Choose another carol</button>
    </div>
    <div id="results" class="modal-card results-card" hidden>
      <div class="results-heading">
      <span id="result-eyebrow" class="eyebrow">THE CAROL IS COMPLETE</span><div class="ornament">✧</div><h2>Joy, delivered.</h2><p id="result-song">Jingle Bells</p>
      <p id="score-calculation" class="score-calculation"></p>
      <strong id="final-score" class="final-score">0</strong><span class="eyebrow">CHRISTMAS MAGIC</span>
      </div>
      <div id="result-stats" class="result-stats"></div>
      <section id="world-summary" class="world-summary" hidden aria-label="World route results"></section>
      <div class="results-actions"><p id="result-personal" class="personal-summary"></p><button id="share-score" class="quiet-button">Share score / Online top 10</button><button id="replay" class="primary-button">Fly this carol again <span>↗</span></button><button id="choose-song-results" class="text-button">Choose another carol</button></div>
    </div>
  </section>
  ${worldMarkup(world)}
  <div id="flight-controls" class="flight-controls" hidden><span>Move / drag to steer · forward = faster · back = slower</span></div>
  <footer class="player">
    <button id="player-toggle" class="player-toggle" disabled aria-label="Play carol">▶</button>
    <div class="track-info"><span class="eyebrow">YOU ARE PLAYING</span><b><span id="track-title">Jingle Bells</span> <span>— lead + ensemble</span></b></div>
    <span id="elapsed" class="time">0:00</span><div class="song-progress" role="progressbar" aria-label="Carol progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="song-progress-fill"></i></div><span id="duration" class="time">${timeLabel(level.duration)}</span>
    <button id="mute" class="quiet-button mute-button" aria-label="Mute all audio">♪</button><input id="volume" type="range" min="0" max="100" value="75" aria-label="Master volume" /><button id="audio-button" class="quiet-button audio-button" aria-controls="audio-panel" aria-expanded="false">Mix</button><button id="credits-button" class="credits-button" aria-label="Music credits">ⓘ</button>
    ${audioMarkup}
  </footer>
  ${scoresMarkup}
  ${instrumentsMarkup(carols)}
  <dialog id="credits" class="credits-dialog"><button id="close-credits" class="quiet-button dialog-close" aria-label="Close music credits">×</button>
    <span class="eyebrow">THE SOUND OF CHRISTMAS</span><h2>Music & credits</h2>
    <p><strong id="credit-title"></strong>. Arrangement by <a id="credit-source" target="_blank" rel="noopener"></a>, used under <a id="credit-license" target="_blank" rel="noopener"></a>.</p>
    <p id="credit-coverage"></p>
    <p>Your reindeer plays your selected parts. Unselected instruments accompany you automatically using the source MIDI parts and General MIDI SoundFont instruments. Drums remain automatic. Centered hits ring in tune; less accurate hits sound progressively off-key. Misses leave gaps, but flying back through them plays them late while the song continues.</p>
    <p class="small-note">Sound engine: SpessaSynth core (Apache 2.0). MIDI import: @tonejs/midi (MIT). Instruments: <a href="https://schristiancollins.com/generaluser.php" target="_blank" rel="noopener">GeneralUser GS by S. Christian Collins</a>, under its included licence. <a href="${import.meta.env.BASE_URL}audio/THIRD_PARTY.md" target="_blank" rel="noopener">Full instrument and software licences</a>. Christmas Eve Lights is an original SheetSound composition. SheetSound arrangements are licensed for game use.</p>
    <p class="small-note">The earlier reference recording by Kevin MacLeod remains bundled unchanged under <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a>. It does not play during the flight. <a href="https://commons.wikimedia.org/wiki/File:Jingle_Bells_(ISRC_USUAN1100187).mp3" target="_blank" rel="noopener">Recording source</a>.</p>
  </dialog>
</main>`);

const worldView = new WorldView(world);
const elements = new Map<string, HTMLElement>();
const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  if (!elements.has(id)) elements.set(id, document.getElementById(id)!);
  return elements.get(id) as T;
};
const setText = (id: string, text: string) => { const el = $(id); if (el.textContent !== text) el.textContent = text; };
// Responsive layouts do most of the work. Fit the whole card as a final fallback
// for unusually small windows, browser zoom, or longer loading/error messages.
function fitOverlay(): void {
  const overlay = $("overlay");
  if (overlay.hidden) return;
  const card = [$("intro"), $("world-map-card"), $("pause-card"), $("results")].find(el => !el.hidden);
  if (!card) return;
  const scale = Math.min(1, (overlay.clientWidth - 16) / card.offsetWidth, (overlay.clientHeight - 16) / card.offsetHeight);
  card.style.transform = `scale(${Math.max(0, scale)})`;
}
if (typeof ResizeObserver !== "undefined") {
  const overlayObserver = new ResizeObserver(fitOverlay);
  for (const id of ["overlay", "intro", "world-map-card", "pause-card", "results"]) overlayObserver.observe($(id));
}
const transport = new MusicTransport(level.duration, level.bpm, level.score.beatsPerBar,
  level.score.intro + level.score.pickupBeats * 60 / level.bpm, level.backing);
const audioPanel = new AudioPanel(transport, new AudioPreferences(browserStorage()));
let melody = new MelodyMap(level.notes);
let flight = new FlightController(melody);
let scene = new GameScene(level, {}, flight);
let songTitle = new SongTitle(level.title, level.seed, songTitleStart(level.journey.legs[0]));
let session = new GameSession(level, melody);
type Status = "loading" | "ready" | "starting" | "takeoff" | "travelling" | "playing" | "paused" | "results" | "error";
let status: Status = "loading";
const keys = new Set<string>();
let pointerHeight: number | null = null;
let pointerHorizontal: number | null = null;
let steeringPointer: number | null = null;
let last = performance.now();
let feedbackUntil = 0;
let busy = false;
let runId = 0;
let resultTallyStart = 0;
function timeLabel(time: number): string { return `${Math.floor(Math.max(0, time) / 60)}:${String(Math.floor(Math.max(0, time) % 60)).padStart(2, "0")}`; }
const running = () => status === "playing" || status === "takeoff" || status === "travelling";
const flightStatus = (): Status => {
  const leg = journeyAt(level.journey, transport.time);
  return leg ? leg.kind === "departure" && transport.time < 3 ? "takeoff" : "travelling" : "playing";
};
const scores = new ScorePanel(carols, () => pause());
for (const song of carols) scores.refresh(song.id, arrangeSong(song, preferences.load(song)).challenge);
new InstrumentPanel(carols, () => ({ song: carols.find(song => song.id === level.id) ?? initialSong, selection: level.challenge.selection }),
  (selection, song) => chooseSong(song.id, selection), () => transport.mix);

function setStatus(next: Status): void {
  status = next;
  document.body.dataset.state = next;
  document.body.dataset.mode = isWorld ? "world" : "carol";
  const inRun = ["playing", "takeoff", "travelling", "starting", "paused"].includes(next);
  $("overlay").hidden = ["playing", "takeoff", "travelling"].includes(next);
  $("intro").hidden = isWorld || !["ready", "loading", "error"].includes(next);
  $("world-map-card").hidden = !isWorld || !["ready", "loading", "error"].includes(next);
  $("world-flight").hidden = !isWorld || !inRun;
  if (!isWorld || !running()) $("world-transition").hidden = true;
  $("world-summary").hidden = !isWorld;
  $("scores-button").hidden = isWorld;
  $("share-score").hidden = isWorld;
  $("restart-paused").hidden = isWorld;
  setText("choose-song-paused", isWorld ? "End world flight" : "Choose another carol");
  setText("choose-song-results", isWorld ? "Return to the world map" : "Choose another carol");
  setText("replay", isWorld ? "Fly the world again ↗" : "Fly this carol again ↗");
  $<HTMLButtonElement>("world-start").disabled = next !== "ready" && next !== "error";
  $("pause-card").hidden = !["paused", "starting"].includes(next);
  $("results").hidden = next !== "results";
  fitOverlay();
  $("hud").hidden = !inRun;
  $("flight-controls").hidden = next !== "playing";
  $<HTMLButtonElement>("pause").disabled = !["playing", "takeoff", "travelling", "paused"].includes(next);
  $("pause").innerHTML = next === "paused" ? "▶ <span>Resume</span>" : "Ⅱ <span>Pause</span>";
  $("pause").setAttribute("aria-label", next === "paused" ? "Resume flight" : "Pause flight");
  $<HTMLButtonElement>("player-toggle").disabled = ["loading", "error", "starting"].includes(next);
  $("player-toggle").textContent = running() ? "Ⅱ" : "▶";
  $("player-toggle").setAttribute("aria-label", running() ? "Pause carol" : "Play carol");
  $<HTMLButtonElement>("resume").disabled = next === "starting";
  $("resume").textContent = next === "starting" ? "Starting the music…" : "Continue the flight →";
  $<HTMLSelectElement>("song-select").disabled = !["ready", "error"].includes(next);
  $<HTMLButtonElement>("instruments-button").disabled = !["ready", "error"].includes(next);
  $("choose-song-paused").hidden = next !== "paused";
  if (next !== "playing") {
    keys.clear(); pointerHeight = null; pointerHorizontal = null;
    if (steeringPointer !== null && canvas.hasPointerCapture(steeringPointer)) canvas.releasePointerCapture(steeringPointer);
    steeringPointer = null;
  }
}

async function load(): Promise<void> {
  setStatus("loading"); $<HTMLButtonElement>("start").disabled = true;
  $("start-label").textContent = "Loading the carol…";
  $("world-load-message").textContent = "Preparing the world flight…";
  try {
    await transport.load(); setStatus("ready"); $("start-label").textContent = "Take flight";
    $("load-message").textContent = "Sound on. Christmas is waiting.";
    $("world-load-message").textContent = "Depart the North Pole, then follow the night. Move or drag to steer; forward flies faster.";
    $("world-start").innerHTML = "Begin world flight <span>↗</span>";
  } catch (error) {
    setStatus("error"); $("start-label").textContent = "Try loading again";
    $("load-message").textContent = error instanceof Error ? error.message : "The carol couldn't load.";
    $("world-load-message").textContent = $("load-message").textContent;
    $("world-start").textContent = "Try loading again";
  }
  $<HTMLButtonElement>("start").disabled = false;
}

async function start(restart = false): Promise<void> {
  if (busy) return;
  if (status === "error") { await load(); return; }
  busy = true;
  const token = ++runId;
  if (restart || status === "ready" || status === "results") {
    scores.clearRun();
    if (melody instanceof WorldMelodyMap) melody.setTime(0);
    worldSceneIndex = -1;
    transport.reset(); session = new GameSession(level, melody); flight.reset(); flight.begin(); scene.reset();
    songTitle = new SongTitle(isWorld ? world.chapters[0].song.title : level.title, level.seed,
      songTitleStart(level.journey.legs[0]));
    resultTallyStart = 0;
    $("spirit-meter").classList.remove("spirit-pop");
    $("feedback").textContent = "";
  }
  setStatus("starting"); $("pause-reason").textContent = "Getting the carol ready.";
  try {
    await transport.play();
    if (token === runId && document.visibilityState !== "hidden") {
      setStatus(flightStatus()); canvas.focus({ preventScroll: true });
    } else { transport.pause(); }
  } catch {
    if (token === runId) {
      setStatus("paused"); $("pause-reason").textContent = "Your browser paused the music. Press Continue to try again.";
    }
  } finally { busy = false; }
}

function pause(reason = "Your flight is paused. Take your time."): void {
  if (!["playing", "takeoff", "travelling", "starting"].includes(status)) return;
  runId++; transport.pause(); setStatus("paused");
  $("pause-reason").textContent = reason; $("feedback").textContent = "";
}

function showFeedback(result: Delivery, multiplierChange = result.multiplierChange): void {
  const names = { perfect: "Perfect", good: "Lovely", roof: "On the roof", miss: "Missed" };
  const el = $("feedback"); el.dataset.judgment = result.judgment;
  const tierFeedback = multiplierChange === "up" ? `Spirit up! ${result.streakMultiplier}× · `
    : multiplierChange === "down" ? `Spirit drops to ${result.streakMultiplier}× · ` : "";
  const text = `${tierFeedback}${names[result.judgment]}${result.points ? `  +${result.points}` : ""}`;
  if (multiplierChange === "up") {
    const meter = $("spirit-meter");
    meter.classList.remove("spirit-pop");
    requestAnimationFrame(() => { if (running()) meter.classList.add("spirit-pop"); });
  }
  if (el.textContent !== text) el.textContent = text;
  feedbackUntil = performance.now() + 800;
  el.classList.remove("feedback-pop"); requestAnimationFrame(() => el.classList.add("feedback-pop"));
}

function handleDeliveries(events: Delivery[]): void {
  for (const result of events) {
    transport.playDelivery(result);
    if (result.judgment !== "miss") scene.addDrop(result);
  }
  if (events.length) {
    const tierChange = [...events].reverse().find(event => event.multiplierChange);
    showFeedback(events[events.length - 1], tierChange?.multiplierChange ?? null);
  }
}

function finish(): void {
  if (status === "results") return;
  // Account for the real final audio interval before freezing, without asking
  // finish() to fabricate playback for any remaining chart targets.
  session.advance(transport.time, flight.height, transport.rate, scene.encounterTime(transport.time));
  session.finish(); keys.clear(); transport.pause();
  if (isWorld) {
    worldScores.record(world.key, session.finalScore);
    setText("result-personal", `World best: ${worldScores.best(world.key)!.toLocaleString()}${worldScores.persistent ? " · Saved in this browser" : " · This visit only"}`);
    $("world-summary").innerHTML = worldView.summary(session.resolved);
  } else scores.complete(level.challenge.key, session.finalScore);
  setText("result-eyebrow", isWorld ? "WORLD ROUTE COMPLETE · 12 / 12 VISITED" : "THE CAROL IS COMPLETE");
  resultTallyStart = performance.now();
  $("final-score").textContent = (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? session.finalScore : session.score).toLocaleString();
  $("final-score").setAttribute("aria-label", `${session.finalScore.toLocaleString()} Christmas Magic`);
  setText("score-calculation", `${session.score.toLocaleString()} delivery score × ${session.speedBonus.toFixed(2)} speed bonus =`);
  $("result-stats").innerHTML = `
    <div><strong>${session.delivered}<small> / ${level.notes.length}</small></strong><span>Presents delivered</span></div>
    <div><strong>${Math.round(session.accuracy * 100)}<small>%</small></strong><span>Delivery accuracy</span></div>
    <div><strong>${session.bestCombo}</strong><span>Best delivery streak</span></div>
    <div><strong>${session.highestMultiplier}<small>×</small></strong><span>Peak Xmas Spirit</span></div>
    <p>Hit precision: ${session.averagePrecision === null ? "—" : `${Math.round(session.averagePrecision * 100)}%`} · Average flight speed: ${session.averageApproachSpeed === null ? "—" : `${session.averageApproachSpeed.toFixed(2)}×`}</p>
    <p>${session.perfect} perfect · ${session.good} good · ${session.roofs} roof hits · ${session.misses} misses</p>
    <p>${[...session.resolved.values()].filter(r => r.note?.kind === "fly" && r.points > 0).length} melody notes · ${[...session.resolved.values()].filter(r => r.note?.kind === "accent" && r.points > 0).length} gold notes delivered</p>`;
  setStatus("results"); $("feedback").textContent = "";
}

function refreshSong(): void {
  if (!isWorld) scores.refresh(level.id, level.challenge);
  else {
    const best = worldScores.best(world.key);
    setText("world-best", `World best: ${best === null ? "Your first journey awaits" : best.toLocaleString() + " Christmas Magic"}`);
  }
  const index = String(carols.findIndex(song => song.id === level.id) + 1).padStart(2, "0");
  $<HTMLSelectElement>("song-select").value = level.id;
  setText("song-number", index);
  setText("song-summary", `${timeLabel(level.duration)} at cruise · ${level.notes.length} melody targets · ${Math.round(level.bpm)} BPM`);
  setText("track-title", isWorld ? chapterAt(world, transport.time).song.title : level.title);
  setText("result-song", level.title);
  setText("parts-summary", level.challenge.selection.tracks.length > 2
    ? `${level.challenge.selection.lead ? "Arranged melody + " : ""}${level.challenge.selection.tracks.length} playable parts`
    : level.challenge.label);
  setText("duration", timeLabel(level.duration));
  refreshCredits(isWorld ? chapterAt(world, transport.time).song : level);
  fitOverlay();
}

function refreshCredits(song: typeof initialSong): void {
  setText("credit-title", `${song.title} — ${song.score.composer}`);
  setText("credit-source", song.score.arranger);
  $("credit-source").setAttribute("href", song.score.sourcePage);
  setText("credit-license", song.score.license);
  $("credit-license").setAttribute("href", song.score.licenseUrl ?? "https://creativecommons.org/publicdomain/zero/1.0/");
  setText("credit-coverage", `${song.score.importedVoices} selected voices in ${song.notes.length} playable groups; ${song.score.automaticNotes} accompaniment notes play automatically. All ${song.score.sourceNotes} MIDI notes are included. Hit any member of a joined group to play it all.`);
}

async function chooseWorld(): Promise<void> {
  if (busy || !["ready", "error", "paused", "results"].includes(status)) return;
  ++runId; scores.clearRun(); isWorld = true; worldSceneIndex = -1;
  level = world.level;
  transport.setSong(level.duration, level.bpm, level.score.beatsPerBar, 0, level.backing);
  melody = new WorldMelodyMap(world); flight = new FlightController(melody);
  scene = new GameScene(level, {}, flight, note => chapterAt(world, note.time).scenery);
  scene.setRegion(world.chapters[0].scenery);
  session = new GameSession(level, melody); resultTallyStart = 0;
  $("feedback").textContent = ""; $("world-summary").innerHTML = "";
  $("world-start").innerHTML = "Begin world flight <span>↗</span>";
  worldView.inspect(0); refreshSong(); resize();
  await load();
}

async function chooseSong(id: string, selection?: InstrumentSelection): Promise<void> {
  if (busy || !["ready", "error", "paused", "results"].includes(status)) return;
  if (isWorld && status === "paused") return;
  const song = carols.find(carol => carol.id === id);
  if (!song) { $<HTMLSelectElement>("song-select").value = level.id; return; }
  const chosen = stageCarol(arrangeSong(song, selection ?? preferences.load(song)));
  if (selection) preferences.save(song, chosen.challenge.selection);
  isWorld = false;
  ++runId;
  scores.clearRun();
  transport.setSong(chosen.duration, chosen.bpm, chosen.score.beatsPerBar,
    chosen.score.intro + chosen.score.pickupBeats * 60 / chosen.bpm, chosen.backing);
  // Release captured input before replacing the scene and flight controller.
  setStatus("ready");
  level = chosen;
  melody = new MelodyMap(level.notes); flight = new FlightController(melody);
  scene = new GameScene(level, {}, flight); session = new GameSession(level, melody);
  resultTallyStart = 0;
  $("spirit-meter").classList.remove("spirit-pop");
  $("feedback").textContent = "";
  $("final-score").textContent = "0"; $("score-calculation").textContent = ""; $("result-stats").innerHTML = "";
  refreshSong(); resize();
  await load();
}

$("start").addEventListener("click", () => void start());
$("world-open").addEventListener("click", () => void chooseWorld());
$("world-start").addEventListener("click", () => void start());
$("world-back").addEventListener("click", () => void chooseSong(initialSong.id));
$("scores-button").addEventListener("click", () => scores.open());
$("share-score").addEventListener("click", () => scores.open(true));
$("resume").addEventListener("click", () => void start());
$("restart-paused").addEventListener("click", () => { if (!isWorld) void start(true); });
$("replay").addEventListener("click", () => void start(true));
$("song-select").addEventListener("change", event => void chooseSong((event.target as HTMLSelectElement).value));
$("choose-song-paused").addEventListener("click", () => void (isWorld ? chooseWorld() : chooseSong(level.id)));
$("choose-song-results").addEventListener("click", () => void (isWorld ? chooseWorld() : chooseSong(level.id)));
$("pause").addEventListener("click", () => running() ? pause() : void start());
$("player-toggle").addEventListener("click", () => running() ? pause() : void start());
$("credits-button").addEventListener("click", () => { pause(); $<HTMLDialogElement>("credits").showModal(); });
$("close-credits").addEventListener("click", () => $<HTMLDialogElement>("credits").close());
transport.addEventListener("ended", finish);
transport.addEventListener("interrupted", () => pause("Your browser suspended the sound. Press Continue to resume your flight."));

const flightKeys = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
window.addEventListener("keydown", (event) => {
  if (event.defaultPrevented) return;
  const code = flightKey(event);
  if ($<HTMLDialogElement>("credits").open || $<HTMLDialogElement>("scores-dialog").open || $<HTMLDialogElement>("instruments-dialog").open) return;
  if (audioPanel.open && code === "Escape") {
    event.preventDefault(); if (!event.repeat) audioPanel.close(); return;
  }
  if ((event.target as HTMLElement).closest?.("#audio-panel")) return;
  if (code === "Escape") {
    if (event.repeat) return;
    event.preventDefault(); if (status === "paused") void start(); else pause(); return;
  }
  if ((event.target as HTMLElement).matches("input, select, button, a")) return;
  if (code === "Space") {
    event.preventDefault();
    if (!event.repeat && status === "ready") void start();
  }
  if (flightKeys.includes(code) && status === "playing") {
    event.preventDefault(); keys.add(code);
    if (["KeyW", "KeyS", "ArrowUp", "ArrowDown"].includes(code)) pointerHeight = null;
    if (["KeyA", "KeyD", "ArrowLeft", "ArrowRight"].includes(code)) pointerHorizontal = null;
  }
});
window.addEventListener("keyup", (event) => keys.delete(flightKey(event)));
function steerPointer(event: PointerEvent): void {
  const rect = canvas.getBoundingClientRect();
  if (rect.height > 0) pointerHeight = (event.clientY - rect.top) / rect.height;
  if (rect.width > 0) pointerHorizontal = pointerTempo(event.clientX - rect.left, rect.width);
  for (const code of flightKeys) keys.delete(code);
}
canvas.addEventListener("pointerdown", (event) => {
  if (status !== "playing" || event.button !== 0 || steeringPointer !== null) return;
  event.preventDefault(); canvas.focus({ preventScroll: true });
  steeringPointer = event.pointerId; canvas.setPointerCapture(event.pointerId); steerPointer(event);
});
canvas.addEventListener("pointermove", (event) => {
  if (status !== "playing") return;
  if (steeringPointer !== null ? event.pointerId === steeringPointer : event.pointerType === "mouse") steerPointer(event);
});
function releasePointer(event: PointerEvent): void {
  if (event.pointerId !== steeringPointer) return;
  if (event.type === "pointerup" && status === "playing") steerPointer(event);
  steeringPointer = null;
  pointerHorizontal = null;
  if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
}
canvas.addEventListener("pointerup", releasePointer);
canvas.addEventListener("pointercancel", releasePointer);
canvas.addEventListener("lostpointercapture", releasePointer);
canvas.addEventListener("pointerleave", () => { if (steeringPointer === null) pointerHorizontal = null; });
document.addEventListener("click", (event) => {
  if ((event.target as HTMLElement).closest("#audio-panel, #audio-button, #volume, #mute")) return;
  if (running() && (event.target as HTMLElement).closest("button")) canvas.focus({ preventScroll: true });
});
window.addEventListener("blur", () => pause("The window lost focus, so we paused your flight."));
document.addEventListener("visibilitychange", () => { if (document.hidden) pause("Welcome back. Your flight is right where you left it."); });

function resize(): void {
  pointerHeight = null;
  pointerHorizontal = null;
  const dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
  ctx!.setTransform(dpr, 0, 0, dpr, 0, 0); scene.resize(innerWidth, innerHeight);
}
window.addEventListener("resize", resize); refreshSong(); resize();

function render(now: number): void {
  const dt = Math.min(Math.max(0, (now - last) / 1000), 0.05); last = now;
  transport.update();
  if (isWorld) {
    const chapter = chapterAt(world, transport.time);
    if (melody instanceof WorldMelodyMap) melody.setTime(transport.time);
    if (chapter.index !== worldSceneIndex) {
      worldSceneIndex = chapter.index;
      scene.setRegion(chapter.scenery, { start: chapter.start,
        from: world.chapters[chapter.index - 1]?.scenery ?? null });
      setText("track-title", chapter.song.title); refreshCredits(chapter.song);
      const approach = level.journey.legs.find(leg => leg.kind !== "return" && leg.start === chapter.start);
      songTitle = new SongTitle(chapter.song.title, chapter.song.seed, songTitleStart(approach));
    }
    worldView.update(transport.time, running(), window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  }
  const active = running();
  let collected: Delivery[] = [];
  const horizontal = pointerHorizontal ?? (Number(keys.has("KeyD") || keys.has("ArrowRight")) - Number(keys.has("KeyA") || keys.has("ArrowLeft")));
  const vertical = Number(keys.has("KeyS") || keys.has("ArrowDown")) - Number(keys.has("KeyW") || keys.has("ArrowUp"));
  if (active) {
    const intervalRate = transport.rate;
    const leg = journeyAt(level.journey, transport.time);
    const next = flightStatus();
    if (next !== status) setStatus(next);
    if (!leg || leg.kind === "departure" && transport.time <= 3) {
      flight.update(dt, transport.time, leg ? 0 : horizontal, leg ? 0 : vertical, true, leg ? null : pointerHeight);
    }
    if (leg?.kind === "departure" && transport.time > 3 && flight.phase === "takeoff") flight.update(dt, 3, 0, 0, true);
    collected = session.advance(transport.time, flight.height, intervalRate, scene.encounterTime(transport.time));
    // The elapsed audio interval used the previous rate; this governs the next one.
    transport.updateRate(!leg && flight.phase === "airborne" ? horizontal : 0, dt);
  }
  document.body.dataset.flight = flight.phase;
  document.body.dataset.travel = journeyAt(level.journey, transport.time)?.kind ?? "none";
  scene.update(dt, transport.time, transport.rate, active || status === "ready" || status === "loading");
  handleDeliveries(collected);
  scene.draw(ctx!, session, transport.time, active);
  if (active) songTitle.draw(ctx!, innerWidth, innerHeight, transport.time,
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
    $("hud").getBoundingClientRect().bottom + 12);
  setText("score", session.score.toLocaleString());
  setText("deliveries", `${session.delivered} / ${level.notes.length} delivered`);
  setText("multiplier", `${session.multiplier}×`);
  $("spirit-fill").style.width = `${session.tierProgress * 100}%`;
  $("spirit-meter").setAttribute("aria-valuenow", String(Math.round(session.tierProgress * 100)));
  const spiritCopy = session.hitsToNextTier
    ? `${session.combo} in a row · ${session.hitsToNextTier} to ${session.multiplier * 2}×`
    : `${session.combo} in a row · Max Spirit!`;
  $("spirit-meter").setAttribute("aria-valuetext", `${session.multiplier}× Spirit. ${spiritCopy}`);
  const travelling = journeyAt(level.journey, transport.time);
  setText("combo-copy", travelling ? travelling.kind === "return" ? "Home to the North Pole…"
    : travelling.kind === "departure" ? "Leaving the North Pole…" : `On to ${travelling.label}…` : spiritCopy);
  setText("speed-bonus", session.averageApproachSpeed === null ? "Projected speed bonus —" : `Projected speed bonus ×${session.speedBonus.toFixed(2)}`);
  if (status === "results") {
    setText("final-score", tallyScore(session.score, session.finalScore, now - resultTallyStart,
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches).toLocaleString());
  }
  const speedMarkup = `${transport.rate.toFixed(2)}<span>×</span>`;
  if ($("speed").innerHTML !== speedMarkup) $("speed").innerHTML = speedMarkup;
  setText("elapsed", timeLabel(transport.time));
  const duration = Number.isFinite(transport.duration) ? transport.duration : level.duration;
  setText("duration", timeLabel(duration));
  const progress = Math.min(100, transport.time / duration * 100);
  $("song-progress-fill").style.width = `${progress}%`;
  document.querySelector(".song-progress")!.setAttribute("aria-valuenow", String(Math.round(progress)));
  if (now > feedbackUntil && $("feedback").textContent) $("feedback").textContent = "";
  requestAnimationFrame(render);
}
requestAnimationFrame(render); void load();

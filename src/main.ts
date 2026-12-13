import { GameScene } from "./game/scene";
import { setAttribute, setWidth, setDataset } from "./ui-update";
import { GameSession } from "./game/session";
import { MusicTransport } from "./game/transport";
import { carols } from "./game/levels";
import { TUNING, type Delivery } from "./game/types";
import { tallyScore } from "./game/scoring";
import { flightKey } from "./game/input";
import { FlightController } from "./game/flight";
import { MelodyMap } from "./game/melody";
import { touchTempo, type FlightViewport } from "./game/steering";
import { ScorePanel, scoresMarkup } from "./score-panel";
import { arrangeSong, defaultSelection, InstrumentPreferences, type InstrumentSelection } from "./game/arrangement";
import { browserStorage, PersonalScores } from "./game/personal-scores";
import { InstrumentPanel, instrumentsMarkup } from "./instrument-panel";
import { AudioPanel, audioMarkup } from "./audio-panel";
import { AudioPreferences } from "./game/audio-mix";
import { compileWorld, chapterAt, WorldMelodyMap } from "./game/campaign";
import { worldMarkup, worldFlightMarkup, WorldView } from "./world-view";
import { stageCarol, stageWorld, journeyAt } from "./game/journey";
import { SongTitle, songTitleStart } from "./game/song-title";
import { developerMode } from "./game/developer";
import { HelpGuide, helpMarkup } from "./help-guide";
import { CreditsPanel, creditsMarkup } from "./credits-panel";

import { DIFFICULTIES, difficultyIds, difficultyKey, difficultyMarkup, bindDifficultyButtons, syncDifficultyButtons, isDifficulty, loadDifficulty, saveDifficulty, type DifficultyId } from "./game/difficulty";

const developer = developerMode();
let difficulty: DifficultyId = loadDifficulty(browserStorage());
type MenuPage = "home" | "song" | "world" | "help";
let menuPage: MenuPage = "home";
let selectedSongId = "jingle-bells";

const world = stageWorld(compileWorld());
const worldScores = new PersonalScores(difficultyIds.map(id => difficultyKey(world.key, id)), browserStorage(), undefined, "xmas-slay:world-scores");
let isWorld = false;
let worldSceneIndex = -1;

const preferences = new InstrumentPreferences(browserStorage());
const initialSong = carols.find(carol => carol.id === "jingle-bells")!;
let level = stageCarol(arrangeSong(initialSong, developer ? preferences.load(initialSong) : defaultSelection(initialSong), difficulty));
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]!));
}
const canvas = document.querySelector<HTMLCanvasElement>("#scene")!;
canvas.tabIndex = 0;
canvas.setAttribute("aria-label", "Move the mouse or drag in the left steering strip to fly through notes. W/S or Up/Down change altitude. A/D or Left/Right change speed. Escape pauses.");
const ctx = canvas.getContext("2d");
if (!ctx) throw new Error("Your browser couldn't start the winter scene.");

document.body.insertAdjacentHTML("beforeend", `
<main id="game-ui">
  <header class="topbar">
    <a class="wordmark" href="./" aria-label="Xmas Slay home"><span class="brand-star">✧</span> XMAS <b>SLAY</b></a>
    ${worldFlightMarkup(world)}
    <div class="topbar-actions"><button id="scores-button" class="quiet-button">Scores</button><button id="pause" class="quiet-button" aria-label="Pause flight">Ⅱ <span>Pause</span></button></div>
  </header>
  <section id="hud" class="hud" aria-label="Flight score" hidden>
    <div class="score-block"><span class="eyebrow" id="score-difficulty">Score</span><span class="eyebrow touch-score-label">Score</span><strong id="score">0</strong><span id="deliveries">0 / ${level.notes.length} delivered</span><span id="speed-bonus"></span></div>
    <div class="spirit-block"><div class="spirit-label"><span>✧ XMAS SPIRIT</span><b id="multiplier">1×</b></div>
      <div id="spirit-meter" class="spirit-meter" role="meter" aria-label="Progress to next Xmas Spirit tier" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="spirit-fill"></i></div>
      <span id="combo-copy"></span>
    </div>
    <div id="feedback" class="feedback" role="status" aria-live="polite"></div>
    <div class="speed-block"><span class="eyebrow">Tempo</span><strong id="speed">1.00<span>×</span></strong></div>
    <button id="touch-pause" class="quiet-button" aria-label="Pause flight">Ⅱ</button>
  </section>
  <section id="overlay" class="overlay">
    <section id="home-card" class="intro-card home-card" aria-labelledby="home-title">
      <h1 id="home-title">Xmas <em>Slay</em></h1>
      <nav class="home-choices" aria-label="Main menu">
        <button id="single-open" class="menu-choice"><span aria-hidden="true">♫</span><span>Single Song</span><span aria-hidden="true">→</span></button>
        <button id="world-open" class="menu-choice"><span aria-hidden="true">✧</span><span>Christmas Eve World Tour</span><span aria-hidden="true">→</span></button>
        <button id="home-scores" class="menu-choice"><span aria-hidden="true">☆</span><span>High Scores</span><span aria-hidden="true">→</span></button>
        <button id="help-open" class="menu-choice"><span aria-hidden="true">?</span><span>How to Play</span><span aria-hidden="true">→</span></button>
      </nav>
      ${developer ? '<button id="developer-open" class="text-button">Developer instruments</button>' : ''}
    </section>
    <div class="intro-card song-card" id="intro" hidden>
      <h2>Choose a carol</h2>
      <div class="level-card"><span class="level-icon" aria-hidden="true">♫</span><div class="song-choice"><select id="song-select" aria-label="Choose a Christmas song">${carols.map(carol => `<option value="${carol.id}">${escapeHtml(carol.title)}</option>`).join("")}</select><span id="song-summary"></span></div></div>
      ${developer ? '<button id="instruments-button" class="quiet-button instruments-button">Developer: review & instruments</button><p id="parts-summary" class="small-note"></p>' : ''}
      ${difficultyMarkup("song")}
      <p id="personal-summary" class="personal-summary"></p>
      <button id="start" class="primary-button" disabled><span id="start-label">Loading…</span><span aria-hidden="true">↗</span></button>
      <p id="load-message" class="load-message" role="status"></p>
      <div class="setup-actions"><button id="song-back" class="text-button">Back to Menu</button><button id="song-fullscreen" class="text-button fullscreen-button" hidden>Fullscreen</button></div>
    </div>
    ${helpMarkup}
    <div id="pause-card" class="modal-card" hidden>
      <h2 id="pause-title">Paused</h2><p id="pause-reason" role="status"></p>
      <p id="pause-flight-summary"></p>
      <button id="resume" class="primary-button">Resume</button>
      <div class="pause-actions"><button id="pause-audio" class="text-button" aria-controls="audio-panel" aria-expanded="false">Audio</button><button id="pause-fullscreen" class="text-button fullscreen-button" hidden>Fullscreen</button><button id="restart-paused" class="text-button">Restart</button><button id="choose-song-paused" class="text-button">Change carol</button><button id="home-paused" class="text-button">Main Menu</button></div>
    </div>
    <div id="results" class="modal-card results-card" hidden>
      <div class="results-heading">
      <h2>Flight results</h2><p id="result-song">Jingle Bells</p><p id="result-route"></p>
      <p id="score-calculation" class="score-calculation"></p>
      <strong id="final-score" class="final-score">0</strong><span class="eyebrow">CHRISTMAS MAGIC</span>
      </div>
      <div id="result-stats" class="result-stats"></div>
      <section id="world-summary" class="world-summary" hidden aria-label="Chapter delivery rates"></section>
      <div class="results-actions"><p id="result-personal" class="personal-summary"></p><button id="replay" class="primary-button">Replay carol</button><button id="share-score" class="quiet-button">Share score</button><button id="choose-song-results" class="text-button">Change carol</button><button id="home-results" class="text-button">Main Menu</button></div>
    </div>
  </section>
  ${worldMarkup(world)}
  <div id="flight-field" aria-hidden="true" hidden></div>
  <div id="touch-steering" class="touch-steering" aria-hidden="true" hidden><span id="touch-hint">Drag to steer</span></div>
  <footer id="song-player" class="player">
    <strong id="track-title">Jingle Bells</strong>
    <span id="elapsed" class="time">0:00</span><div class="song-progress" role="progressbar" aria-label="Carol progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="song-progress-fill"></i></div><span id="duration" class="time">${timeLabel(level.duration)}</span>
    <button id="mute" class="quiet-button mute-button" aria-label="Mute all audio">♪</button><input id="volume" type="range" min="0" max="100" value="75" aria-label="Master volume" /><button id="audio-button" class="quiet-button audio-button" aria-controls="audio-panel" aria-expanded="false">Mix</button><button id="credits-button" class="credits-button" aria-label="Music credits">ⓘ</button>
  </footer>
  <nav id="menu-utilities" class="menu-utilities" aria-label="Sound and credits"><button id="menu-sound" class="quiet-button" aria-controls="audio-panel" aria-expanded="false">Sound</button><button id="menu-credits" class="text-button">Credits &amp; Licenses</button></nav>
  ${audioMarkup}
  <p id="fullscreen-message" class="fullscreen-message" role="status"></p>
  ${scoresMarkup}
  ${developer ? instrumentsMarkup(carols) : ""}
  ${creditsMarkup(carols)}
</main>
<dialog id="rotate-device" aria-modal="true" aria-labelledby="rotate-title">
  <div><span aria-hidden="true">✧</span><h2 id="rotate-title" tabindex="-1" autofocus>Rotate to landscape</h2></div>
</dialog>`);

const worldView = new WorldView(world);
const elements = new Map<string, HTMLElement>();
const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  if (!elements.has(id)) elements.set(id, document.getElementById(id)!);
  return elements.get(id) as T;
};
const setText = (id: string, text: string) => { const el = $(id); if (el.textContent !== text) el.textContent = text; };
const songProgress = document.querySelector<HTMLElement>(".song-progress")!;
const gameUI = $("game-ui");
const flightField = $("flight-field");
const touchSteering = $("touch-steering");
const rotateDevice = $<HTMLDialogElement>("rotate-device");
const portrait = window.matchMedia("(orientation: portrait)");
const touchLayout = window.matchMedia("(any-pointer: coarse)");
let portraitBlocked = false;
let viewportDirty = true;
let viewportWidth = 0, viewportHeight = 0, viewportLeft = 0, viewportTop = 0;
let canvasDpr = 0, sizedScene: GameScene | null = null;
let flightViewport: FlightViewport | undefined;
const motionPreference = window.matchMedia?.("(prefers-reduced-motion: reduce)");
let hudClearance = 0;
let hudLayoutDirty = true;
let sceneNeedsRedraw = true;
motionPreference?.addEventListener?.("change", () => { hudLayoutDirty = true; });
if (typeof ResizeObserver !== "undefined") {
  const hudObserver = new ResizeObserver(() => { hudLayoutDirty = true; });
  hudObserver.observe($("hud"));
}
// Responsive layouts do most of the work. Fit the whole card as a final fallback
// for unusually small windows, browser zoom, or longer loading/error messages.
function fitOverlay(): void {
  const overlay = $("overlay");
  if (overlay.hidden) return;
  const card = [$("home-card"), $("intro"), $("world-map-card"), $("help-card"), $("pause-card"), $("results")].find(el => !el.hidden);
  if (!card) return;
  const scale = Math.min(1, (overlay.clientWidth - 16) / card.offsetWidth, (overlay.clientHeight - 16) / card.offsetHeight);
  card.style.transform = `scale(${Math.max(0, scale)})`;
}
if (typeof ResizeObserver !== "undefined") {
  const overlayObserver = new ResizeObserver(fitOverlay);
  for (const id of ["overlay", "home-card", "intro", "world-map-card", "help-card", "pause-card", "results"]) overlayObserver.observe($(id));
}
const transport = new MusicTransport(level.duration, level.bpm, level.score.beatsPerBar,
  level.score.intro + level.score.pickupBeats * 60 / level.bpm, level.backing, DIFFICULTIES[difficulty]);
const audioPanel = new AudioPanel(transport, new AudioPreferences(browserStorage()));
const guide = new HelpGuide(initialSong, () => transport.mix);
const credits = new CreditsPanel(carols, () => { pause(); guide.suspend(); });
let melody = new MelodyMap(level.notes);
let flight = new FlightController(melody);
let scene = new GameScene(level, {}, flight);
let songTitle = new SongTitle(level.title, level.seed, songTitleStart(level.journey.legs[0]));
let session = new GameSession(level, melody, DIFFICULTIES[difficulty]);
type Status = "loading" | "ready" | "starting" | "takeoff" | "travelling" | "playing" | "paused" | "results" | "error";
let status: Status = "loading";
const keys = new Set<string>();
let pointerHeight: number | null = null;
let pointerHorizontal: number | null = null;
let steeringPointer: { id: number; target: HTMLElement } | null = null;
let touchStartX = 0;
let touchLastY = 0;
let last = performance.now();
let feedbackUntil = 0;
let busy = false;
let runId = 0;
let resultTallyStart = 0;
let loadId = 0;
function timeLabel(time: number): string { return `${Math.floor(Math.max(0, time) / 60)}:${String(Math.floor(Math.max(0, time) % 60)).padStart(2, "0")}`; }
const running = () => status === "playing" || status === "takeoff" || status === "travelling";
const flightStatus = (): Status => {
  const leg = journeyAt(level.journey, transport.time);
  return leg ? leg.kind === "departure" && transport.time < 3 ? "takeoff" : "travelling" : "playing";
};
const scores = new ScorePanel(carols, () => { pause(); guide.suspend(); }, developer, selected => ({ best: worldScores.best(difficultyKey(world.key, selected)), persistent: worldScores.persistent }));
for (const song of carols) scores.refresh(song.id, arrangeSong(song, developer ? preferences.load(song) : defaultSelection(song), difficulty).challenge);
if (developer) new InstrumentPanel(carols, () => ({ song: carols.find(song => song.id === level.id) ?? initialSong, selection: level.challenge.selection }),
  (selection, song) => chooseSong(song.id, selection), () => transport.mix);

function setStatus(next: Status): void {
  hudLayoutDirty = true;
  sceneNeedsRedraw = true;
  status = next;
  document.body.dataset.state = next;
  document.body.dataset.mode = isWorld ? "world" : "carol";
  const inRun = ["playing", "takeoff", "travelling", "starting", "paused"].includes(next);
  $("overlay").hidden = ["playing", "takeoff", "travelling"].includes(next);
  document.body.dataset.activeFlight = String(running());
  const browsing = ["ready", "loading", "error"].includes(next);
  document.body.dataset.page = browsing ? menuPage : "flight";
  document.body.dataset.developer = String(developer);
  $("home-card").hidden = !browsing || menuPage !== "home";
  $("intro").hidden = !browsing || menuPage !== "song";
  $("world-map-card").hidden = !browsing || menuPage !== "world";
  $("help-card").hidden = !browsing || menuPage !== "help";
  $("song-player").hidden = browsing && ["home", "help"].includes(menuPage);
  $("menu-utilities").hidden = !$("song-player").hidden;
  $("pause").hidden = !running();
  $("scores-button").hidden = browsing || isWorld;
  $("world-flight").hidden = !isWorld || !inRun;
  if (!isWorld || !running()) $("world-transition").hidden = true;
  $("world-summary").hidden = !isWorld;
  $("share-score").hidden = isWorld;
  $("restart-paused").hidden = isWorld;
  setText("choose-song-paused", isWorld ? "End world flight" : "Change carol");
  setText("choose-song-results", isWorld ? "World map" : "Change carol");
  setText("replay", isWorld ? "Replay world tour" : "Replay carol");
  $<HTMLButtonElement>("world-start").disabled = next !== "ready" && next !== "error";
  $("pause-card").hidden = !["paused", "starting"].includes(next);
  $("results").hidden = next !== "results";
  fitOverlay();
  $("hud").hidden = !inRun;
  touchSteering.hidden = next !== "playing" || !touchLayout.matches;
  $("resume").hidden = next === "starting";
  $("pause-audio").hidden = next !== "paused";
  $("pause-flight-summary").hidden = next !== "paused";
  setText("pause-title", next === "starting" ? "Starting flight…" : "Paused");
  if (next === "paused") {
    const bonus = session.averageApproachSpeed === null ? "" : ` · Speed bonus ×${session.speedBonus.toFixed(2)}`;
    setText("pause-flight-summary", `${session.delivered} / ${level.notes.length} delivered${bonus}`);
  }
  setText("fullscreen-message", "");
  refreshFullscreen();
  for (const prefix of ["song", "world"]) syncDifficultyButtons(prefix, difficulty, !["ready", "error"].includes(next));
  $<HTMLSelectElement>("song-select").disabled = !["ready", "error"].includes(next);
  if (developer) $<HTMLButtonElement>("instruments-button").disabled = !["ready", "error"].includes(next);
  if (developer) $<HTMLButtonElement>("developer-open").disabled = !["ready", "error"].includes(next);
  $("choose-song-paused").hidden = next !== "paused";
  if (next !== "playing") {
    keys.clear(); pointerHeight = null; pointerHorizontal = null;
    releaseSteering();
  }
}

async function load(): Promise<void> {
  const token = ++loadId;
  setStatus("loading"); $<HTMLButtonElement>("start").disabled = true;
  $("start-label").textContent = "Loading…";
  $("load-message").textContent = "";
  $("world-load-message").textContent = "Loading…";
  try {
    await transport.load();
    if (token !== loadId) return;
    setStatus("ready"); $("start-label").textContent = "Take flight";
    $("world-load-message").textContent = "";
    $("world-start").innerHTML = "Begin world flight <span>↗</span>";
  } catch (error) {
    if (token !== loadId) return;
    setStatus("error"); $("start-label").textContent = "Try loading again";
    $("load-message").textContent = error instanceof Error ? error.message : "The carol couldn't load.";
    $("world-load-message").textContent = $("load-message").textContent;
    $("world-start").textContent = "Try loading again";
  }
  $<HTMLButtonElement>("start").disabled = false;
}

async function start(restart = false): Promise<void> {
  if (portrait.matches || busy || !["song", "world"].includes(menuPage) || ["loading", "starting"].includes(status)) return;
  if (status === "error") { await load(); return; }
  if (status === "paused" || touchLayout.matches) audioPanel.close(false);
  busy = true;
  const token = ++runId;
  if (restart || status === "ready" || status === "results") {
    scores.clearRun();
    if (melody instanceof WorldMelodyMap) melody.setTime(0);
    worldSceneIndex = -1;
    transport.reset(); session = new GameSession(level, melody, DIFFICULTIES[difficulty]); flight.reset(); flight.begin(); scene.reset();
    songTitle = new SongTitle(isWorld ? world.chapters[0].song.title : level.title, level.seed,
      songTitleStart(level.journey.legs[0]));
    resultTallyStart = 0;
    $("spirit-meter").classList.remove("spirit-pop");
    $("feedback").textContent = "";
  }
  setStatus("starting"); $("pause-reason").textContent = "";
  try {
    await transport.play();
    if (token !== runId) transport.pause();
    else if (portrait.matches || document.hidden) pause();
    else { setStatus(flightStatus()); canvas.focus({ preventScroll: true }); }
  } catch {
    if (token === runId) {
      setStatus("paused"); $("pause-reason").textContent = "Audio couldn’t start. Try resuming.";
    }
  } finally { busy = false; }
}

function pause(reason = ""): void {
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
    worldScores.record(difficultyKey(world.key, session.difficulty.id), session.finalScore);
    setText("result-personal", `World best: ${worldScores.best(difficultyKey(world.key, difficulty))!.toLocaleString()}${worldScores.persistent ? "" : " · This visit only"}`);
    $("world-summary").innerHTML = worldView.summary(session.resolved);
  } else scores.complete(level.challenge.key, session.finalScore);
  setText("result-route", isWorld ? `${world.chapters.length} / ${world.chapters.length} visited` : "");
  resultTallyStart = performance.now();
  $("final-score").textContent = (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? session.finalScore : session.score).toLocaleString();
  $("final-score").setAttribute("aria-label", `${session.finalScore.toLocaleString()} Christmas Magic`);
  setText("score-calculation", `${session.score.toLocaleString()} × ${session.speedBonus.toFixed(2)} speed bonus`);
  $("result-stats").innerHTML = `
    <div><strong>${session.delivered}<small> / ${level.notes.length}</small></strong><span>Delivered</span></div>
    <div><strong>${Math.round(session.accuracy * 100)}<small>%</small></strong><span>Accuracy</span></div>
    <div><strong>${session.bestCombo}</strong><span>Best streak</span></div>
    <div><strong>${session.highestMultiplier}<small>×</small></strong><span>Peak Spirit</span></div>
    <p>Precision ${session.averagePrecision === null ? "—" : `${Math.round(session.averagePrecision * 100)}%`} · Avg. tempo ${session.averageApproachSpeed === null ? "—" : `${session.averageApproachSpeed.toFixed(2)}×`}</p>
    <p>${session.perfect} perfect · ${session.good} good · ${session.roofs} roof hits · ${session.misses} missed</p>`;
  setStatus("results"); $("feedback").textContent = "";
}

function refreshSong(): void {
  const profile = DIFFICULTIES[difficulty];
  for (const prefix of ["song", "world"]) {
    syncDifficultyButtons(prefix, difficulty, !["ready", "error"].includes(status));
    setText(`${prefix}-difficulty-summary`, `${profile.minRate}×–${profile.maxRate}× speed · ${Math.round(profile.zoneScale * 100)}% hit zones · up to ${(TUNING.speedBonusBase ** (profile.maxRate - 1)).toFixed(2)}× final score`);
  }
  setText("world-duration", `${timeLabel(world.level.duration / profile.cruiseRate)} at cruise`);
  setText("score-difficulty", `${profile.label} score`);
  if (!isWorld) scores.refresh(level.id, level.challenge);
  else {
    const best = worldScores.best(difficultyKey(world.key, difficulty));
    setText("world-best", `World best: ${best === null ? "Your first journey awaits" : best.toLocaleString() + " Christmas Magic"}`);
  }
  $<HTMLSelectElement>("song-select").value = level.id;
  setText("song-summary", `${timeLabel(level.duration / profile.cruiseRate)} at cruise · ${level.notes.length} notes`);
  setText("track-title", isWorld ? chapterAt(world, transport.time).song.title : level.title);
  setText("result-song", `${level.title} · ${profile.label}`);
  if (developer) setText("parts-summary", level.challenge.selection.tracks.length > 2
    ? `${level.challenge.selection.lead ? "Arranged melody + " : ""}${level.challenge.selection.tracks.length} playable parts`
    : level.challenge.label);
  setText("duration", timeLabel(level.duration));
  refreshCredits(isWorld ? chapterAt(world, transport.time).song : level);
  fitOverlay();
}

function refreshCredits(song: typeof initialSong): void { credits.refresh(song); }

function browse(page: MenuPage): void {
  guide.close(); audioPanel.close(false);
  menuPage = page; setStatus(status); fitOverlay();
}
function home(): void {
  ++runId; transport.reset(); busy = false; scores.clearRun();
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  browse("home");
  if (!["loading", "error"].includes(status)) setStatus("ready");
  $("single-open").focus({ preventScroll: true });
}
async function singleSong(): Promise<void> {
  browse("song");
  if (isWorld) await chooseSong(selectedSongId);
  $("song-select").focus({ preventScroll: true });
}

async function chooseWorld(): Promise<void> {
  if (busy || !["loading", "ready", "error", "paused", "results"].includes(status)) return;
  browse("world");
  ++runId; scores.clearRun(); isWorld = true; worldSceneIndex = -1;
  level = { ...world.level, challenge: { ...world.level.challenge, key: difficultyKey(world.key, difficulty),
    difficulty, label: `World Journey · Arranged melody · ${DIFFICULTIES[difficulty].label}` } };
  transport.setSong(level.duration, level.bpm, level.score.beatsPerBar, 0, level.backing);
  melody = new WorldMelodyMap(world); flight = new FlightController(melody);
  scene = new GameScene(level, {}, flight, note => chapterAt(world, note.time).scenery);
  scene.setRegion(world.chapters[0].scenery);
  session = new GameSession(level, melody, DIFFICULTIES[difficulty]); resultTallyStart = 0;
  $("feedback").textContent = ""; $("world-summary").innerHTML = "";
  $("world-start").innerHTML = "Begin world flight <span>↗</span>";
  worldView.inspect(0); refreshSong(); resize();
  await load();
}

async function chooseSong(id: string, selection?: InstrumentSelection): Promise<void> {
  if (busy || !["loading", "ready", "error", "paused", "results"].includes(status)) return;
  if (isWorld && status === "paused") return;
  const song = carols.find(carol => carol.id === id);
  if (!song) { $<HTMLSelectElement>("song-select").value = level.id; return; }
  const chosen = stageCarol(arrangeSong(song, developer ? selection ?? preferences.load(song) : defaultSelection(song), difficulty));
  selectedSongId = song.id; menuPage = "song";
  if (developer && selection) preferences.save(song, chosen.challenge.selection);
  isWorld = false;
  ++runId;
  scores.clearRun();
  transport.setSong(chosen.duration, chosen.bpm, chosen.score.beatsPerBar,
    chosen.score.intro + chosen.score.pickupBeats * 60 / chosen.bpm, chosen.backing);
  // Release captured input before replacing the scene and flight controller.
  setStatus("ready");
  level = chosen;
  melody = new MelodyMap(level.notes); flight = new FlightController(melody);
  scene = new GameScene(level, {}, flight); session = new GameSession(level, melody, DIFFICULTIES[difficulty]);
  resultTallyStart = 0;
  $("spirit-meter").classList.remove("spirit-pop");
  $("feedback").textContent = "";
  $("final-score").textContent = "0"; $("score-calculation").textContent = ""; $("result-stats").innerHTML = "";
  refreshSong(); resize();
  await load();
}

async function chooseDifficulty(value: string): Promise<void> {
  if (busy || !["ready", "error"].includes(status) || !isDifficulty(value)) return;
  difficulty = value;
  saveDifficulty(browserStorage(), difficulty);
  transport.setDifficulty(DIFFICULTIES[difficulty]);
  for (const song of carols) scores.refresh(song.id,
    arrangeSong(song, developer ? preferences.load(song) : defaultSelection(song), difficulty).challenge);
  if (isWorld) await chooseWorld(); else await chooseSong(level.id, level.challenge.selection);
}
for (const prefix of ["song", "world"]) bindDifficultyButtons(prefix, id => { void chooseDifficulty(id); });
$("start").addEventListener("click", () => void start());
$("world-open").addEventListener("click", () => void chooseWorld());
$("world-start").addEventListener("click", () => void start());
$("world-back").addEventListener("click", home);
$("single-open").addEventListener("click", () => void singleSong());
for (const id of ["song-back", "help-back", "home-paused", "home-results"]) $(id).addEventListener("click", home);
$("help-open").addEventListener("click", () => { browse("help"); guide.show(); fitOverlay(); $("help-next").focus({ preventScroll: true }); });
$("home-scores").addEventListener("click", () => scores.open());
if (developer) $("developer-open").addEventListener("click", async () => { await singleSong(); $("instruments-button").click(); });
$("scores-button").addEventListener("click", () => scores.open());
$("share-score").addEventListener("click", () => scores.open(true));
$("resume").addEventListener("click", () => void start());
$("restart-paused").addEventListener("click", () => { if (!isWorld) void start(true); });
$("replay").addEventListener("click", () => void start(true));
$("song-select").addEventListener("change", event => void chooseSong((event.target as HTMLSelectElement).value));
$("choose-song-paused").addEventListener("click", () => void (isWorld ? chooseWorld() : chooseSong(level.id)));
$("choose-song-results").addEventListener("click", () => void (isWorld ? chooseWorld() : chooseSong(level.id)));
$("pause").addEventListener("click", () => pause());
$("touch-pause").addEventListener("click", () => {
  pause(); $("resume").focus({ preventScroll: true });
});
for (const id of ["credits-button", "menu-credits"]) $(id).addEventListener("click", () => credits.show(isWorld ? chapterAt(world, transport.time).song : level, $(id)));
transport.addEventListener("ended", finish);
transport.addEventListener("interrupted", () => pause("Audio was interrupted."));

const fullscreenButtons = ["song-fullscreen", "world-fullscreen", "pause-fullscreen"];
let wasFullscreen = Boolean(document.fullscreenElement);
function refreshFullscreen(): void {
  const active = Boolean(document.fullscreenElement);
  const available = touchLayout.matches && document.fullscreenEnabled &&
    typeof document.documentElement.requestFullscreen === "function";
  for (const id of fullscreenButtons) {
    $(id).hidden = !(active || available) || id === "pause-fullscreen" && status !== "paused";
    setText(id, active ? "Exit fullscreen" : "Fullscreen");
  }
}
async function toggleFullscreen(): Promise<void> {
  setText("fullscreen-message", "");
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.fullscreenEnabled) await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  } catch {
    setText("fullscreen-message", "Couldn’t switch fullscreen.");
  }
}
for (const id of fullscreenButtons) $(id).addEventListener("click", () => void toggleFullscreen());
document.addEventListener("fullscreenchange", () => {
  const active = Boolean(document.fullscreenElement);
  if (wasFullscreen && !active && (running() || status === "starting")) pause("Fullscreen ended.");
  wasFullscreen = active;
  refreshFullscreen();
  viewportDirty = true;
});

const flightKeys = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
window.addEventListener("keydown", (event) => {
  if (event.defaultPrevented || portrait.matches) return;
  const code = flightKey(event);
  if ($<HTMLDialogElement>("credits").open || $<HTMLDialogElement>("scores-dialog").open || (developer && $<HTMLDialogElement>("instruments-dialog").open)) return;
  if (audioPanel.open && code === "Escape") {
    event.preventDefault(); if (!event.repeat) audioPanel.close(); return;
  }
  if ((event.target as HTMLElement).closest?.("#audio-panel")) return;
  if (code === "Escape") {
    if (event.repeat) return;
    event.preventDefault();
    if (["ready", "loading", "error"].includes(status) && menuPage !== "home") home();
    else if (status === "paused") void start(); else pause(); return;
  }
  if ((event.target as HTMLElement).matches("input, select, button, a")) return;
  if (code === "Space") {
    event.preventDefault();
    if (!event.repeat && status === "ready" && ["song", "world"].includes(menuPage)) void start();
  }
  if (flightKeys.includes(code) && status === "playing") {
    event.preventDefault(); keys.add(code);
    if (["KeyW", "KeyS", "ArrowUp", "ArrowDown"].includes(code)) pointerHeight = null;
    if (["KeyA", "KeyD", "ArrowLeft", "ArrowRight"].includes(code)) pointerHorizontal = null;
  }
});
window.addEventListener("keyup", (event) => keys.delete(flightKey(event)));
function steerPointer(event: PointerEvent): void {
  if (event.pointerType === "touch") {
    // Use the drawing scale so one CSS pixel of drag moves the target one pixel.
    pointerHeight = Math.max(TUNING.flightTop, Math.min(TUNING.flightBottom,
      (pointerHeight ?? flight.height) + (event.clientY - touchLastY) / scene.pixelsPerAltitude));
    touchLastY = event.clientY;
    pointerHorizontal = touchTempo(event.clientX - touchStartX);
  } else {
    pointerHeight = scene.altitudeAt(event.clientY - viewportTop);
    pointerHorizontal = scene.tempoAt(event.clientX - viewportLeft);
  }
  for (const code of flightKeys) keys.delete(code);
}
function captureSteering(event: PointerEvent): void {
  if (status !== "playing" || event.button !== 0 || steeringPointer !== null) return;
  const target = event.currentTarget as HTMLElement;
  if ((event.pointerType === "touch") !== (target === touchSteering)) return;
  event.preventDefault(); canvas.focus({ preventScroll: true });
  steeringPointer = { id: event.pointerId, target };
  target.setPointerCapture(event.pointerId);
  if (target === touchSteering) {
    touchStartX = event.clientX;
    touchLastY = event.clientY;
    pointerHeight = flight.height;
    touchSteering.dataset.active = "true";
    touchSteering.dataset.used = "true";
  }
  steerPointer(event);
}
function releaseSteering(): void {
  const capture = steeringPointer;
  steeringPointer = null;
  if (!capture) return;
  if (capture.target === touchSteering) delete touchSteering.dataset.active;
  if (capture.target.hasPointerCapture(capture.id)) capture.target.releasePointerCapture(capture.id);
}
function releasePointer(event: PointerEvent): void {
  if (event.pointerId !== steeringPointer?.id) return;
  if (event.type === "pointerup" && status === "playing") steerPointer(event);
  pointerHorizontal = null;
  releaseSteering();
}
for (const target of [canvas, touchSteering]) {
  target.addEventListener("pointerdown", captureSteering);
  target.addEventListener("pointermove", event => {
    if (status !== "playing") return;
    if (steeringPointer ? event.pointerId === steeringPointer.id : target === canvas && event.pointerType === "mouse") steerPointer(event);
  });
  target.addEventListener("pointerup", releasePointer);
  target.addEventListener("pointercancel", releasePointer);
  target.addEventListener("lostpointercapture", releasePointer);
}
canvas.addEventListener("pointerleave", () => { if (steeringPointer === null) pointerHorizontal = null; });
document.addEventListener("click", (event) => {
  if ((event.target as HTMLElement).closest("#audio-panel, #audio-button, #pause-audio, #volume, #mute")) return;
  if (running() && (event.target as HTMLElement).closest("button")) canvas.focus({ preventScroll: true });
});
window.addEventListener("blur", () => pause("Window lost focus."));
document.addEventListener("visibilitychange", () => { if (document.hidden) pause("You switched away."); });

function syncOrientation(): void {
  if (portrait.matches === portraitBlocked) return;
  portraitBlocked = portrait.matches;
  if (portraitBlocked) {
    pause();
    guide.suspend();
  }
  if (typeof rotateDevice.showModal === "function") {
    if (portraitBlocked) rotateDevice.showModal();
    else rotateDevice.close();
  } else {
    // Older browsers may render the dialog element without a modal API.
    $("game-ui").hidden = canvas.hidden = portraitBlocked;
    rotateDevice.toggleAttribute("open", portraitBlocked);
    if (portraitBlocked) $("rotate-title").focus({ preventScroll: true });
  }
  if (!portraitBlocked && status === "paused") $("resume").focus({ preventScroll: true });
}
rotateDevice.addEventListener("cancel", event => event.preventDefault());
portrait.addEventListener?.("change", syncOrientation);

function syncTouchLayout(): void {
  document.body.dataset.touch = String(touchLayout.matches);
  flightField.hidden = !touchLayout.matches;
  touchSteering.hidden = !touchLayout.matches || status !== "playing";
  if (touchLayout.matches && running()) audioPanel.close(false);
  refreshFullscreen();
  viewportDirty = true;
}
touchLayout.addEventListener?.("change", syncTouchLayout);

function resize(): void {
  viewportDirty = false;
  syncOrientation();
  hudLayoutDirty = true;
  sceneNeedsRedraw = true;
  const bounds = gameUI.getBoundingClientRect();
  const width = Math.max(1, bounds.width || innerWidth);
  const height = Math.max(1, bounds.height || innerHeight);
  let nextField: FlightViewport | undefined;
  if (touchLayout.matches) {
    const field = flightField.getBoundingClientRect();
    nextField = { left: field.left - bounds.left, right: field.right - bounds.left,
      top: field.top - bounds.top, bottom: field.bottom - bounds.top };
  }
  const changed = width !== viewportWidth || height !== viewportHeight ||
    nextField?.left !== flightViewport?.left || nextField?.right !== flightViewport?.right ||
    nextField?.top !== flightViewport?.top || nextField?.bottom !== flightViewport?.bottom;
  if (changed || bounds.left !== viewportLeft || bounds.top !== viewportTop) {
    pointerHeight = steeringPointer?.target === touchSteering ? flight.height : null;
    pointerHorizontal = null;
    releaseSteering();
  }
  viewportLeft = bounds.left; viewportTop = bounds.top;
  const dpr = Math.min(2, devicePixelRatio || 1);
  if (changed || dpr !== canvasDpr) {
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    canvasDpr = dpr;
  }
  if (changed || sizedScene !== scene) scene.resize(width, height, nextField);
  sizedScene = scene; flightViewport = nextField;
  viewportWidth = width; viewportHeight = height;
}
const invalidateViewport = () => { viewportDirty = true; };
window.addEventListener("resize", invalidateViewport);
window.visualViewport?.addEventListener("resize", invalidateViewport);
if (typeof ResizeObserver !== "undefined") {
  const viewportObserver = new ResizeObserver(invalidateViewport);
  viewportObserver.observe(gameUI); viewportObserver.observe(flightField);
}
syncTouchLayout(); refreshSong(); resize();

function render(now: number): void {
  if (viewportDirty) resize();
  const reducedMotion = motionPreference?.matches ?? false;
  const dt = Math.min(Math.max(0, (now - last) / 1000), 0.05); last = now;
  if (portrait.matches) { requestAnimationFrame(render); return; }
  guide.frame(dt);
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
    worldView.update(transport.time, running(), reducedMotion);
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
  setDataset(document.body, "flight", flight.phase);
  setDataset(document.body, "travel", journeyAt(level.journey, transport.time)?.kind ?? "none");
  const animateScene = active || status === "ready" || status === "loading";
  const drawScene = animateScene || sceneNeedsRedraw;
  if (drawScene) scene.update(dt, transport.time, transport.rate, animateScene,
    session.multiplier, reducedMotion, session.tierProgress);
  handleDeliveries(collected);
  if (drawScene) { scene.draw(ctx!, session, transport.time, active); sceneNeedsRedraw = false; }
  if (active) {
    if (hudLayoutDirty) { hudClearance = $("hud").getBoundingClientRect().bottom - viewportTop + 12; hudLayoutDirty = false; }
    songTitle.draw(ctx!, viewportWidth, viewportHeight, transport.time, reducedMotion, hudClearance);
  }
  setText("score", session.score.toLocaleString());
  setText("deliveries", `${session.delivered} / ${level.notes.length} delivered`);
  setText("multiplier", `${session.multiplier}×`);
  setWidth($("spirit-fill"), `${session.tierProgress * 100}%`);
  setAttribute($("spirit-meter"), "aria-valuenow", String(Math.round(session.tierProgress * 100)));
  const spiritCopy = session.hitsToNextTier
    ? `${session.combo} in a row · ${session.hitsToNextTier} to ${session.multiplier * 2}×`
    : `${session.combo} in a row · Max Spirit!`;
  setAttribute($("spirit-meter"), "aria-valuetext", `${session.multiplier}× Spirit. ${spiritCopy}`);
  const travelling = journeyAt(level.journey, transport.time);
  setText("combo-copy", travelling ? travelling.kind === "return" ? "Home to the North Pole…"
    : travelling.kind === "departure" ? "Leaving the North Pole…" : `On to ${travelling.label}…` : spiritCopy);
  setText("speed-bonus", session.averageApproachSpeed === null ? "" : `Speed bonus ×${session.speedBonus.toFixed(2)}`);
  if (status === "results") {
    setText("final-score", tallyScore(session.score, session.finalScore, now - resultTallyStart,
      reducedMotion).toLocaleString());
  }
  const speedMarkup = `${transport.rate.toFixed(2)}<span>×</span>`;
  if ($("speed").innerHTML !== speedMarkup) $("speed").innerHTML = speedMarkup;
  const elapsed = timeLabel(transport.time);
  setText("elapsed", elapsed);
  const duration = Number.isFinite(transport.duration) ? transport.duration : level.duration;
  const durationLabel = timeLabel(duration);
  setText("duration", durationLabel);
  const progress = Math.min(100, transport.time / duration * 100);
  setWidth($("song-progress-fill"), `${progress}%`);
  setAttribute(songProgress, "aria-valuenow", String(Math.round(progress)));
  setAttribute(songProgress, "aria-valuetext", `${elapsed} of ${durationLabel}`);
  if (now > feedbackUntil && $("feedback").textContent) $("feedback").textContent = "";
  requestAnimationFrame(render);
}
requestAnimationFrame(render); void load();

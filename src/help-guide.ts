import { GameScene } from "./game/scene";
import { GameSession } from "./game/session";
import { FlightController } from "./game/flight";
import { MelodyMap } from "./game/melody";
import { MusicTransport } from "./game/transport";
import { helpPages, helpLevel, helpHorizontal } from "./game/help-demo";
import type { Carol } from "./game/levels";
import type { AudioMix } from "./game/audio-mix";

export const helpMarkup = `<section id="help-card" class="intro-card help-card" hidden aria-labelledby="help-title">
  <span class="eyebrow">HOW TO PLAY</span><h2 id="help-title"></h2>
  <div class="help-stage"><canvas id="help-scene" width="1000" height="430" role="img" aria-describedby="help-caption" aria-label="Animated example using the game artwork"></canvas>
    <div id="help-readout" class="help-readout"></div><div class="help-meter" aria-hidden="true"><i id="help-fill"></i></div></div>
  <p id="help-caption" class="help-caption"></p><p id="help-keys" class="small-note"></p>
  <div class="help-playback"><button id="help-pause" class="quiet-button">Pause</button><button id="help-replay" class="quiet-button">Replay</button><button id="help-sound" class="quiet-button" aria-pressed="false">Play sound</button></div>
  <p id="help-audio-status" class="load-message" role="status"></p>
  <nav class="help-navigation" aria-label="Guide pages"><button id="help-previous" class="quiet-button">← Previous</button><span id="help-page" aria-live="polite"></span><button id="help-next" class="quiet-button">Next →</button></nav>
  <button id="help-back" class="text-button">Back to Menu</button>
</section>`;

export class HelpGuide {
  private page = 0;
  private time = 0;
  private active = false;
  private paused = false;
  private sounding = false;
  private generation = 0;
  private pendingSound = false;
  private level;
  private melody;
  private flight;
  private scene;
  private session;
  private readonly audio;
  private feedback = "";
  private $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  constructor(private readonly song: Carol, private readonly getMix: () => AudioMix) {
    this.level = helpLevel(song, 0); this.melody = new MelodyMap(this.level.notes);
    this.flight = new FlightController(this.melody); this.scene = new GameScene(this.level, {}, this.flight);
    this.session = new GameSession(this.level, this.melody);
    this.audio = new MusicTransport(this.level.duration, this.level.bpm, 4, 0, this.level.backing);
    this.audio.addEventListener("interrupted", () => this.suspend());
    this.$("help-previous").addEventListener("click", () => this.select(this.page - 1));
    this.$("help-next").addEventListener("click", () => this.select(this.page + 1));
    this.$("help-replay").addEventListener("click", () => this.restart());
    this.$("help-pause").addEventListener("click", () => {
      if (this.reducedMotion && !this.sounding) { this.step(); return; }
      if (this.paused) { this.paused = false; this.labels(); }
      else this.suspend();
    });
    this.$("help-sound").addEventListener("click", () => {
      if (this.sounding || this.pendingSound) { this.stopSound(); this.labels(); }
      else void this.playSound();
    });
    window.addEventListener("blur", () => this.suspend());
    document.addEventListener("visibilitychange", () => { if (document.hidden) this.suspend(); });
  }
  show(): void { this.active = true; this.select(0); }
  close(): void { this.active = false; this.stopSound(); }
  suspend(): void {
    if (!this.active) return;
    this.paused = true; this.stopSound(); this.labels();
  }
  private select(page: number): void {
    this.page = Math.max(0, Math.min(helpPages.length - 1, page));
    const copy = helpPages[this.page];
    this.$("help-title").textContent = copy.title; this.$("help-caption").textContent = copy.caption;
    this.$("help-keys").textContent = copy.keys;
    this.$("help-page").textContent = `${this.page + 1} / ${helpPages.length}`;
    this.$<HTMLButtonElement>("help-previous").disabled = this.page === 0;
    this.$<HTMLButtonElement>("help-next").disabled = this.page === helpPages.length - 1;
    this.restart();
  }
  private restart(still = this.reducedMotion): void {
    this.stopSound(); this.time = 0; this.feedback = "";
    this.$("help-audio-status").textContent = "";
    this.level = helpLevel(this.song, this.page); this.melody = new MelodyMap(this.level.notes);
    this.flight = new FlightController(this.melody); this.flight.phase = "airborne"; this.flight.groundBlend = 0;
    this.flight.height = this.melody.height(this.level.notes[0]);
    this.scene = new GameScene(this.level, {}, this.flight);
    const canvas = this.$<HTMLCanvasElement>("help-scene");
    this.scene.resize(canvas.width || 1000, canvas.height || 430);
    this.session = new GameSession(this.level, this.melody);
    this.audio.setSong(this.level.duration, this.level.bpm, 4, 0, this.level.backing);
    this.paused = still; this.labels();
    if (this.paused) this.advance(this.page === 2 ? 6 : this.page === 3 ? 3.35 : 2);
    this.scene.update(0, this.time, 1, false, this.session.multiplier, this.reducedMotion, this.session.tierProgress);
    this.draw();
  }
  private get reducedMotion(): boolean { return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false; }
  private labels(): void {
    this.$("help-pause").textContent = this.paused ? this.reducedMotion ? "Next moment" : "Play" : "Pause";
    this.$("help-sound").textContent = this.pendingSound ? "Cancel sound" : this.sounding ? "Stop sound" : "Play sound";
    this.$("help-sound").setAttribute("aria-pressed", String(this.sounding || this.pendingSound));
  }
  private stopSound(): void {
    ++this.generation; this.sounding = false; this.pendingSound = false; this.audio.pause();
  }
  private async playSound(): Promise<void> {
    this.restart(false); this.paused = false;
    const generation = ++this.generation; this.pendingSound = true; this.labels();
    this.$("help-audio-status").textContent = "Preparing the instruments…";
    this.audio.setMix(this.getMix());
    try {
      await this.audio.play();
      if (generation !== this.generation || !this.active) return;
      this.sounding = true; this.$("help-audio-status").textContent = "Sound on · uses your mixer settings";
    } catch {
      if (generation === this.generation) this.$("help-audio-status").textContent = "Sound could not start. The visual guide still works; press Play sound to retry.";
    } finally {
      if (generation === this.generation) { this.pendingSound = false; this.labels(); }
    }
  }
  frame(dt: number): void {
    if (!this.active) return;
    if (!this.paused && !this.pendingSound) {
      this.audio.setMix(this.getMix());
      if (this.page === 1 && this.sounding) this.audio.updateRate(helpHorizontal(this.page, this.time), dt);
      if (this.sounding) this.advance(this.audio.time);
      else if (!this.reducedMotion) {
        const axis = helpHorizontal(this.page, this.time);
        this.advance(this.time + dt * (this.page === 1 ? 1 + axis * (axis < 0 ? .2 : 1) : 1));
      }
      if (this.time >= this.level.duration - .01) this.restart();
    }
    this.draw();
  }
  step(): void { this.advance(Math.min(this.level.duration, this.time + .8)); this.draw(); }
  private advance(to: number): void {
    while (this.time < to - 1e-8) {
      const dt = Math.min(1 / 120, to - this.time); this.time += dt;
      const next = this.level.notes.find(note => note.time >= this.time - .04) ?? this.level.notes.at(-1)!;
      this.flight.horizontal = helpHorizontal(this.page, this.time);
      const rate = this.page === 1 ? 1 + this.flight.horizontal * (this.flight.horizontal < 0 ? .2 : 1) : 1;
      const miss = this.page === 2 && this.time > this.level.notes.at(-1)!.time - .13 || this.page === 3 && this.time < 3.12;
      const offset = this.page === 0 && next === this.level.notes[2] ? .027 : 0;
      this.flight.height = miss ? this.melody.height(next) < .435 ? .64 : .23 : this.melody.height(next) + offset;
      this.scene.update(dt, this.time, rate, true, this.session.multiplier, this.reducedMotion, this.session.tierProgress);
      for (const result of this.session.advance(this.time, this.flight.height, rate, this.scene.encounterTime(this.time))) {
        this.feedback = result.judgment === "miss" ? "Miss — the note stays" : result.judgment === "roof" ? "Close — aim for the note" : `${result.judgment === "perfect" ? "Perfect" : "Good"}${result.note?.kind === "accent" ? " · Gold 2×" : ""}`;
        this.scene.addDrop(result);
        if (this.sounding) this.audio.playDelivery({ ...result, time: this.audio.time });
      }
    }
  }
  private draw(): void {
    const canvas = this.$<HTMLCanvasElement>("help-scene");
    const width = Math.round(canvas.clientWidth || 1000), height = Math.round(width * .43);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width; canvas.height = height; this.scene.resize(width, height);
      this.scene.update(0, this.time, 1, false, this.session.multiplier, this.reducedMotion, this.session.tierProgress);
    }
    const context = canvas.getContext("2d");
    if (!context) return;
    this.scene.draw(context, this.session, this.time, true);
    // A visible demonstration pointer links steering to the lead's actual receiver.
    const x = this.scene.receiverX + 12, y = this.flight.height * height - 22;
    context.save(); context.fillStyle = "#fff5df"; context.strokeStyle = "#173b31"; context.lineWidth = 1.5;
    context.beginPath(); context.moveTo(x, y); context.lineTo(x + 5, y + 18);
    context.lineTo(x + 9, y + 12); context.lineTo(x + 16, y + 10); context.closePath(); context.fill(); context.stroke();
    context.restore();
    const horizontal = helpHorizontal(this.page, this.time);
    const rate = 1 + horizontal * (horizontal < 0 ? .2 : 1);
    this.$("help-readout").textContent = this.page === 1 ? `${horizontal < 0 ? "Slower" : horizontal > 0 ? "Faster" : "Cruise"} · ${rate.toFixed(2)}× tempo`
      : this.page === 2 ? `${this.session.combo} in a row · ${this.session.multiplier}× Spirit` : this.feedback || "Follow the lead reindeer";
    this.$("help-fill").style.width = `${this.session.tierProgress * 100}%`;
  }
}

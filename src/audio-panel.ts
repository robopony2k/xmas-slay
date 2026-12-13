import { AUDIO_CHANNELS, AUDIO_LABELS, AudioPreferences, normalizeMix } from "./game/audio-mix";
import type { MusicTransport } from "./game/transport";

export const audioMarkup = `<section id="audio-panel" class="audio-panel" aria-labelledby="audio-title" hidden>
  <div class="audio-heading"><h2 id="audio-title">Audio mixer</h2><button id="audio-close" class="quiet-button" aria-label="Close audio mixer">×</button></div>
  <p class="small-note">Bring your notes forward. Changes are heard as you play.</p>
  ${AUDIO_CHANNELS.map(channel => `<div class="audio-row">
    <label for="audio-${channel}">${AUDIO_LABELS[channel]}</label><output id="audio-value-${channel}" for="audio-${channel}"></output>
    <input id="audio-${channel}" type="range" min="0" max="100" step="1" aria-label="${AUDIO_LABELS[channel]} volume" />
    <button id="audio-mute-${channel}" class="quiet-button audio-mute" aria-pressed="false">Mute</button>
  </div>`).join("")}
  <button id="audio-reset" class="text-button">Reset audio defaults</button>
</section>`;

export class AudioPanel {
  private opener: HTMLElement | null = null;
  private $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  constructor(private readonly transport: MusicTransport, private readonly preferences: AudioPreferences) {
    this.$("audio-panel").hidden = true;
    transport.setMix(preferences.load());
    transport.addEventListener("mixchange", () => { preferences.save(transport.mix); this.refresh(); });
    for (const id of ["audio-button", "menu-sound", "pause-audio"]) {
      this.$(id).addEventListener("click", () => this.open ? this.close() : this.show(this.$(id)));
    }
    this.$("audio-close").addEventListener("click", () => this.close());
    this.$("audio-reset").addEventListener("click", () => transport.setMix(normalizeMix()));
    for (const channel of AUDIO_CHANNELS) {
      this.$(`audio-${channel}`).addEventListener("input", event => {
        const mix = transport.mix;
        mix[channel] = { volume: Number((event.target as HTMLInputElement).value) / 100, muted: false };
        transport.setMix(mix);
      });
      this.$(`audio-mute-${channel}`).addEventListener("click", () => transport.setChannelMuted(channel, !transport.mix[channel].muted));
    }
    this.$("volume").addEventListener("input", event => {
      const mix = transport.mix;
      mix.master = { volume: Number((event.target as HTMLInputElement).value) / 100, muted: false };
      transport.setMix(mix);
    });
    this.$("mute").addEventListener("click", () => transport.muted = !transport.muted);
    this.refresh();
  }
  get open(): boolean { return !this.$("audio-panel").hidden; }
  show(opener = this.$("audio-button")): void {
    this.opener = opener;
    this.$("audio-panel").hidden = false; opener.setAttribute("aria-expanded", "true");
    this.$("audio-master").focus({ preventScroll: true });
  }
  close(restoreFocus = true): void {
    this.$("audio-panel").hidden = true; this.opener?.setAttribute("aria-expanded", "false");
    if (restoreFocus) this.opener?.focus({ preventScroll: true });
  }
  private refresh(): void {
    const mix = this.transport.mix;
    for (const channel of AUDIO_CHANNELS) {
      const level = mix[channel], percent = String(Math.round(level.volume * 100));
      this.$<HTMLInputElement>(`audio-${channel}`).value = percent;
      this.$(`audio-${channel}`).setAttribute("aria-valuetext", `${percent}%${level.muted ? ", muted" : ""}`);
      this.$(`audio-value-${channel}`).textContent = `${percent}%`;
      const button = this.$(`audio-mute-${channel}`);
      button.textContent = level.muted ? "Unmute" : "Mute";
      button.setAttribute("aria-pressed", String(level.muted));
      button.setAttribute("aria-label", `${level.muted ? "Unmute" : "Mute"} ${AUDIO_LABELS[channel].toLowerCase()}`);
    }
    this.$<HTMLInputElement>("volume").value = String(Math.round(mix.master.volume * 100));
    this.$("mute").textContent = mix.master.muted || mix.master.volume === 0 ? "♪̸" : "♪";
    this.$("mute").setAttribute("aria-label", mix.master.muted ? "Unmute all audio" : "Mute all audio");
    this.$("mute").setAttribute("aria-pressed", String(mix.master.muted));
  }
}

import type { Carol } from "./game/levels";

const base = import.meta.env.BASE_URL;
const escape = (value: string) => value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!));
export function creditsMarkup(songs: readonly Carol[]): string {
  return `<dialog id="credits" class="credits-dialog" aria-labelledby="credits-title">
    <button id="close-credits" class="quiet-button dialog-close" aria-label="Close credits and licenses">×</button>
    <span class="eyebrow">MADE FOR CHRISTMAS</span><h2 id="credits-title">Credits &amp; Licenses</h2>
    <nav class="credits-tabs" aria-label="Credit categories">
      <button id="credits-music" class="quiet-button" aria-pressed="true">Music</button>
      <button id="credits-software" class="quiet-button" aria-pressed="false">Instruments &amp; Software</button>
      <button id="credits-art" class="quiet-button" aria-pressed="false">Artwork &amp; Maps</button>
    </nav>
    <section id="credits-page-music">
      <label for="credit-song">Song</label><select id="credit-song">${songs.map(song => `<option value="${song.id}">${escape(song.title)}</option>`).join("")}</select>
      <p><strong id="credit-title"></strong><br><span id="credit-composer"></span></p>
      <p>Arrangement by <a id="credit-source" target="_blank" rel="noopener"></a> · <a id="credit-license" target="_blank" rel="noopener"></a></p>
      <p class="small-note">Christmas Eve Lights is an original SheetSound composition. The arrangements are licensed works; public-domain melodies do not make these arrangements public domain. Carol of the Bells is instrumental, without English lyrics.</p>
      <p><a href="${base}music/CREDITS.md" target="_blank" rel="noopener">Music notices</a> · <a href="${base}music/sheetsound-licence.html" target="_blank" rel="noopener">Bundled SheetSound license</a></p>
    </section>
    <section id="credits-page-software" hidden>
      <p><b>GeneralUser GS 2.0.3</b> — S. Christian Collins. Unmodified instrument bank, GeneralUser GS license v2.0, including sample provenance. <a href="${base}audio/GeneralUser-GS-LICENSE.txt" target="_blank" rel="noopener">Full license</a></p>
      <p><b>SpessaSynth core 4.4.16</b> — Spessasus, Apache 2.0. MIDI import: <b>@tonejs/midi</b> — Yotam Mann, MIT.</p>
      <p class="small-note">Supporting components: midi-file, array-flatten and fflate (MIT); stb-vorbis (Apache 2.0).</p>
      <p><a href="${base}audio/THIRD_PARTY.md" target="_blank" rel="noopener">All software notices</a> · ${["SpessaSynth-Apache-2.0", "Tonejs-Midi-MIT", "midi-file-MIT", "array-flatten-MIT", "fflate-MIT", "stb-vorbis-Apache-2.0"].map(name => `<a href="${base}audio/licenses/${name}.txt" target="_blank" rel="noopener">${name.replace(/-(MIT|Apache-2.0)$/, "")}</a>`).join(" · ")}</p>
    </section>
    <section id="credits-page-art" hidden>
      <p>Reindeer, sleigh, scenery, notes and effects are drawn by the game’s canvas renderer. The guide reuses this artwork. No separate third-party artwork attribution is documented in the project.</p>
      <p><b>Made with Natural Earth.</b> World coastlines use Natural Earth 1:110m land data, public domain. Adapted to an equirectangular projection, with Antarctica omitted.</p>
      <p><a href="${base}maps/CREDITS.md" target="_blank" rel="noopener">Map provenance</a> · <a href="https://www.naturalearthdata.com/about/terms-of-use/" target="_blank" rel="noopener">Natural Earth terms</a></p>
    </section>
  </dialog>`;
}

export class CreditsPanel {
  private opener: HTMLElement | null = null;
  private $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  constructor(private readonly songs: readonly Carol[], private readonly beforeOpen: () => void) {
    this.$("close-credits").addEventListener("click", () => this.$<HTMLDialogElement>("credits").close());
    this.$("credits").addEventListener("close", () => this.opener?.focus({ preventScroll: true }));
    this.$("credit-song").addEventListener("change", () => this.refresh(this.songs.find(song => song.id === this.$<HTMLSelectElement>("credit-song").value)!));
    for (const page of ["music", "software", "art"]) this.$(`credits-${page}`).addEventListener("click", () => this.page(page));
    window.addEventListener("resize", () => this.fit());
  }
  show(song: Carol, opener: HTMLElement): void {
    this.beforeOpen(); this.opener = opener; this.refresh(song); this.page("music");
    this.$<HTMLDialogElement>("credits").showModal();
    this.fit();
  }
  refresh(song: Carol): void {
    this.$<HTMLSelectElement>("credit-song").value = song.id;
    this.$("credit-title").textContent = song.title;
    this.$("credit-composer").textContent = `Composer: ${song.score.composer}`;
    this.$("credit-source").textContent = song.score.arranger;
    this.$("credit-source").setAttribute("href", song.score.sourcePage);
    this.$("credit-license").textContent = song.score.license;
    this.$("credit-license").setAttribute("href", song.score.licenseUrl ?? "https://sheetsound.com/licence");
  }
  private page(selected: string): void {
    for (const page of ["music", "software", "art"]) {
      this.$(`credits-page-${page}`).hidden = page !== selected;
      this.$(`credits-${page}`).setAttribute("aria-pressed", String(page === selected));
    }
    this.fit();
  }
  private fit(): void {
    const dialog = this.$<HTMLDialogElement>("credits");
    if (!dialog.open) return;
    dialog.style.transform = `scale(${Math.min(1, (innerWidth - 20) / dialog.offsetWidth, (innerHeight - 20) / dialog.offsetHeight)})`;
  }
}

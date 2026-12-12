import { setAttribute, setWidth } from "./ui-update";
import { chapterAt, type WorldCampaign } from "./game/campaign";
import { difficultyMarkup } from "./game/difficulty";
import type { Delivery } from "./game/types";
import { departureOpacity } from "./game/departure";
import { journeyAt } from "./game/journey";

// Bundled Natural Earth land outlines, projected with the same coordinates as
// the chapter markers. Source and public-domain terms: sources/maps/README.md.
const worldLandUrl = `${import.meta.env.BASE_URL}maps/world-land.svg`;
const point = (longitude: number, latitude: number) => ({ x: (longitude + 180) / 360 * 960, y: (90 - latitude) / 180 * 440 });
const escape = (value: string) => value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!));

function mapSvg(world: WorldCampaign, prefix: string, interactive: boolean): string {
  const points = world.chapters.map(chapter => point(chapter.longitude, chapter.latitude));
  const route = points.map((p, index) => index ? `Q ${(points[index - 1].x + p.x) / 2} ${Math.min(points[index - 1].y, p.y) - 25} ${p.x} ${p.y}` : `M ${p.x} ${p.y}`).join(" ");
  return `<svg class="world-map" viewBox="0 0 960 440" ${interactive ? 'role="group" aria-label="Inspect the twelve world chapters"' : 'role="img" aria-label="Santa’s route across the world"'}>
    <defs><pattern id="${prefix}-grid" width="80" height="55" patternUnits="userSpaceOnUse"><path d="M80 0H0V55" fill="none" stroke="#8fb9b6" stroke-opacity=".09"/></pattern></defs>
    <rect width="960" height="440" fill="url(#${prefix}-grid)"/><image class="world-continents" href="${worldLandUrl}" width="960" height="440" preserveAspectRatio="none" aria-hidden="true"/>
    <path class="world-route" d="${route}"/>
    <path class="world-route" stroke-dasharray="5 6" d="M480 20 Q760 10 ${points[0].x} ${points[0].y}"/>
    <g transform="translate(480 20)"><circle r="5" fill="#e5c98d"/><text x="12" y="4" class="world-map-caption">NORTH POLE</text></g>
    ${world.chapters.map((chapter, index) => {
      const p = points[index];
      const label = `${chapter.name} · ${chapter.mapAnchor}`;
      return `<g id="${prefix}-node-${index}" class="world-node" transform="translate(${p.x} ${p.y})" ${interactive ? `role="button" tabindex="0" aria-label="${index + 1}. ${escape(label)}" aria-pressed="${index === 0}"` : ''}><title>${escape(label)}</title><circle r="${interactive ? 14 : 9}"/>${interactive ? `<text text-anchor="middle" dy="4">${index + 1}</text>` : ''}</g>`;
    }).join("")}
    ${!interactive ? `<circle id="${prefix}-santa" class="world-santa" r="7" cx="${points[0].x}" cy="${points[0].y}"/>` : ''}
    <text x="20" y="424" class="world-map-caption">NORTH POLE DEPARTURE · FOLLOW THE NIGHT</text>
  </svg>`;
}

export function worldMarkup(world: WorldCampaign): string {
  const duration = `${Math.floor(world.level.duration / 60)}:${String(Math.round(world.level.duration % 60)).padStart(2, "0")}`;
  return `<section id="world-map-card" class="intro-card world-card" hidden aria-label="World Journey departure map">
    <div class="world-card-heading"><span class="eyebrow">ONE NIGHT · TWELVE CHAPTERS</span><h2>Follow the night.</h2><p>Around the world in one flight. Your streak crosses every border.</p></div>
    ${mapSvg(world, "departure", true)}
    <label class="world-chapter-label" for="world-chapter-select">Explore the route<select id="world-chapter-select">${world.chapters.map(chapter => `<option value="${chapter.index}">${chapter.index + 1}. ${escape(chapter.name)}</option>`).join("")}</select></label>
    ${difficultyMarkup("world")}
    <div class="world-inspection"><span id="world-inspect-number" class="eyebrow"></span><h3 id="world-inspect-title"></h3><p id="world-inspect-countries"></p><p id="world-inspect-song"></p></div>
    <div class="world-departure"><div><b id="world-duration">${duration} at cruise</b><span>North Pole departure &amp; return · Pause whenever you need</span><span id="world-best"></span></div><button id="world-start" class="primary-button">Begin world flight <span>↗</span></button></div>
    <button id="world-back" class="text-button">Back to Menu</button><p id="world-load-message" class="load-message" role="status"></p>
  </section>
  <aside id="world-transition" class="world-transition" hidden aria-label="Travelling to the next chapter">${mapSvg(world, "travel", false)}<span id="world-arrival" role="status"></span></aside>
  `;
}

export function worldFlightMarkup(world: WorldCampaign): string {
  return `<aside id="world-flight" class="world-flight" hidden aria-label="World journey progress">
    <div class="world-location"><span id="world-location-number" class="eyebrow"></span><strong id="world-location"></strong><span id="world-next"></span></div>
    <div class="world-track"><div class="world-stops">${world.chapters.map((chapter, index) => `<span id="world-stop-${index}" title="${escape(chapter.name)}">${index + 1}</span>`).join("")}</div><div class="world-progress" role="progressbar" id="world-progress" aria-label="World route traversed" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="world-progress-fill"></i></div><span id="world-percentage"></span></div>
  </aside>`;
}

export class WorldView {
  private inspected = 0;
  private lastIndex = -1;
  constructor(readonly world: WorldCampaign) {
    for (const chapter of world.chapters) {
      const node = this.$(`departure-node-${chapter.index}`);
      node.addEventListener("click", () => this.inspect(chapter.index));
      node.addEventListener("keydown", event => {
        const key = (event as KeyboardEvent).key;
        if (key === "Enter" || key === " ") { event.preventDefault(); this.inspect(chapter.index); }
      });
    }
    this.$("world-chapter-select").addEventListener("change", event => this.inspect(Number((event.target as HTMLSelectElement).value)));
    this.inspect(0);
  }
  private readonly elements = new Map<string, HTMLElement>();
  private $(id: string): HTMLElement {
    if (!this.elements.has(id)) this.elements.set(id, document.getElementById(id)!);
    return this.elements.get(id)!;
  }
  private text(id: string, value: string): void {
    const element = this.$(id);
    if (element.textContent !== value) element.textContent = value;
  }
  inspect(index: number): void {
    this.$(`departure-node-${this.inspected}`).setAttribute("aria-pressed", "false");
    this.inspected = index;
    (this.$("world-chapter-select") as HTMLSelectElement).value = String(index);
    const chapter = this.world.chapters[index];
    this.$(`departure-node-${index}`).setAttribute("aria-pressed", "true");
    this.text("world-inspect-number", `CHAPTER ${index + 1} / ${this.world.chapters.length}`);
    this.text("world-inspect-title", chapter.name);
    this.text("world-inspect-countries", chapter.countries);
    this.text("world-inspect-song", `♫ ${chapter.song.title} · ${Math.round((chapter.end - chapter.start) / 60 * 10) / 10} min at cruise`);
  }
  update(time: number, flying: boolean, reducedMotion: boolean): void {
    const chapter = chapterAt(this.world, time), index = chapter.index;
    if (index !== this.lastIndex) {
      this.lastIndex = index;
      this.text("world-location", chapter.name);
      setAttribute(this.$("world-location"), "title", chapter.name);
      this.text("world-location-number", `WORLD · ${index + 1}/${this.world.chapters.length}`);
      for (const stop of this.world.chapters) {
        const state = stop.index < index ? "visited" : stop.index === index ? "current" : "ahead";
        this.$(`world-stop-${stop.index}`).dataset.state = state;
        this.$(`travel-node-${stop.index}`).dataset.state = state;
      }
    }
    const next = this.world.chapters[index + 1];
    const travel = journeyAt(this.world.level.journey, time);
    const departing = this.world.level.journey ? travel?.kind === "departure" : departureOpacity(time) > 0;
    const returning = travel?.kind === "return";
    this.text("world-location", departing || returning ? "North Pole" : chapter.name);
    setAttribute(this.$("world-location"), "title", departing ? "Departing Santa’s workshop" : chapter.name);
    this.text("world-location-number", departing ? "WORLD · DEPARTURE" : returning ? "WORLD · HOMEWARD" : travel ? "WORLD · IN TRANSIT" : `WORLD · ${index + 1}/${this.world.chapters.length}`);
    this.text("world-next", departing ? `First stop: ${this.world.chapters[0].name}` : returning ? "Home to Santa’s workshop" : travel ? `Arriving: ${travel.label}` : next
      ? chapter.end - time <= 10 ? `Up next: ${next.name} · ${next.song.title}` : `Next: ${next.name}`
      : "Final chapter · Pacific finish");
    setAttribute(this.$("world-next"), "title", departing ? `First stop: ${this.world.chapters[0].name}` : next ? `Next: ${next.name} · ${next.song.title}` : "Final chapter · The Pacific is in sight");
    const progress = Math.max(0, Math.min(100, time / this.world.level.duration * 100));
    setWidth(this.$("world-progress-fill"), `${progress}%`);
    setAttribute(this.$("world-progress"), "aria-valuenow", String(Math.round(progress)));
    setAttribute(this.$("world-progress"), "aria-valuetext", `${Math.round(progress)}% of route flown`);
    this.text("world-percentage", `${Math.round(progress)}%`);
    const local = time - chapter.start;
    const hidden = !!this.world.level.journey || !flying || index === 0 || local >= 4;
    if (this.$("world-transition").hidden !== hidden) this.$("world-transition").hidden = hidden;
    if (index > 0 && local < 4) {
      this.text("world-arrival", `Arriving · ${chapter.name}`);
      const from = this.world.chapters[index - 1], a = point(from.longitude, from.latitude), b = point(chapter.longitude, chapter.latitude);
      const p = reducedMotion ? 1 : Math.max(0, Math.min(1, local / 4));
      setAttribute(this.$("travel-santa"), "cx", String(a.x + (b.x - a.x) * p));
      setAttribute(this.$("travel-santa"), "cy", String((1 - p) ** 2 * a.y + 2 * (1 - p) * p * (Math.min(a.y, b.y) - 25) + p * p * b.y));
    }
  }
  summary(resolved: ReadonlyMap<string, Delivery>): string {
    return `${mapSvg(this.world, "result", false)}<ol class="world-visits">${this.world.chapters.map(chapter => {
      const hits = chapter.notes.filter(note => (resolved.get(note.id)?.points ?? 0) > 0).length;
      return `<li><span>${chapter.index + 1}. ${escape(chapter.name)}</span><b>Visited · ${Math.round(hits / chapter.notes.length * 100)}%</b></li>`;
    }).join("")}</ol>`;
  }
}

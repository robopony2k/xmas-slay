import { mulberry32 } from "../render/layers/utils";

export type TreeKind = "pine" | "palm" | "acacia" | "round" | "eucalyptus" | "cypress" | "bare";
export type VegetationProfile = {
  mix: readonly { kind: TreeKind; weight: number }[];
  /** Approximate fraction of each terrain cell occupied by groves. */
  coverage: number;
};

const profile = (coverage: number, ...entries: [TreeKind, number][]): VegetationProfile =>
  ({ coverage, mix: entries.map(([kind, weight]) => ({ kind, weight })) });

export const DEFAULT_VEGETATION = profile(.58, ["pine", 75], ["bare", 25]);
export const REGIONAL_VEGETATION: Readonly<Record<string, VegetationProfile>> = {
  "oceania": profile(.35, ["eucalyptus", 60], ["round", 25], ["palm", 15]),
  "east-asia": profile(.42, ["round", 60], ["palm", 25], ["pine", 15]),
  "south-west-asia": profile(.32, ["round", 60], ["palm", 25], ["cypress", 15]),
  "east-south-africa": profile(.23, ["acacia", 75], ["round", 25]),
  "eastern-europe": DEFAULT_VEGETATION,
  "central-north-europe": DEFAULT_VEGETATION,
  "western-europe": profile(.35, ["round", 60], ["bare", 25], ["cypress", 15]),
  "west-central-africa": profile(.43, ["round", 75], ["palm", 25]),
  "eastern-south-america": profile(.40, ["round", 75], ["palm", 25]),
  "andean-south-america": profile(.30, ["round", 60], ["cypress", 25], ["pine", 15]),
  "central-america-caribbean": profile(.36, ["palm", 60], ["round", 25], ["cypress", 15]),
  "north-america": DEFAULT_VEGETATION,
};

const FALLBACKS = {
  pine: DEFAULT_VEGETATION,
  palm: profile(.36, ["palm", 100]),
  acacia: profile(.23, ["acacia", 100]),
  round: profile(.35, ["round", 100]),
};
export function vegetationFor(region: { vegetation?: VegetationProfile; trees: keyof typeof FALLBACKS } | null): VegetationProfile {
  return region?.vegetation ?? (region ? FALLBACKS[region.trees] : DEFAULT_VEGETATION);
}

// A typical one-storey village cottage: walls plus roof, excluding chimney.
// This uses the same architectural units as cottageShape at its 0.46 village scale.
export const VILLAGE_COTTAGE_HEIGHT = 86 * (.38 + .275) * .46;
export const TREE_HEIGHT_RANGES = [[.35, .65], [.55, .95], [.8, 1.3]] as const;
export const TREE_PARALLAX = [.08, .15, .20] as const;
const CELL_WIDTHS = [100, 150, 190];

type Point = readonly [number, number];
type Command = readonly ["M" | "L", number, number] | readonly ["Q", number, number, number, number];
type Shape = { path: Command[]; tone: number };
type Branch = { path: Command[]; width: number };
export type TreeGeometry = { foliage: Shape[]; branches: Branch[]; snow: Command[][] };
export type VegetationTree = {
  id: string; kind: TreeKind; variant: number; layer: number; worldX: number;
  height: number; width: number; tint: number; mature: boolean; geometry: TreeGeometry;
};
export type TreePalette = { crowns: string[]; highlight: string; trunk: string; snow: string };

const point = (x: number, y: number): Point => [x, y];
function polygon(points: Point[]): Command[] {
  return points.map(([x, y], i) => [i ? "L" : "M", x, y] as Command);
}
function lobe(x: number, y: number, rx: number, ry: number, random: () => number): Command[] {
  // Unequal shoulders and a slightly flattened underside avoid perfect ellipse crowns.
  const left = rx * (.8 + random() * .25), right = rx * (.8 + random() * .25);
  return [["M", x - left, y], ["Q", x - left, y - ry * .9, x - rx * .1, y - ry],
    ["Q", x + right * .7, y - ry * 1.04, x + right, y - ry * .12],
    ["Q", x + right * .85, y + ry * .65, x + rx * .1, y + ry * .62],
    ["Q", x - left * .75, y + ry * .8, x - left, y]];
}

function geometry(kind: TreeKind, variant: number, layer: number, random: () => number): TreeGeometry {
  const result: TreeGeometry = { foliage: [], branches: [], snow: [] };
  const lean = (random() - .5) * .16;
  const branch = (path: Command[], width = .035) => result.branches.push({ path, width });
  const crown = (path: Command[], tone = 0) => result.foliage.push({ path, tone });
  branch([["M", 0, .015], ["Q", lean * .2, -.35, lean, -.86]], kind === "bare" ? .028 : .045);

  if (kind === "cypress") {
    const left: Point[] = [], right: Point[] = [];
    const spread = .11 + random() * .045;
    for (let i = 1; i <= 8; i++) {
      const t = i / 9, y = -.99 + t * .88;
      const width = Math.sin(t * Math.PI) * spread;
      const cx = lean * (1 - t * .5);
      left.push(point(cx - width * (.8 + random() * .3), y));
      right.push(point(cx + width * (.8 + random() * .3), y + (random() - .5) * .035));
    }
    crown(polygon([point(lean, -.99), ...left, point(lean * .5, -.10), ...right.reverse()]));
    if (layer > 0) crown(polygon([point(lean, -.96), ...left.slice(1, 6), point(lean * .7, -.25)]), 1);
  } else if (kind === "pine") {
    const spread = variant === 0 ? .24 : variant === 1 ? .40 : .34;
    const count = layer === 0 ? 4 : 5 + variant;
    const crownBottom = variant === 2 ? .66 : .88;
    // Successive boughs overlap irregularly, with an open trunk on the open-pine variant.
    for (let i = count - 1; i >= 0; i--) {
      const t = i / (count - 1), top = -.99 + t * crownBottom * .73;
      const cx = lean * (1 - t * .6) + (random() - .5) * .035;
      const span = spread * (.15 + t * .85), drop = .16 + random() * .075;
      const left = span * (.73 + random() * .35), right = span * (.73 + random() * .35);
      const path = polygon([point(cx, top), point(cx - left * .42, top + drop * .48),
        point(cx - left * .34, top + drop * .57), point(cx - left, top + drop),
        point(cx - left * .40, top + drop * .94), point(cx + .01, top + drop * 1.06),
        point(cx + right * .44, top + drop * .93), point(cx + right, top + drop * .88),
        point(cx + right * .42, top + drop * .48)]);
      crown(path, i % 3 === 1 ? 1 : 0);
      if (i > 0 && i % 2 === 0) result.snow.push(polygon([
        point(cx - left * .77, top + drop * .86), point(cx - left * .42, top + drop * .49),
        point(cx - left * .33, top + drop * .60), point(cx - left * .57, top + drop * .90)]));
    }
  } else if (kind === "palm") {
    result.branches = [];
    const heads = variant === 2 && layer > 0 ? [point(lean, -.78), point(-.15, -.60)] : [point(lean, -.78)];
    for (const [cx, cy] of heads) {
      branch([["M", 0, .015], ["Q", cx - .13, cy * .45, cx, cy]], .037);
      const count = layer === 0 ? 5 : 7;
      for (let i = 0; i < count; i++) {
        const angle = Math.PI * (.09 + i / (count - 1) * .82) + (random() - .5) * .22;
        const length = .36 + random() * .22;
        const dx = Math.cos(angle) * length, dy = -Math.sin(angle) * length * .48;
        crown([["M", cx, cy], ["Q", cx + dx * .45, cy + dy - .14, cx + dx, cy + dy + .12],
          ["Q", cx + dx * .57, cy + dy - .015, cx, cy]], i % 3 === 0 ? 1 : 0);
      }
    }
  } else {
    const bare = kind === "bare", acacia = kind === "acacia", gum = kind === "eucalyptus";
    const count = bare ? (layer === 0 ? 4 : 7) : layer === 0 ? 3 : 5;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const cx = lean + (t - .5) * (acacia ? 1.05 : gum ? .73 : .62);
      const cy = acacia ? -.72 - Math.sin(t * Math.PI) * .11
        : -.59 - Math.sin(t * Math.PI) * .20 + (random() - .5) * .12;
      const forkY = -.34 - random() * .17;
      branch([["M", lean * .3, forkY], ["Q", cx * .6, cy + .16, cx, cy]], bare ? .016 : .023);
      if (bare) {
        branch([["M", cx * .62, cy + .16], ["Q", cx - .07, cy - .04, cx - .10, cy - .18]], .010);
        branch([["M", cx, cy], ["L", cx + .11, cy - .13]], .009);
      } else {
        const rx = acacia ? .21 + random() * .10 : gum ? .14 + random() * .07 : .19 + random() * .07;
        const ry = acacia ? .09 + random() * .035 : gum ? .12 + random() * .06 : .18 + random() * .055;
        crown(lobe(cx, cy, rx, ry, random), i % 3 === 0 ? 1 : 0);
        if (!acacia && !gum && i % 2 === 0) result.snow.push([
          ["M", cx - rx * .7, cy - ry * .48], ["Q", cx - rx * .35, cy - ry, cx + rx * .22, cy - ry * .83],
          ["L", cx + rx * .1, cy - ry * .70], ["Q", cx - rx * .25, cy - ry * .84, cx - rx * .7, cy - ry * .48]]);
      }
    }
  }
  // Normalize all geometry to one tree height, including control points, before caching it.
  const paths = [...result.foliage.map(s => s.path), ...result.branches.map(b => b.path), ...result.snow];
  let minY = -.1;
  for (const path of paths) for (const c of path) for (let i = 2; i < c.length; i += 2) minY = Math.min(minY, c[i] as number);
  for (const path of paths) for (let i = 0; i < path.length; i++) {
    const c = path[i], d = -minY;
    path[i] = c[0] === "Q" ? ["Q", c[1] / d, c[2] / d, c[3] / d, c[4] / d]
      : [c[0], c[1] / d, c[2] / d];
  }
  return result;
}

function geometryWidth(g: TreeGeometry): number {
  let min = 0, max = 0;
  for (const path of [...g.foliage.map(s => s.path), ...g.branches.map(b => b.path)]) {
    for (const c of path) for (let i = 1; i < c.length; i += 2) { min = Math.min(min, c[i] as number); max = Math.max(max, c[i] as number); }
  }
  return max - min + .05;
}

/** Bounded world-cell cache: geometry is generated only when a cell first enters view.
 * Coordinates are architectural units, independent of viewport scale or song time. */
export class Vegetation {
  private cells = new Map<string, readonly VegetationTree[]>();
  private profile: VegetationProfile = DEFAULT_VEGETATION;
  private profileSeed = 0;
  constructor(private readonly seed: number, profile = DEFAULT_VEGETATION) { this.setProfile(profile); }

  setProfile(profile: VegetationProfile): void {
    if (this.profile === profile && this.profileSeed) return;
    this.profile = profile;
    let hash = 2166136261;
    for (const char of JSON.stringify(profile)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    this.profileSeed = hash >>> 0;
    this.cells.clear();
  }

  *visibleTrees(layer: number, left: number, right: number): Iterable<VegetationTree> {
    const cellWidth = this.cellWidth(layer);
    for (let cell = Math.floor(left / cellWidth) - 1; cell <= Math.floor(right / cellWidth) + 1; cell++) {
      const key = `${layer}/${cell}`;
      let trees = this.cells.get(key);
      if (!trees) {
        trees = this.generateCell(layer, cell); this.cells.set(key, trees);
        if (this.cells.size > 96) this.cells.delete(this.cells.keys().next().value!);
      }
      for (const tree of trees) if (tree.worldX + tree.width > left && tree.worldX - tree.width < right) yield tree;
    }
  }

  private cellWidth(layer: number): number {
    // Wide-crowned savanna trees need more ground between groves, rather than smaller crowns.
    return CELL_WIDTHS[layer] * Math.max(1, .38 / this.profile.coverage);
  }

  private generateCell(layer: number, cell: number): readonly VegetationTree[] {
    const random = mulberry32(this.seed ^ this.profileSeed ^ Math.imul(cell, 73856093) ^ Math.imul(layer + 1, 19349663));
    const trees: VegetationTree[] = [], cellWidth = this.cellWidth(layer);
    const groveCount = this.profile.coverage > .45 ? 2 : 1;
    const slotWidth = cellWidth / groveCount;
    const totalWeight = this.profile.mix.reduce((sum, entry) => sum + entry.weight, 0);
    const makeTree = (id: string): VegetationTree => {
      let pick = random() * totalWeight;
      const kind = this.profile.mix.find(entry => (pick -= entry.weight) < 0)?.kind ?? "pine";
      const variant = Math.floor(random() * 3);
      const [min, max] = TREE_HEIGHT_RANGES[layer];
      const mature = layer === 2 && random() < .055;
      const height = VILLAGE_COTTAGE_HEIGHT * (mature ? 1.35 + random() * .25 : min + random() * (max - min));
      const g = geometry(kind, variant, layer, random);
      return { id, kind, variant, layer, worldX: 0, height, width: geometryWidth(g) * height,
        tint: Math.floor(random() * 3), mature, geometry: g };
    };
    for (let grove = 0; grove < groveCount; grove++) {
      const group: VegetationTree[] = [];
      const targetWidth = slotWidth * this.profile.coverage * (.88 + random() * .24);
      let fullWidth = 0;
      while (group.length < 6) {
        const tree = makeTree(`${layer}/${cell}/${grove}/${group.length}`);
        const previous = group[group.length - 1];
        tree.worldX = previous ? previous.worldX + (previous.width + tree.width) * .5 * (.70 + random() * .16) : tree.width * .5;
        const nextWidth = Math.max(fullWidth, tree.worldX + tree.width * .5);
        if (group.length >= 2 && Math.abs(nextWidth - targetWidth) > Math.abs(fullWidth - targetWidth)) break;
        group.push(tree);
        fullWidth = nextWidth;
        if (group.length >= 2 && fullWidth >= targetWidth) break;
      }
      const available = Math.max(0, slotWidth - fullWidth - 12);
      const start = cell * cellWidth + grove * slotWidth + 6 + random() * available;
      for (const tree of group) { tree.worldX += start; trees.push(tree); }
    }
    // An occasional sapling stands apart from a grove, without filling its clearing.
    if (random() < .20) {
      const isolated = makeTree(`${layer}/${cell}/isolated`);
      const factor = Math.max(TREE_HEIGHT_RANGES[layer][0] * VILLAGE_COTTAGE_HEIGHT / isolated.height, .75);
      isolated.height *= factor; isolated.width *= factor;
      isolated.mature = false;
      isolated.worldX = (cell + .92) * cellWidth;
      if (trees.every(tree => Math.abs(tree.worldX - isolated.worldX) > (tree.width + isolated.width) * .65)) trees.push(isolated);
    }
    return trees.sort((a, b) => a.worldX - b.worldX);
  }
}

function blend(a: string, b: string, t: number): string {
  const channels = (color: string) => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
  const ca = channels(a), cb = channels(b);
  return `#${ca.map((v, i) => Math.round(v + (cb[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}
export function vegetationPalettes(region: { sky: string; horizon: string; ground: string } | null): TreePalette[] {
  return [0, 1, 2].map(layer => {
    const crown = region ? blend(region.sky, region.ground, .42 + layer * .17) : ["#19394a", "#234852", "#2b5860"][layer];
    return { crowns: [blend(crown, "#102432", .08), crown, blend(crown, "#80978c", .055)],
      highlight: blend(crown, region?.horizon ?? "#7d9b9e", .13),
      trunk: blend(crown, "#14232c", .36), snow: blend(crown, "#b3cbd0", .42) };
  });
}

function trace(ctx: CanvasRenderingContext2D, path: Command[]): void {
  ctx.beginPath();
  for (const c of path) {
    if (c[0] === "Q") ctx.quadraticCurveTo(c[1], c[2], c[3], c[4]);
    else if (c[0] === "M") ctx.moveTo(c[1], c[2]);
    else ctx.lineTo(c[1], c[2]);
  }
}
// Geometry belongs to the bounded vegetation-cell cache. Weak keys release the
// compiled paths with their trees instead of retaining an ever-growing atlas.
const compiledPaths = new WeakMap<Command[], Path2D>();
function paintPath(ctx: CanvasRenderingContext2D, commands: Command[], stroke = false): void {
  if (typeof Path2D !== "undefined") {
    let path = compiledPaths.get(commands);
    if (!path) {
      path = new Path2D();
      for (const command of commands) {
        if (command[0] === "Q") path.quadraticCurveTo(command[1], command[2], command[3], command[4]);
        else if (command[0] === "M") path.moveTo(command[1], command[2]);
        else path.lineTo(command[1], command[2]);
      }
      if (!stroke) path.closePath();
      compiledPaths.set(commands, path);
    }
    if (stroke) ctx.stroke(path); else ctx.fill(path);
    return;
  }
  trace(ctx, commands);
  if (stroke) ctx.stroke(); else { ctx.closePath(); ctx.fill(); }
}
export function drawVegetationTree(ctx: CanvasRenderingContext2D, tree: VegetationTree,
  x: number, y: number, scale: number, palette: TreePalette, snow: boolean): void {
  ctx.save(); ctx.translate(x, y); ctx.scale(tree.height * scale, tree.height * scale);
  ctx.strokeStyle = palette.trunk; ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (const branch of tree.geometry.branches) { ctx.lineWidth = branch.width; paintPath(ctx, branch.path, true); }
  for (const shape of tree.geometry.foliage) {
    ctx.fillStyle = shape.tone && tree.layer > 0 ? palette.highlight : palette.crowns[tree.tint];
    paintPath(ctx, shape.path);
  }
  if (snow && tree.layer > 0 && (tree.kind === "pine" || tree.kind === "round" || tree.kind === "bare")) {
    ctx.fillStyle = palette.snow;
    for (const path of tree.geometry.snow) paintPath(ctx, path);
  }
  ctx.restore();
}

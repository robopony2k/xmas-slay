/** Original, deliberately simplified Canvas artwork. These are regional vignettes,
 * not a geographic reconstruction of a single continuous city. */
export type LandmarkKind = "southern-alps" | "sydney" | "tokyo-fuji" | "singapore"
  | "taj-mahal" | "beirut" | "cape-town" | "kilimanjaro" | "kyiv" | "acropolis"
  | "brandenburg" | "alps" | "paris" | "london" | "lagos" | "mount-cameroon"
  | "rio" | "buenos-aires" | "quito" | "machu-picchu" | "mexico-city" | "panama"
  | "manhattan" | "rockies";
export type LandmarkProfile = { readonly id: string; readonly groups: readonly [LandmarkKind, LandmarkKind] };
export const LANDMARK_PARALLAX = .02;
export const LANDMARK_SPAN = 1560;
const profile = (id: string, ...groups: [LandmarkKind, LandmarkKind]): LandmarkProfile => ({ id, groups });
export const REGIONAL_LANDMARKS: Readonly<Record<string, LandmarkProfile>> = {
  "oceania": profile("oceania", "southern-alps", "sydney"),
  "east-asia": profile("east-asia", "tokyo-fuji", "singapore"),
  "south-west-asia": profile("south-west-asia", "taj-mahal", "beirut"),
  "east-south-africa": profile("east-south-africa", "cape-town", "kilimanjaro"),
  "eastern-europe": profile("eastern-europe", "kyiv", "acropolis"),
  "central-north-europe": profile("central-north-europe", "brandenburg", "alps"),
  "western-europe": profile("western-europe", "paris", "london"),
  "west-central-africa": profile("west-central-africa", "lagos", "mount-cameroon"),
  "eastern-south-america": profile("eastern-south-america", "rio", "buenos-aires"),
  "andean-south-america": profile("andean-south-america", "quito", "machu-picchu"),
  "central-america-caribbean": profile("central-america-caribbean", "mexico-city", "panama"),
  "north-america": profile("north-america", "manhattan", "rockies"),
};

export const LANDMARK_NAMES: Readonly<Record<LandmarkKind, string>> = {
  "southern-alps": "New Zealand alpine peaks", sydney: "Sydney harbour",
  "tokyo-fuji": "Tokyo & Mount Fuji", singapore: "Singapore",
  "taj-mahal": "Taj Mahal", beirut: "Beirut", "cape-town": "Cape Town & Table Mountain",
  kilimanjaro: "Kilimanjaro", kyiv: "Kyiv domes", acropolis: "Athens Acropolis",
  brandenburg: "Brandenburg Gate", alps: "Alpine peaks", paris: "Paris & Eiffel Tower",
  london: "London & Westminster", lagos: "Lagos National Theatre", "mount-cameroon": "Mount Cameroon",
  rio: "Rio mountain skyline", "buenos-aires": "Buenos Aires Obelisk", quito: "Quito & volcanic peaks",
  "machu-picchu": "Machu Picchu ridge", "mexico-city": "Mexico City & volcanoes",
  panama: "Panama City", manhattan: "Manhattan", rockies: "Canadian Rockies",
};

export type LandmarkPlacement = { id: string; kind: LandmarkKind; x: number; y: number; scale: number };
// The distance from the hill line follows the art scale, not screen height:
// a tall portrait viewport must not bury a phone-sized skyline behind its hills.
const baseline = (h: number, scale: number) => h * .63 + 25 * scale;
/** World coordinates are never wrapped. Only complete, offscreen copies are culled. */
export function landmarkPlacements(profile: LandmarkProfile, w: number, h: number, scroll: number): LandmarkPlacement[] {
  const scale = Math.min(w / 1100, h / 600), span = LANDMARK_SPAN * scale;
  const offset = scroll * LANDMARK_PARALLAX, margin = 340 * scale;
  const first = Math.floor((offset - margin) / span) - 1;
  const last = Math.ceil((offset + w + margin) / span);
  const result: LandmarkPlacement[] = [];
  for (let tile = first; tile <= last; tile++) for (let i = 0; i < 2; i++) {
    const x = (tile * LANDMARK_SPAN + 340 + i * 780) * scale - offset;
    if (x + margin >= 0 && x - margin <= w) result.push({
      id: `${profile.id}/${tile}/${i}`, kind: profile.groups[i], x, y: baseline(h, scale), scale,
    });
  }
  return result;
}

type Palette = { silhouette: string; face: string; snow: string; light: string };
function mix(a: string, b: string, amount: number): string {
  const rgb = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `rgb(${[0, 1, 2].map(i => Math.round(rgb(a, i) * (1 - amount) + rgb(b, i) * amount)).join(",")})`;
}
export function landmarkPalette(sky: string, horizon: string): Palette {
  return { silhouette: mix(sky, horizon, .34), face: mix(sky, horizon, .46),
    snow: mix(horizon, "#c1ced1", .22), light: mix(horizon, "#d8ba87", .30) };
}

type Point = readonly [number, number];
function polygon(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath(); points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath(); ctx.fill();
}
function line(ctx: CanvasRenderingContext2D, points: readonly Point[], width = 2): void {
  ctx.lineWidth = width; ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
}
function ridge(ctx: CanvasRenderingContext2D, peaks: readonly Point[], p: Palette, snow: readonly (readonly Point[])[] = []): void {
  polygon(ctx, [[-330, 45], ...peaks, [330, 45]]);
  ctx.fillStyle = p.face;
  for (let i = 1; i < peaks.length - 1; i += 2) {
    const [x, y] = peaks[i]; polygon(ctx, [[x, y], [Math.min(330, x + 42), 18], [Math.min(330, x + 100), 25]]);
  }
  ctx.fillStyle = p.snow; for (const cap of snow) polygon(ctx, cap);
  ctx.fillStyle = p.silhouette;
}
type Block = readonly [number, number, number];
function buildings(ctx: CanvasRenderingContext2D, blocks: readonly Block[], p: Palette): void {
  for (const [x, w, h] of blocks) {
    ctx.fillStyle = p.silhouette; ctx.fillRect(x, -h, w, h + 35);
    ctx.fillStyle = p.light;
    // Sparse fixed lights avoid flicker and bright window grids.
    for (let row = 14; row < h - 12; row += 23) {
      if ((row + x) % 3 === 0) ctx.fillRect(x + w * .35, -row, 2, 2);
    }
  }
  ctx.fillStyle = p.silhouette;
}
function dome(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath(); ctx.moveTo(x - r, y);
  ctx.bezierCurveTo(x - r * 1.3, y - r, x - r * .25, y - r, x, y - r * 1.8);
  ctx.bezierCurveTo(x + r * .25, y - r, x + r * 1.3, y - r, x + r, y);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(x - 1, y - r * 2.1, 2, r * .5);
}
function tower(ctx: CanvasRenderingContext2D, x: number, h: number, width = 12): void {
  ctx.fillRect(x - width / 2, -h, width, h + 12);
  polygon(ctx, [[x - width * .7, -h], [x, -h - 19], [x + width * .7, -h]]);
}

/** Local art fits inside x = +/-330, y = -245..45, with foundations hidden by terrain. */
export function drawLandmark(ctx: CanvasRenderingContext2D, kind: LandmarkKind, p: Palette): void {
  ctx.save(); ctx.fillStyle = p.silhouette; ctx.strokeStyle = p.silhouette;
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  switch (kind) {
    case "southern-alps":
      ridge(ctx, [[-330, 8], [-241, -81], [-210, -57], [-133, -194], [-101, -144], [-52, -230],
        [1, -157], [54, -179], [105, -106], [154, -143], [237, -47], [330, 15]], p,
      [[[-151, -161], [-133, -194], [-111, -160], [-130, -168]],
        [[-77, -192], [-52, -230], [-22, -185], [-49, -201], [-59, -188]]]); break;
    case "sydney": {
      buildings(ctx, [[-294, 22, 56], [-263, 24, 82], [-230, 18, 62], [-202, 23, 101]], p);
      // Harbour Bridge arch and hangers, followed by the Opera House's separate shells.
      ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(-183, -25);
      ctx.bezierCurveTo(-155, -154, -43, -154, -10, -25); ctx.stroke();
      line(ctx, [[-192, -30], [0, -30]], 6);
      for (let i = 0; i < 8; i++) { const x = -171 + i * 21;
        line(ctx, [[x, -30], [x, -47 - Math.sin((i + .6) / 8 * Math.PI) * 71]], 2); }
      ctx.fillRect(-193, -75, 15, 110); ctx.fillRect(-12, -75, 15, 110);
      ctx.fillRect(29, -15, 257, 50);
      for (const [x, w, h] of [[35, 80, 89], [91, 113, 137], [172, 104, 93]]) {
        ctx.beginPath(); ctx.moveTo(x, -15); ctx.quadraticCurveTo(x + w * .18, -h * .6, x + w * .26, -h);
        ctx.quadraticCurveTo(x + w * .79, -h * .89, x + w, -15); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = p.face; line(ctx, [[x + w * .26, -h + 5], [x + w * .63, -19]], 2);
      }
      break;
    }
    case "tokyo-fuji":
      ridge(ctx, [[-330, 12], [-245, -55], [-155, -201], [-123, -206], [-30, -60], [115, 15], [330, 25]], p,
        [[[-181, -160], [-155, -201], [-123, -206], [-92, -160], [-118, -174], [-139, -165], [-157, -177]]]);
      buildings(ctx, [[-39, 29, 59], [-3, 25, 82], [30, 31, 113], [74, 33, 76], [178, 30, 120], [222, 34, 95], [268, 23, 67]], p);
      polygon(ctx, [[108, 20], [131, -115], [139, -185], [147, -115], [175, 20], [157, 20], [139, -94], [125, 20]]);
      ctx.fillRect(137, -215, 3, 40); ctx.fillRect(123, -120, 34, 6); ctx.fillRect(115, -65, 50, 7); break;
    case "singapore":
      buildings(ctx, [[-285, 25, 82], [-249, 28, 140], [-210, 34, 109], [-164, 23, 175], [-126, 27, 124],
        [-73, 23, 159], [-15, 23, 165], [43, 23, 172], [229, 26, 103]], p);
      ctx.beginPath(); ctx.moveTo(-97, -169); ctx.quadraticCurveTo(-9, -155, 91, -190);
      ctx.lineTo(75, -167); ctx.quadraticCurveTo(-20, -143, -88, -157); ctx.closePath(); ctx.fill();
      for (const [x, h] of [[136, 75], [180, 102]]) {
        ctx.fillRect(x - 3, -h, 6, h + 12);
        polygon(ctx, [[x - 25, -h - 21], [x - 16, -h - 1], [x, -h + 10], [x + 17, -h - 1], [x + 26, -h - 21], [x, -h - 10]]);
      } break;
    case "taj-mahal":
      ctx.fillRect(-168, -15, 336, 50); ctx.fillRect(-71, -88, 142, 80);
      ctx.fillRect(-39, -119, 78, 35); dome(ctx, 0, -119, 39);
      for (const x of [-61, 61]) { ctx.fillRect(x - 14, -104, 28, 22); dome(ctx, x, -104, 14); }
      for (const x of [-146, -111, 111, 146]) {
        ctx.fillRect(x - 5, -135, 10, 128); ctx.fillRect(x - 8, -100, 16, 4);
        ctx.fillRect(x - 7, -137, 14, 5); dome(ctx, x, -137, 7);
      }
      ctx.fillStyle = p.face; ctx.beginPath(); ctx.moveTo(-14, -17); ctx.lineTo(-14, -57);
      ctx.quadraticCurveTo(-14, -76, 0, -82); ctx.quadraticCurveTo(14, -76, 14, -57);
      ctx.lineTo(14, -17); ctx.closePath(); ctx.fill(); break;
    case "beirut":
      buildings(ctx, [[-289, 32, 70], [-245, 38, 95], [-194, 31, 84], [-152, 22, 116], [-119, 30, 65],
        [37, 28, 96], [78, 33, 76], [124, 31, 145], [169, 23, 163], [207, 33, 107], [252, 29, 73]], p);
      ctx.fillRect(-77, -62, 100, 90); dome(ctx, -28, -65, 28);
      tower(ctx, -88, 131, 7); tower(ctx, 31, 139, 7); break;
    case "cape-town":
      ridge(ctx, [[-330, 15], [-252, -44], [-208, -150], [-187, -158], [-64, -158], [-39, -154],
        [15, -150], [48, -88], [113, -59], [168, -118], [222, -49], [330, 19]], p);
      buildings(ctx, [[-234, 22, 42], [-197, 19, 61], [-165, 27, 55], [-122, 20, 77], [-88, 28, 63],
        [-47, 22, 87], [-10, 30, 49], [32, 18, 63], [65, 31, 45]], p); break;
    case "kilimanjaro":
      ridge(ctx, [[-330, 20], [-254, -32], [-178, -86], [-102, -159], [-59, -191], [19, -194],
        [68, -178], [102, -136], [172, -86], [258, -18], [330, 20]], p,
        [[[-121, -141], [-102, -159], [-59, -191], [19, -194], [68, -178], [90, -151],
          [46, -159], [12, -146], [-19, -159], [-48, -145], [-83, -154]]]); break;
    case "kyiv":
      ctx.fillRect(-126, -65, 252, 100); ctx.fillRect(-39, -139, 78, 100);
      for (const [x, h, r] of [[-108, 96, 17], [-65, 130, 20], [0, 170, 27], [65, 130, 20], [108, 96, 17]]) {
        ctx.fillRect(x - r * .7, -h, r * 1.4, h - 30); dome(ctx, x, -h, r);
        line(ctx, [[x, -h - r * 2.5], [x, -h - r * 1.7]], 2);
        line(ctx, [[x - 5, -h - r * 2.2], [x + 5, -h - r * 2.2]], 2);
      } break;
    case "acropolis":
      ridge(ctx, [[-330, 20], [-214, -18], [-140, -57], [-117, -74], [124, -74], [188, -39], [330, 23]], p);
      ctx.fillRect(-112, -91, 224, 9); ctx.fillRect(-102, -146, 204, 10);
      for (let x = -96; x <= 96; x += 27) ctx.fillRect(x, -140, 10, 50);
      polygon(ctx, [[-119, -145], [0, -180], [119, -145]]); break;
    case "brandenburg":
      ctx.fillRect(-149, -17, 298, 50); ctx.fillRect(-156, -126, 312, 19);
      ctx.fillRect(-139, -145, 278, 20);
      for (const x of [-131, -83, -35, 25, 73, 121]) { ctx.fillRect(x, -110, 12, 95); ctx.fillRect(x - 4, -112, 20, 7); }
      ctx.fillRect(-34, -157, 68, 12);
      for (const x of [-22, -9, 9, 22]) { ctx.fillRect(x - 3, -178, 6, 23); ctx.fillRect(x - 3, -182, 11, 7); }
      polygon(ctx, [[-5, -157], [-4, -191], [0, -203], [5, -191], [7, -157]]); break;
    case "alps":
      ridge(ctx, [[-330, 20], [-260, -58], [-210, -135], [-170, -98], [-102, -223], [-54, -160],
        [9, -204], [58, -133], [117, -173], [170, -93], [216, -118], [330, 23]], p,
        [[[-131, -172], [-102, -223], [-68, -180], [-94, -191], [-104, -178]],
          [[-15, -173], [9, -204], [31, -172], [7, -182]]]); break;
    case "paris":
      buildings(ctx, [[-280, 33, 49], [-234, 42, 58], [-182, 33, 68], [-137, 30, 45],
        [103, 41, 61], [155, 30, 73], [196, 42, 55], [250, 31, 46]], p);
      ctx.beginPath(); ctx.moveTo(-86, 20); ctx.lineTo(-27, -117); ctx.lineTo(-10, -188);
      ctx.lineTo(-2, -227); ctx.lineTo(3, -227); ctx.lineTo(11, -188); ctx.lineTo(28, -117); ctx.lineTo(87, 20);
      ctx.lineTo(57, 20); ctx.quadraticCurveTo(0, -91, -56, 20); ctx.closePath(); ctx.fill();
      ctx.fillRect(-40, -99, 81, 7); ctx.fillRect(-18, -164, 37, 5);
      ctx.strokeStyle = p.face; line(ctx, [[-29, -113], [18, -164], [-17, -164], [30, -113]], 1.5); break;
    case "london":
      ctx.fillRect(-223, -65, 388, 100);
      for (let x = -219; x < 160; x += 23) { ctx.fillRect(x, -75, 9, 12); }
      tower(ctx, -211, 127, 26); tower(ctx, -165, 127, 26);
      ctx.fillRect(113, -177, 33, 185); polygon(ctx, [[108, -177], [129, -215], [151, -177]]);
      ctx.fillRect(127, -229, 4, 19); ctx.fillRect(108, -146, 43, 7);
      ctx.fillStyle = p.light; ctx.beginPath(); ctx.arc(129, -160, 8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = p.silhouette; line(ctx, [[129, -166], [129, -160], [133, -158]], 1.5); break;
    case "lagos":
      ctx.fillRect(-158, -69, 316, 91);
      ctx.beginPath(); ctx.moveTo(-181, -113); ctx.bezierCurveTo(-150, -149, -82, -76, 0, -93);
      ctx.bezierCurveTo(82, -76, 150, -149, 181, -113); ctx.lineTo(158, -66);
      ctx.quadraticCurveTo(0, -42, -158, -66); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = p.face;
      for (let x = -144; x <= 144; x += 24) line(ctx, [[x, -59], [x, -6]], 2);
      ctx.fillStyle = p.face; ctx.fillRect(-175, -3, 350, 7); break;
    case "mount-cameroon":
      ridge(ctx, [[-330, 23], [-239, -28], [-176, -83], [-102, -144], [-55, -202], [-20, -216],
        [8, -188], [47, -172], [81, -115], [154, -74], [231, -16], [330, 25]], p); break;
    case "rio":
      ctx.beginPath(); ctx.moveTo(-325, 30); ctx.bezierCurveTo(-260, 25, -243, -67, -223, -119);
      ctx.bezierCurveTo(-214, -155, -171, -156, -155, -117); ctx.bezierCurveTo(-137, -76, -150, -20, -67, 12);
      ctx.lineTo(330, 35); ctx.closePath(); ctx.fill();
      ridge(ctx, [[-50, 22], [12, -40], [51, -81], [92, -145], [115, -154], [151, -125], [194, -47], [330, 25]], p);
      ctx.fillRect(104, -189, 6, 40); ctx.fillRect(84, -185, 46, 5);
      ctx.beginPath(); ctx.arc(107, -195, 5, 0, Math.PI * 2); ctx.fill();
      buildings(ctx, [[-94, 22, 29], [-62, 18, 46], [-35, 25, 37], [226, 25, 45], [261, 22, 36]], p); break;
    case "buenos-aires":
      buildings(ctx, [[-276, 35, 59], [-227, 28, 84], [-188, 30, 72], [-146, 38, 93], [-96, 23, 62],
        [76, 33, 67], [121, 28, 90], [160, 35, 74], [207, 27, 105], [248, 30, 62]], p);
      polygon(ctx, [[-12, 24], [-10, -197], [0, -219], [10, -197], [12, 24]]);
      ctx.fillStyle = p.face; polygon(ctx, [[0, -219], [10, -197], [12, 24], [0, 24]]); break;
    case "quito":
      ridge(ctx, [[-330, 20], [-243, -42], [-161, -147], [-133, -171], [-103, -132], [-68, -183],
        [-40, -198], [15, -134], [61, -87], [111, -106], [191, -35], [330, 25]], p);
      buildings(ctx, [[-198, 25, 31], [-161, 33, 47], [-115, 28, 38], [-73, 21, 56], [-38, 28, 43], [121, 29, 53], [162, 32, 39]], p);
      tower(ctx, 42, 103, 13); tower(ctx, 90, 103, 13); ctx.fillRect(46, -57, 40, 83); break;
    case "machu-picchu":
      ridge(ctx, [[-330, 20], [-253, -41], [-190, -86], [-145, -52], [-72, -92], [-22, -144],
        [14, -228], [35, -234], [73, -187], [92, -104], [141, -73], [201, -27], [330, 24]], p);
      ctx.strokeStyle = p.face;
      for (let i = 0; i < 5; i++) line(ctx, [[-200 + i * 13, -18 - i * 11], [-72 + i * 21, -24 - i * 12], [7 + i * 9, -6 - i * 12]], 3);
      for (const [x, y] of [[-124, -67], [-85, -59], [-38, -48]]) {
        ctx.fillRect(x, y, 23, 16); polygon(ctx, [[x - 2, y], [x + 12, y - 12], [x + 26, y]]);
      } break;
    case "mexico-city":
      ridge(ctx, [[-330, 25], [-237, -35], [-183, -143], [-146, -207], [-126, -202], [-61, -99],
        [12, -61], [71, -112], [119, -142], [149, -127], [174, -144], [227, -55], [330, 20]], p,
        [[[-174, -159], [-146, -207], [-126, -202], [-99, -154], [-125, -165], [-148, -158]]]);
      buildings(ctx, [[-226, 24, 33], [-190, 21, 47], [-156, 30, 39], [-112, 22, 56], [-76, 25, 42], [52, 28, 50], [98, 24, 37]], p);
      tower(ctx, -24, 90, 13); tower(ctx, 22, 90, 13); ctx.fillRect(-21, -52, 43, 80); break;
    case "panama":
      buildings(ctx, [[-285, 23, 85], [-252, 27, 119], [-215, 24, 154], [-179, 32, 109], [-137, 24, 181],
        [-101, 29, 125], [27, 27, 151], [71, 32, 104], [208, 27, 120], [247, 29, 78]], p);
      polygon(ctx, [[-62, 25], [-63, -45], [-36, -91], [-60, -129], [-40, -187], [-19, -192], [-36, -132], [-12, -91], [-40, -40], [-33, 25]]);
      polygon(ctx, [[125, 25], [125, -172], [151, -214], [187, -76], [180, 25]]);
      ctx.strokeStyle = p.face; line(ctx, [[151, -203], [151, 13]], 2); break;
    case "manhattan":
      buildings(ctx, [[-292, 30, 80], [-250, 35, 119], [-206, 24, 98], [-170, 30, 153], [-127, 29, 117],
        [-84, 33, 87], [16, 32, 99], [62, 25, 136], [100, 32, 108], [198, 27, 147], [237, 32, 112], [280, 22, 78]], p);
      ctx.fillRect(-38, -141, 39, 169); ctx.fillRect(-33, -163, 29, 24); ctx.fillRect(-26, -182, 15, 21);
      ctx.fillRect(-20, -222, 3, 42);
      polygon(ctx, [[145, 27], [137, -164], [149, -192], [164, -192], [178, -164], [172, 27]]);
      ctx.fillRect(155, -235, 2, 44); break;
    case "rockies":
      ridge(ctx, [[-330, 25], [-254, -71], [-218, -60], [-157, -194], [-112, -151], [-65, -219],
        [-24, -173], [31, -199], [68, -131], [125, -178], [172, -103], [217, -121], [330, 24]], p,
        [[[-185, -146], [-157, -194], [-131, -170], [-151, -172], [-162, -155]],
          [[-94, -177], [-65, -219], [-36, -185], [-60, -196], [-69, -181]],
          [[3, -171], [31, -199], [48, -166], [28, -177]]]); break;
  }
  ctx.restore();
}

export function drawLandmarks(ctx: CanvasRenderingContext2D, profile: LandmarkProfile | undefined,
  w: number, h: number, scroll: number, sky: string, horizon: string, opacity = 1): void {
  if (!profile || opacity <= 0) return;
  const p = landmarkPalette(sky, horizon), scale = Math.min(w / 1100, h / 600);
  ctx.save(); ctx.globalAlpha *= opacity;
  // A periodic low ridge joins the vignettes and buries their foundations. Its
  // period matches the art strip, so crossing a tile edge cannot reveal a seam.
  ctx.fillStyle = p.silhouette; ctx.beginPath(); ctx.moveTo(0, h);
  for (let x = 0; x <= w + 8; x += 8) {
    const phase = (x + scroll * LANDMARK_PARALLAX) / (LANDMARK_SPAN * scale) * Math.PI * 2;
    ctx.lineTo(x, baseline(h, scale) + (Math.sin(phase) * 7 + Math.sin(phase * 3) * 3) * scale);
  }
  ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  for (const placement of landmarkPlacements(profile, w, h, scroll)) {
    ctx.save(); ctx.translate(placement.x, placement.y); ctx.scale(placement.scale, placement.scale);
    drawLandmark(ctx, placement.kind, p); ctx.restore();
  }
  ctx.restore();
}

import { readFile, writeFile } from 'node:fs/promises';

// Natural Earth's 1:110m land is already generalised for small-scale world maps.
// Use exactly the same lon/lat projection as world-view.ts's route markers.
const source = JSON.parse(await readFile(new URL('../sources/maps/ne_110m_land.geojson', import.meta.url), 'utf8'));
const project = ([longitude, latitude]) => [
  ((longitude + 180) / 360 * 960).toFixed(2),
  ((90 - latitude) / 180 * 440).toFixed(2),
].join(',');
const polygons = source.features.flatMap(feature => feature.geometry.type === 'Polygon'
  ? [feature.geometry.coordinates] : feature.geometry.coordinates);
// The route never visits Antarctica; leave the bottom margin for the route caption.
const paths = polygons.filter(rings => rings[0].some(([, latitude]) => latitude > -60))
  .map(rings => `<path d="${rings.map(ring => `M${ring.map(project).join('L')}Z`).join('')}"/>`);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 440">
<title>World land outlines</title>
<desc>Natural Earth 1:110m land, public domain. Equirectangular projection; Antarctica omitted. Source and licence: https://www.naturalearthdata.com/about/terms-of-use/</desc>
<g fill="#49756d" fill-rule="evenodd" stroke="#9cc1a6" stroke-width="0.7" stroke-opacity="0.3" stroke-linejoin="round">
${paths.join('\n')}
</g>
</svg>
`;
const target = new URL('../public/maps/world-land.svg', import.meta.url);
if (process.argv.includes('--check')) {
  if (await readFile(target, 'utf8') !== svg) throw new Error('Run node scripts/build-world-map.mjs to refresh the map.');
} else await writeFile(target, svg);
console.log(`Natural Earth world map: ${paths.length} land polygons, ${Buffer.byteLength(svg)} bytes.`);

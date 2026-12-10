# World map provenance

The campaign uses **Natural Earth 1:110m land** outlines, including major
islands. Natural Earth states that its raster and vector map data are in the
public domain and may be modified and distributed, including commercially.

- Dataset: https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-land/
- Terms: https://www.naturalearthdata.com/about/terms-of-use/
- Source download: https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_land.geojson
- Retrieved: 9 December 2026
- Source SHA-256: `9e0729ee253ca7d7a5c4ae9395fb1902264c5377c52e224d13dd85010e2835d9`

The downloaded GeoJSON is retained unchanged as `ne_110m_land.geojson`.
`scripts/build-world-map.mjs` exports `public/maps/world-land.svg` with the same
equirectangular coordinates as the chapter markers: longitude -180 to 180 maps
to x=0 to 960, and latitude 90 to -90 maps to y=0 to 440. Antarctica is omitted
to leave a clear lower margin; polygon rings and major islands are preserved.
Coordinates are rounded to hundredths of an SVG unit. There are no invented
coastlines, country boundaries, scripts or external references in the SVG.

Regenerate offline with `node scripts/build-world-map.mjs`, or verify the
committed output with `node scripts/build-world-map.mjs --check`.

The departure, travel and results maps all share this bundled SVG; no runtime
request to an external map service is made. Made with Natural Earth.

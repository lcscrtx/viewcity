// Gera src/data/bairros-jp.json a partir de um export do Overpass (OSM, admin_level=10).
// Uso: node scripts/build-bairros.cjs <overpass.json> src/data/limite-jp.json src/data/bairros-jp.json
const fs = require('fs');
const [,, inFile, limFile, outFile] = process.argv;
const osm = JSON.parse(fs.readFileSync(inFile, 'utf8'));
const lim = JSON.parse(fs.readFileSync(limFile, 'utf8')).features[0].geometry.coordinates[0];
const inPoly = (x, y, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
const key = (p) => p[0].toFixed(7) + ',' + p[1].toFixed(7);
function rings(ways) {
  const segs = ways.map((w) => w.map((g) => [g.lon, g.lat]));
  const out = [];
  while (segs.length) {
    let ring = segs.shift();
    let guard = 0;
    while (key(ring[0]) !== key(ring[ring.length - 1]) && guard++ < 1000) {
      const end = key(ring[ring.length - 1]);
      const i = segs.findIndex((s) => key(s[0]) === end || key(s[s.length - 1]) === end);
      if (i < 0) break;
      let s = segs.splice(i, 1)[0];
      if (key(s[0]) !== end) s = s.reverse();
      ring = ring.concat(s.slice(1));
    }
    if (ring.length > 3) out.push(ring);
  }
  return out;
}
const area = (r) => { let a = 0; for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return Math.abs(a / 2); };
const centroid = (r) => { let x = 0, y = 0; for (const p of r) { x += p[0]; y += p[1]; } return [x / r.length, y / r.length]; };
const feats = [];
for (const e of osm.elements) {
  const outer = e.members.filter((m) => m.type === 'way' && (m.role === 'outer' || m.role === '') && m.geometry).map((m) => m.geometry);
  const rs = rings(outer).sort((a, b) => area(b) - area(a));
  if (!rs.length) continue;
  // dentro do município = pelo menos metade dos vértices dentro do limite do IBGE
  // (o centróide falha em bairros de orla, como Cabo Branco, onde ele cai no mar)
  const share = rs[0].filter(([x, y]) => inPoly(x, y, lim)).length / rs[0].length;
  if (share < 0.5) continue;
  const round = (r) => r.map(([x, y]) => [+x.toFixed(5), +y.toFixed(5)]);
  feats.push({ type: 'Feature', properties: { name: e.tags.name, osm: e.id }, geometry: rs.length === 1 ? { type: 'Polygon', coordinates: [round(rs[0])] } : { type: 'MultiPolygon', coordinates: rs.map((r) => [round(r)]) } });
}
feats.sort((a, b) => a.properties.name.localeCompare(b.properties.name, 'pt'));
fs.writeFileSync(outFile, JSON.stringify({ type: 'FeatureCollection', attribution: '© OpenStreetMap contributors (ODbL)', features: feats }));
console.log(feats.length, 'bairros:', feats.map((f) => f.properties.name).join(', '));

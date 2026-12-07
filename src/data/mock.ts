// Dados simulados. Substituir por chamadas à API da prefeitura.
import { CITY } from '../config/city';
import bairrosGeo from './bairros-jp.json';

export type Category = 'obras' | 'saude' | 'educacao' | 'zeladoria' | 'seguranca';
export type LngLat = [number, number];

export interface Poi {
  id: string;
  category: Category;
  name: string;
  status: string;
  lng: number;
  lat: number;
  regionId: string;
  /** 0..1 — andamento de obra, ocupação de unidade etc. */
  level: number;
  severity: 'baixa' | 'media' | 'alta';
  minutesAgo: number;
  facts: [string, string][];
}

export interface Region {
  id: string;
  name: string;
  center: LngLat;
  /** anel externo principal (para recortes e destaque) */
  polygon: LngLat[];
  /** todos os anéis externos (bairros com partes separadas) */
  rings: LngLat[][];
  areaKm2: number;
  population: number;
  /** 0..1 — intensidade de demandas */
  demand: number;
  openTickets: number;
  satisfaction: number;
  works: number;
  avgResponseH: number;
}

export const CATEGORY_META: Record<Category, { label: string; color: string; plural: string }> = {
  // hex dos tokens Hexagon (o mapa não lê variável CSS): brand-orange, warning-fill, danger, brand-cyan, brand-royal
  zeladoria: { label: 'Zeladoria', plural: 'Ocorrências', color: '#f15928' },
  obras: { label: 'Obras', plural: 'Obras', color: '#f7b32b' },
  saude: { label: 'Saúde', plural: 'Unidades de saúde', color: '#c62a2a' },
  educacao: { label: 'Educação', plural: 'Escolas', color: '#30d1ff' },
  seguranca: { label: 'Segurança', plural: 'Câmeras / Guarda', color: '#1f299c' },
};

// ---------- utilidades ----------
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261207);
const pick = <T,>(arr: T[]) => arr[Math.floor(rng() * arr.length)];

const KM_LAT = 110.574;
const KM_LNG = 111.32 * Math.cos((CITY.center[1] * Math.PI) / 180);
const toLngLat = (xKm: number, yKm: number): LngLat => [
  CITY.center[0] + xKm / KM_LNG,
  CITY.center[1] + yKm / KM_LAT,
];
const toKm = (lng: number, lat: number) => [
  (lng - CITY.center[0]) * KM_LNG,
  (lat - CITY.center[1]) * KM_LAT,
];

// campo contínuo de "pressão de demanda" (soma de gaussianas)
const hotspots = Array.from({ length: 6 }, () => ({
  x: (rng() - 0.5) * CITY.radiusKm * 1.6,
  y: (rng() - 0.5) * CITY.radiusKm * 1.6,
  s: 0.8 + rng() * 1.4,
  w: 0.5 + rng() * 0.6,
}));
function demandAt(x: number, y: number) {
  let v = 0.08;
  for (const h of hotspots) v += h.w * Math.exp(-((x - h.x) ** 2 + (y - h.y) ** 2) / (2 * h.s * h.s));
  return Math.min(1, v);
}

// ---------- bairros (limites reais do OpenStreetMap) ----------
type BairroGeo = { properties: { name: string }; geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown } };

export function inRing(lng: number, lat: number, ring: LngLat[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const ringAreaKm2 = (r: LngLat[]) => {
  let a = 0;
  for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return Math.abs(a / 2) * KM_LNG * KM_LAT;
};
const bbox = (r: LngLat[]) => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of r) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
};
/** ponto aleatório dentro do anel */
function pointIn(r: LngLat[]): LngLat {
  const [x0, y0, x1, y1] = bbox(r);
  for (let i = 0; i < 300; i++) {
    const p: LngLat = [x0 + rng() * (x1 - x0), y0 + rng() * (y1 - y0)];
    if (inRing(p[0], p[1], r)) return p;
  }
  return r[0];
}
/** ponto "central" que cai dentro do bairro (centróide, ou o ponto interno mais próximo dele) */
function labelPoint(r: LngLat[]): LngLat {
  let x = 0, y = 0;
  for (const p of r) { x += p[0]; y += p[1]; }
  const c: LngLat = [x / r.length, y / r.length];
  if (inRing(c[0], c[1], r)) return c;
  let best = r[0], bd = Infinity;
  for (let i = 0; i < 80; i++) {
    const p = pointIn(r);
    const d = Math.hypot(p[0] - c[0], p[1] - c[1]);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

const LOW_POP = ['Mata do Buraquinho', 'Distrito Industrial', 'Barra de Gramame', 'Mussuré', 'Mumbaba'];

export const regions: Region[] = (bairrosGeo as unknown as { features: BairroGeo[] }).features.map((f, n) => {
  const rings: LngLat[][] =
    f.geometry.type === 'Polygon'
      ? [(f.geometry.coordinates as LngLat[][])[0]]
      : (f.geometry.coordinates as LngLat[][][]).map((poly) => poly[0]);
  rings.sort((a, b) => ringAreaKm2(b) - ringAreaKm2(a));
  const polygon = rings[0];
  const areaKm2 = rings.reduce((s, r) => s + ringAreaKm2(r), 0);
  const center = labelPoint(polygon);
  const [x, y] = toKm(center[0], center[1]);
  const density = LOW_POP.includes(f.properties.name) ? 150 + rng() * 300 : 3500 + rng() * 9000;
  return {
    id: `B${String(n + 1).padStart(2, '0')}`,
    name: f.properties.name,
    center,
    polygon,
    rings,
    areaKm2,
    population: Math.round(areaKm2 * density),
    demand: demandAt(x, y) * (0.8 + rng() * 0.4),
    openTickets: 0,
    satisfaction: 0,
    works: Math.round(rng() * 4),
    avgResponseH: 0,
  };
});
{
  const max = Math.max(...regions.map((r) => r.demand));
  for (const r of regions) {
    r.demand = Math.pow(r.demand / max, 1.3);
    const scale = Math.sqrt(r.population / 10000);
    r.openTickets = Math.round((6 + r.demand * 120) * Math.max(0.3, scale) + rng() * 8);
    r.satisfaction = Math.round(88 - r.demand * 40 + rng() * 8);
    r.avgResponseH = Math.round((6 + r.demand * 60 + rng() * 6) * 10) / 10;
  }
}
const regionById = new Map(regions.map((r) => [r.id, r]));
export const regionNamed = (id: string) => regionById.get(id) ?? null;

export function regionAt(lng: number, lat: number): Region | null {
  for (const r of regions) if (r.rings.some((ring) => inRing(lng, lat, ring))) return r;
  return null;
}

// ---------- pontos ----------
const NAMES: Record<Category, string[]> = {
  obras: ['Revitalização da praça', 'Recapeamento asfáltico', 'Nova ciclovia', 'Drenagem pluvial', 'Reforma de calçadas', 'Construção de creche', 'Terminal de ônibus', 'Iluminação LED'],
  saude: ['UBS', 'UPA 24h', 'Clínica da Família', 'Centro de Especialidades', 'CAPS'],
  educacao: ['Escola Municipal', 'CMEI', 'Escola Integral', 'Farol do Saber'],
  zeladoria: ['Buraco na via', 'Poste apagado', 'Lixo acumulado', 'Árvore caída', 'Vazamento de água', 'Sinal de trânsito com defeito', 'Calçada danificada', 'Boca de lobo entupida'],
  seguranca: ['Câmera de monitoramento', 'Base da Guarda Municipal', 'Totem de emergência'],
};
const PEOPLE = ['Ana Ribeiro', 'Carlos Souza', 'Marta Lima', 'João Pereira', 'Paula Mendes', 'Rafael Costa', 'Lúcia Ferreira', 'Bruno Alves'];
const COUNTS: Record<Category, number> = { obras: 16, saude: 14, educacao: 24, zeladoria: 70, seguranca: 22 };

function randomPoint(weighted: boolean): LngLat {
  const w = regions.map((r) => r.population * (weighted ? 0.2 + r.demand : 1));
  let t = rng() * w.reduce((a, b) => a + b, 0);
  let i = 0;
  while (t > w[i] && i < w.length - 1) t -= w[i++];
  return pointIn(regions[i].polygon);
}

export const pois: Poi[] = [];
(Object.keys(COUNTS) as Category[]).forEach((cat) => {
  for (let i = 0; i < COUNTS[cat]; i++) {
    const [lng, lat] = randomPoint(cat === 'zeladoria');
    const region = regionAt(lng, lat);
    const level = rng();
    const sev = level > 0.75 ? 'alta' : level > 0.4 ? 'media' : 'baixa';
    const base = pick(NAMES[cat]);
    let name = base;
    let status = '';
    let facts: [string, string][] = [];
    switch (cat) {
      case 'obras':
        status = level > 0.95 ? 'Concluída' : level < 0.1 ? 'Licitação' : 'Em andamento';
        facts = [
          ['Investimento', `R$ ${(0.3 + rng() * 9).toFixed(1)} mi`],
          ['Andamento', `${Math.round(level * 100)}%`],
          ['Previsão', `${pick(['jan', 'mar', 'mai', 'ago', 'out'])}/2027`],
          ['Responsável', 'Sec. de Obras'],
        ];
        break;
      case 'saude':
        name = `${base} ${region?.name ?? ''}`.trim();
        status = level > 0.85 ? 'Lotada' : 'Operando';
        facts = [
          ['Ocupação', `${Math.round(level * 100)}%`],
          ['Espera média', `${Math.round(10 + level * 80)} min`],
          ['Médicos no turno', String(2 + Math.floor(rng() * 9))],
          ['Atendimentos hoje', String(40 + Math.floor(rng() * 300))],
        ];
        break;
      case 'educacao':
        name = `${base} ${region?.name ?? ''}`.trim();
        status = 'Em aula';
        facts = [
          ['Alunos', String(180 + Math.floor(rng() * 900))],
          ['Frequência hoje', `${Math.round(82 + rng() * 17)}%`],
          ['IDEB', (4.5 + rng() * 2.5).toFixed(1)],
          ['Merenda', rng() > 0.1 ? 'Entregue' : 'Atrasada'],
        ];
        break;
      case 'zeladoria':
        status = pick(['Aberta', 'Aberta', 'Em atendimento', 'Equipe a caminho']);
        facts = [
          ['Protocolo', `#${Math.floor(100000 + rng() * 899999)}`],
          ['Prioridade', sev],
          ['Solicitante', pick(PEOPLE)],
          ['Canal', pick(['App 156', 'Telefone 156', 'Ouvidoria', 'Agente'])],
        ];
        break;
      case 'seguranca':
        status = rng() > 0.08 ? 'Online' : 'Offline';
        facts = [
          ['Tipo', base],
          ['Alertas 24h', String(Math.floor(rng() * 12))],
          ['Última verificação', `${Math.floor(rng() * 50) + 1} min`],
        ];
        break;
    }
    pois.push({
      id: `${cat}-${i}`,
      category: cat,
      name,
      status,
      lng,
      lat,
      regionId: region?.id ?? '',
      level,
      severity: sev,
      minutesAgo: Math.floor(rng() * 240),
      facts,
    });
  }
});

export const poisInRegion = (id: string) => pois.filter((p) => p.regionId === id);

// ---------- KPIs ----------
const series = (n: number, start: number, drift: number, noise: number) => {
  let v = start;
  return Array.from({ length: n }, () => (v = Math.max(0, v + drift + (rng() - 0.5) * noise)));
};

export const kpis = [
  {
    id: 'tickets',
    label: 'Ocorrências abertas',
    value: regions.reduce((s, r) => s + r.openTickets, 0),
    unit: '',
    delta: -6.4,
    good: 'down' as const,
    series: series(24, 1900, -8, 120),
    color: CATEGORY_META.zeladoria.color,
  },
  {
    id: 'response',
    label: 'Tempo médio de resposta',
    value: Math.round((regions.reduce((s, r) => s + r.avgResponseH, 0) / regions.length) * 10) / 10,
    unit: 'h',
    delta: -11.2,
    good: 'down' as const,
    series: series(24, 40, -0.6, 6),
    color: '#2de2e6',
  },
  {
    id: 'works',
    label: 'Obras em andamento',
    value: pois.filter((p) => p.category === 'obras' && p.status === 'Em andamento').length,
    unit: '',
    delta: 3,
    good: 'up' as const,
    series: series(24, 8, 0.2, 2),
    color: CATEGORY_META.obras.color,
  },
  {
    id: 'health',
    label: 'Ocupação da rede de saúde',
    value: Math.round(
      (pois.filter((p) => p.category === 'saude').reduce((s, p) => s + p.level, 0) /
        pois.filter((p) => p.category === 'saude').length) *
        100,
    ),
    unit: '%',
    delta: 4.1,
    good: 'down' as const,
    series: series(24, 55, 0.5, 8),
    color: CATEGORY_META.saude.color,
  },
  {
    id: 'satisfaction',
    label: 'Satisfação do cidadão',
    value: Math.round(regions.reduce((s, r) => s + r.satisfaction, 0) / regions.length),
    unit: '%',
    delta: 2.3,
    good: 'up' as const,
    series: series(24, 68, 0.2, 4),
    color: '#0372ff',
  },
];

export const liveEvents = pois
  .filter((p) => p.category === 'zeladoria' || (p.category === 'saude' && p.level > 0.85))
  .sort((a, b) => a.minutesAgo - b.minutesAgo)
  .slice(0, 18);

// ---------- séries para os cartões ----------
export type Period = 'hora' | 'dia' | 'mes';
export interface StatusBar {
  label: string;
  resolvidas: number;
  andamento: number;
  abertas: number;
}
const bars = (labels: string[], scale: number): StatusBar[] =>
  labels.map((label) => ({
    label,
    resolvidas: Math.round((10 + rng() * 14) * scale),
    andamento: Math.round((4 + rng() * 8) * scale),
    abertas: Math.round((3 + rng() * 9) * scale),
  }));
export const statusSeries: Record<Period, StatusBar[]> = {
  hora: bars(['8h', '9h', '10h', '11h', '12h', '13h', '14h', '15h', '16h'], 1),
  dia: bars(['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'], 8),
  mes: bars(['jul', 'ago', 'set', 'out', 'nov', 'dez'], 160),
};

// tipos de demanda de zeladoria (derivado das ocorrências simuladas)
const BUCKETS: Record<string, string> = {
  'Buraco na via': 'Vias e calçadas',
  'Calçada danificada': 'Vias e calçadas',
  'Poste apagado': 'Iluminação e sinalização',
  'Sinal de trânsito com defeito': 'Iluminação e sinalização',
  'Lixo acumulado': 'Limpeza urbana',
  'Árvore caída': 'Poda e árvores',
  'Vazamento de água': 'Água e drenagem',
  'Boca de lobo entupida': 'Água e drenagem',
};
export const demandBreakdown = (() => {
  const z = pois.filter((p) => p.category === 'zeladoria');
  const count = new Map<string, number>();
  z.forEach((p) => {
    const b = BUCKETS[p.name] ?? 'Outros';
    count.set(b, (count.get(b) ?? 0) + 1);
  });
  return [...count.entries()]
    .map(([label, n]) => ({ label, pct: Math.round((n / z.length) * 100) }))
    .sort((a, b) => b.pct - a.pct);
})();

export const cityPressure = regions.reduce((s, r) => s + r.demand * r.population, 0) / regions.reduce((s, r) => s + r.population, 0);

// ---------- mapa de calor ----------
// Cada ocorrência aberta vira um ponto dentro do seu bairro, com peso = pressão do bairro.
// Com dados reais, trocar pelos endereços das solicitações.
export const heatPoints: GeoJSON.FeatureCollection = (() => {
  const features: GeoJSON.Feature[] = [];
  for (const r of regions) {
    // concentra os pontos em 2-3 focos por bairro, como acontece na vida real
    const foci = Array.from({ length: 2 + Math.floor(rng() * 2) }, () => pointIn(r.polygon));
    const n = Math.round(r.openTickets * 0.6);
    for (let i = 0; i < n; i++) {
      let p = pointIn(r.polygon);
      if (rng() < 0.65) {
        const f = foci[Math.floor(rng() * foci.length)];
        const t = 0.55 + rng() * 0.4;
        const q: LngLat = [f[0] + (p[0] - f[0]) * (1 - t), f[1] + (p[1] - f[1]) * (1 - t)];
        if (inRing(q[0], q[1], r.polygon)) p = q;
      }
      features.push({ type: 'Feature', properties: { w: 0.25 + r.demand * 0.75 }, geometry: { type: 'Point', coordinates: p } });
    }
  }
  pois.filter((p) => p.category === 'zeladoria').forEach((p) => features.push({ type: 'Feature', properties: { w: 1 }, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } }));
  return { type: 'FeatureCollection', features };
})();

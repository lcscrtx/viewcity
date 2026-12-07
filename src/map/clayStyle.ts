import type { StyleSpecification } from 'maplibre-gl';

// Tema "maquete branca": base vetorial OpenFreeMap (OSM, sem chave), prédios claros
// e cor só onde há dado. Para mudar a paleta, mexer só aqui.
const token = (name: string, fallback: string) =>
  (typeof document !== 'undefined' && getComputedStyle(document.documentElement).getPropertyValue(`--hx-${name}`).trim()) || fallback;

/** paleta do mapa lida dos tokens Hexagon na hora de montar o mapa */
export function getClay() {
  return {
    bg: token('color-ink-100', '#edf0f6'),
    land: token('color-ink-50', '#f6f8fc'),
    park: token('color-ink-200', '#dfe4ee'),
    water: token('color-accent-100', '#dceaff'),
    roadMajor: token('color-white', '#ffffff'),
    roadCasing: token('color-ink-200', '#dfe4ee'),
    roadMinor: token('color-ink-50', '#f6f8fc'),
    label: token('color-ink-400', '#9196a1'),
    building: token('color-white', '#ffffff'),
    /** gradiente dos prédios do bairro selecionado */
    heat: [token('color-accent-200', '#bdd9ff'), token('color-accent', '#0372ff'), token('color-warning-fill', '#f7b32b'), token('color-brand-orange', '#f15928')],
    accent: token('color-accent', '#0372ff'),
    accentSoft: token('color-accent-200', '#bdd9ff'),
    danger: token('color-danger', '#c62a2a'),
    warning: token('color-warning-fill', '#f7b32b'),
    orange: token('color-brand-orange', '#f15928'),
  };
}

export function buildClayStyle(): StyleSpecification {
  const CLAY = getClay();
  return {
    version: 8,
    // glifos Figtree gerados no navegador (src/map/figtreeGlyphs.ts)
    glyphs: 'figtree://{fontstack}/{range}',
    sources: {
      omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
    },
    light: { anchor: 'map', color: '#ffffff', intensity: 0.32, position: [1.2, 215, 35] },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': CLAY.bg } },
      { id: 'landuse', type: 'fill', source: 'omt', 'source-layer': 'landuse', paint: { 'fill-color': CLAY.land } },
      { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': CLAY.park } },
      {
        id: 'landcover',
        type: 'fill',
        source: 'omt',
        'source-layer': 'landcover',
        filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass']]],
        paint: { 'fill-color': CLAY.park, 'fill-opacity': 0.8 },
      },
      { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': CLAY.water } },
      {
        id: 'road-casing',
        type: 'line',
        source: 'omt',
        'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': CLAY.roadCasing, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 11, 1.5, 18, 22] },
      },
      {
        id: 'road-minor',
        type: 'line',
        source: 'omt',
        'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['minor', 'service']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': CLAY.roadMinor, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 13, 0.6, 18, 10] },
      },
      {
        id: 'road',
        type: 'line',
        source: 'omt',
        'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': CLAY.roadMajor, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 11, 0.8, 18, 18] },
      },
      {
        id: 'building',
        type: 'fill-extrusion',
        source: 'omt',
        'source-layer': 'building',
        minzoom: 13,
        paint: {
          'fill-extrusion-color': CLAY.building,
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, ['coalesce', ['get', 'render_height'], 6]],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': 1,
          'fill-extrusion-vertical-gradient': true,
        },
      },
      {
        id: 'road-label',
        type: 'symbol',
        source: 'omt',
        'source-layer': 'transportation_name',
        minzoom: 14,
        layout: {
          'symbol-placement': 'line',
          'text-field': ['get', 'name'],
          'text-font': ['Figtree Medium'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 14, 11, 18, 14],
        },
        paint: { 'text-color': CLAY.label, 'text-halo-color': '#ffffff', 'text-halo-width': 1.4 },
      },
      {
        id: 'place-label',
        type: 'symbol',
        source: 'omt',
        'source-layer': 'place',
        filter: ['in', ['get', 'class'], ['literal', ['suburb', 'neighbourhood', 'quarter']]],
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Figtree SemiBold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 12, 12, 16, 15],
        },
        paint: { 'text-color': CLAY.label, 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 },
      },
    ],
  };
}

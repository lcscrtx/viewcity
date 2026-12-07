import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Map as MlMap, Marker, type GeoJSONSource } from 'maplibre-gl';
import { BOUNDARY, BOUNDS, CITY } from '../config/city';
import { CATEGORY_META, heatPoints, pois, regionAt, regions, type Category, type Poi, type Region } from '../data/mock';
import { buildClayStyle, getClay } from './clayStyle';
import { registerFigtreeGlyphs } from './figtreeGlyphs';

registerFigtreeGlyphs();
import { Bubbles, PoiPin } from '../ui/Bubbles';
import type { MapHandle, MapProps } from './types';

// Mapa principal: maquete 3D clara (MapLibre + OpenFreeMap).

const regionsFC: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: regions.map((r) => ({
    type: 'Feature',
    properties: { id: r.id, demand: r.demand, name: r.name },
    geometry: { type: 'MultiPolygon', coordinates: r.rings.map((ring) => [ring]) },
  })),
};
const poisFC: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: pois.map((p) => ({
    type: 'Feature',
    properties: { id: p.id, category: p.category },
    geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
  })),
};
const maskFC: GeoJSON.Feature = {
  type: 'Feature',
  properties: {},
  geometry: {
    type: 'Polygon',
    coordinates: [[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]], [...BOUNDARY].reverse()],
  },
};
const boundaryFC: GeoJSON.Feature = { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: BOUNDARY } };
const poiById = new Map(pois.map((p) => [p.id, p]));

const categoryColor: unknown[] = ['match', ['get', 'category']];
(Object.keys(CATEGORY_META) as Category[]).forEach((c) => categoryColor.push(c, CATEGORY_META[c].color));
categoryColor.push('#888888');

const demandColor = (c: ReturnType<typeof getClay>) => ['interpolate', ['linear'], ['get', 'demand'], 0, c.accentSoft, 0.45, c.warning, 0.75, c.orange, 1, c.danger];

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

function inPolygon(lng: number, lat: number, poly: [number, number][]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function centroid(ring: [number, number][]): [number, number] {
  let x = 0;
  let y = 0;
  const n = ring.length - 1 || 1;
  for (let i = 0; i < n; i++) {
    x += ring[i][0];
    y += ring[i][1];
  }
  return [x / n, y / n];
}
/** aumenta o polígono ~6% em torno do centro: cobre o prédio branco sem piscar */
const grow = (ring: [number, number][], cx: number, cy: number) => ring.map(([x, y]) => [cx + (x - cx) * 1.06, cy + (y - cy) * 1.06]);

/** rua (com nome) mais próxima do ponto, a até ~130 m */
function nearestStreet(map: MlMap, lng: number, lat: number): string | undefined {
  const k = Math.cos((lat * Math.PI) / 180);
  let best: string | undefined;
  let bd = Infinity;
  for (const f of map.querySourceFeatures('omt', { sourceLayer: 'transportation_name' })) {
    const name = f.properties.name as string | undefined;
    if (!name) continue;
    const g = f.geometry;
    const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    for (const line of lines) {
      for (let i = 1; i < line.length; i++) {
        const ax = line[i - 1][0] * k, ay = line[i - 1][1];
        const bx = line[i][0] * k, by = line[i][1];
        const px = lng * k, py = lat;
        const dx = bx - ax, dy = by - ay;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
        const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
        if (d < bd) {
          bd = d;
          best = name;
        }
      }
    }
  }
  return bd < 0.0012 ? best : undefined;
}

/** camadas da parede: [id, altura em m, opacidade] — empilhadas, dão o fade para cima */
const WALLS: [string, number, number][] = [
  ['wall-1', 22, 0.5],
  ['wall-2', 48, 0.24],
  ['wall-3', 85, 0.1],
];

/** faixa fina (≈3 m) ao longo do contorno, para extrudar como parede */
function wallFor(rings: [number, number][][]): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (const ring of rings) {
    const k = Math.cos((ring[0][1] * Math.PI) / 180);
    const w = 1.5 / 111320; // meia largura em graus
    for (let i = 1; i < ring.length; i++) {
      const [ax, ay] = ring[i - 1];
      const [bx, by] = ring[i];
      const dx = (bx - ax) * k, dy = by - ay;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * w / k, ny = (dx / len) * w;
      features.push({
        type: 'Feature',
        properties: {},
        geometry: { type: 'Polygon', coordinates: [[[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny], [ax + nx, ay + ny]]] },
      });
    }
  }
  return { type: 'FeatureCollection', features };
}

const hexA = (hex: string, a: number) => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

export const CityMap = forwardRef<MapHandle, MapProps>(function CityMap(props, ref) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const ambientRef = useRef(false);
  const propsRef = useRef(props);
  propsRef.current = props;
  const [ready, setReady] = useState(false);
  const [bubbleHost, setBubbleHost] = useState<{ el: HTMLElement; region: Region } | null>(null);
  const [pinHost, setPinHost] = useState<{ el: HTMLElement; poi: Poi } | null>(null);
  const [burst, setBurst] = useState(0);

  // ---------- criação ----------
  useEffect(() => {
    const map = new MlMap({
      container: container.current!,
      style: buildClayStyle(),
      center: CITY.center,
      zoom: CITY.zoom - 1.5,
      pitch: 30,
      bearing: CITY.bearing - 30,
      maxPitch: 75,
      maxBounds: BOUNDS,
      minZoom: 11.5,
      renderWorldCopies: false,
      attributionControl: { compact: true },
      pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5),
      fadeDuration: 150,
    } as ConstructorParameters<typeof MlMap>[0]);
    mapRef.current = map;
    if (import.meta.env.DEV) (window as unknown as { __map: MlMap }).__map = map;

    map.on('load', () => {
      const CLAY = getClay();
      map.addSource('regions', { type: 'geojson', data: regionsFC });
      map.addSource('pois', { type: 'geojson', data: poisFC });
      map.addSource('mask', { type: 'geojson', data: maskFC });
      map.addSource('boundary', { type: 'geojson', data: boundaryFC });
      map.addSource('hl', { type: 'geojson', data: EMPTY });
      map.addSource('heat', { type: 'geojson', data: heatPoints });
      map.addSource('wall', { type: 'geojson', data: EMPTY });
      map.addSource('outline', { type: 'geojson', data: EMPTY, lineMetrics: true });

      // demanda: tom suave no chão
      map.addLayer({ id: 'regions-fill', type: 'fill', source: 'regions', paint: { 'fill-color': demandColor(CLAY) as never, 'fill-opacity': 0 } }, 'building');
      // pressão: mapa de calor no chão, por baixo dos prédios
      map.addLayer({
        id: 'heat',
        type: 'heatmap',
        source: 'heat',
        paint: {
          'heatmap-weight': ['get', 'w'],
          'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 11, 0.3, 14, 0.6, 17, 1.2],
          'heatmap-radius': ['interpolate', ['exponential', 1.6], ['zoom'], 11, 16, 13, 34, 15, 70, 17, 150],
          'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.9, 16, 0.75, 18, 0.5],
          'heatmap-color': [
            'interpolate', ['linear'], ['heatmap-density'],
            0, 'rgba(3,114,255,0)',
            0.08, hexA(CLAY.accentSoft, 0.3),
            0.25, hexA(CLAY.accent, 0.35),
            0.5, hexA(CLAY.warning, 0.6),
            0.75, hexA(CLAY.orange, 0.72),
            1, hexA(CLAY.danger, 0.82),
          ] as never,
        },
      }, 'building');
      map.addLayer({ id: 'regions-line', type: 'line', source: 'regions', paint: { 'line-color': '#c3cad3', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.6, 16, 1.6] } }, 'building');
      map.addLayer({ id: 'regions-sel-line', type: 'line', source: 'regions', filter: ['==', ['get', 'id'], ''], paint: { 'line-color': CLAY.accent, 'line-width': 2.5 } }, 'building');
      map.addLayer({ id: 'regions-sel', type: 'fill', source: 'regions', filter: ['==', ['get', 'id'], ''], paint: { 'fill-color': CLAY.accent, 'fill-opacity': 0.1 } }, 'building');
      // prédios da região selecionada, em gradiente por altura
      map.addLayer({
        id: 'hl',
        type: 'fill-extrusion',
        source: 'hl',
        paint: {
          'fill-extrusion-color': ['interpolate', ['linear'], ['get', 'heat'], 0.1, CLAY.heat[0], 0.35, CLAY.heat[1], 0.55, CLAY.heat[2], 0.8, CLAY.heat[3]],
          'fill-extrusion-height': ['get', 'h'],
          'fill-extrusion-base': ['get', 'b'],
          'fill-extrusion-opacity': 1,
          'fill-extrusion-vertical-gradient': true,
        },
      }, 'place-label');
      // revelação do bairro: parede de luz em camadas (soma das opacidades = fade para cima) + contorno desenhado
      WALLS.forEach(([id, , opacity]) =>
        map.addLayer({
          id,
          type: 'fill-extrusion',
          source: 'wall',
          paint: {
            'fill-extrusion-color': CLAY.accent,
            'fill-extrusion-height': 0,
            'fill-extrusion-base': 0,
            'fill-extrusion-opacity': opacity,
          },
        }, 'place-label'),
      );
      map.addLayer({ id: 'outline-glow', type: 'line', source: 'outline', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': CLAY.accent, 'line-width': 14, 'line-blur': 10, 'line-opacity': 0.45 } }, 'place-label');
      map.addLayer({ id: 'outline', type: 'line', source: 'outline', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-width': 4, 'line-gradient': ['interpolate', ['linear'], ['line-progress'], 0, CLAY.accent, 1, CLAY.accent] } }, 'place-label');
      // rua do serviço selecionado
      map.addLayer({
        id: 'street-hl',
        type: 'line',
        source: 'omt',
        'source-layer': 'transportation_name',
        filter: ['==', ['get', 'name'], ''],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ff8a3d', 'line-opacity': 0.75, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 14, 4, 18, 18] },
      }, 'building');
      // fora da cidade some no branco
      map.addLayer({ id: 'mask', type: 'fill', source: 'mask', paint: { 'fill-color': CLAY.bg, 'fill-opacity': 0.78 } });
      map.addLayer({ id: 'boundary', type: 'line', source: 'boundary', paint: { 'line-color': '#b8c0c8', 'line-width': 1.5, 'line-dasharray': [3, 2] } });
      // pontos: bolinha branca com anel colorido
      map.addLayer({
        id: 'pois-core',
        type: 'circle',
        source: 'pois',
        paint: {
          'circle-color': '#ffffff',
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 5, 17, 11],
          'circle-stroke-color': categoryColor as never,
          'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 12, 2, 17, 4],
        },
      });
      map.addLayer({
        id: 'pois-dot',
        type: 'circle',
        source: 'pois',
        paint: { 'circle-color': categoryColor as never, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 1.5, 17, 4] },
      });

      applyPadding(map);
      setReady(true);
      map.flyTo({ center: CITY.center, zoom: CITY.zoom, pitch: CITY.pitch, bearing: CITY.bearing, duration: 3800, essential: true });
    });

    // ---------- toque ----------
    map.on('click', (e) => {
      const p = propsRef.current;
      p.onTap(e.point.x, e.point.y);
      playRipple(map, [e.lngLat.lng, e.lngLat.lat]);
      const glide = (center: [number, number], zoom: number) =>
        map.easeTo({ center, zoom: Math.max(map.getZoom(), zoom), pitch: Math.max(map.getPitch(), 55), duration: 1100, easing: easeOutCubic, essential: true });

      const tol = 18;
      const box: [[number, number], [number, number]] = [
        [e.point.x - tol, e.point.y - tol],
        [e.point.x + tol, e.point.y + tol],
      ];
      const poiFeat = map.getLayer('pois-core') ? map.queryRenderedFeatures(box, { layers: ['pois-core'] })[0] : undefined;
      const poi = poiFeat && poiById.get(poiFeat.properties.id as string);
      if (poi) {
        p.onSelect({ kind: 'poi', poi, region: regionAt(poi.lng, poi.lat) });
        // a câmera é conduzida pelo efeito de seleção (revelação cinematográfica)
        return;
      }
      const ll: [number, number] = [e.lngLat.lng, e.lngLat.lat];
      const region = regionAt(ll[0], ll[1]);
      p.onSelect({ kind: 'place', lngLat: region?.center ?? ll, region });
      if (!region) glide(ll, 15.6);
    });

    const onResize = () => applyPadding(map);
    window.addEventListener('resize', onResize);
    const interact = () => propsRef.current.onInteract();
    map.on('mousedown', interact);
    map.on('touchstart', interact);
    map.on('wheel', interact);

    // modo ambiente: gira devagar (só quando ocioso)
    let raf = 0;
    const loop = () => {
      if (ambientRef.current && !map.isMoving()) map.jumpTo({ bearing: map.getBearing() + 0.03 });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // ---------- camadas ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const cats = [...props.layers].filter((l) => l !== 'demanda');
    const f = ['in', ['get', 'category'], ['literal', cats]] as never;
    map.setFilter('pois-core', f);
    map.setFilter('pois-dot', f);
    map.setLayoutProperty('heat', 'visibility', props.layers.has('demanda') ? 'visible' : 'none');
  }, [props.layers, ready]);

  const selKey = !props.selection ? '' : props.selection.kind === 'poi' ? `poi:${props.selection.poi.id}` : `place:${props.selection.region?.id ?? props.selection.lngLat.join(',')}`;
  const street = props.selection?.kind === 'poi' ? props.selection.street : undefined;

  // ---------- seleção: prédios da região ganham o gradiente + bolhas ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const sel = propsRef.current.selection;
    const region = sel?.kind === 'place' ? sel.region : null;
    map.setFilter('regions-sel', ['==', ['get', 'id'], region?.id ?? '']);
    map.setFilter('regions-sel-line', ['==', ['get', 'id'], region?.id ?? '']);

    const paint = () => {
      const src = map.getSource('hl') as GeoJSONSource | undefined;
      if (!src) return;
      if (!region) {
        src.setData(EMPTY);
        return;
      }
      // prédios vêm agrupados (MultiPolygon): separa cada um e fica com os da região
      const out: GeoJSON.Feature[] = [];
      const [rx, ry] = region.center;
      const rMax = Math.max(...region.polygon.map(([x, y]) => Math.hypot(x - rx, y - ry)));
      const seen = new Set<string>();
      for (const f of map.querySourceFeatures('omt', { sourceLayer: 'building' })) {
        const g = f.geometry;
        const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
        const h = Number(f.properties.render_height ?? 6);
        const b = Number(f.properties.render_min_height ?? 0);
        for (const poly of polys) {
          const ring = poly[0] as [number, number][];
          const key = `${ring[0][0].toFixed(6)},${ring[0][1].toFixed(6)}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const [cx, cy] = centroid(ring);
          if (!region.rings.some((r) => inPolygon(cx, cy, r))) continue;
          // calor: mais quente no centro da região e nos prédios altos, escalado pela demanda
          const near = 1 - Math.min(1, Math.hypot(cx - rx, cy - ry) / rMax);
          const heat = (0.65 * near + 0.35 * Math.min(1, h / 30)) * (0.5 + region.demand * 0.6);
          out.push({ type: 'Feature', properties: { h: h + 0.3, b, heat }, geometry: { type: 'Polygon', coordinates: [grow(ring, cx, cy)] } });
        }
      }
      src.setData({ type: 'FeatureCollection', features: out });
    };
    // revelação cinematográfica do bairro: voo + parede de luz subindo + contorno sendo desenhado + órbita lenta
    const revealTimers: number[] = [];
    let drawRaf = 0;
    if (region) {
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const [x, y] of region.polygon) {
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
      const startBearing = map.getBearing();
      const cam = map.cameraForBounds([[x0, y0], [x1, y1]], { padding: 40, bearing: startBearing + 35, pitch: 60, maxZoom: 16 });
      map.flyTo({ ...(cam ?? {}), bearing: startBearing + 35, pitch: 60, duration: 2000, essential: true, curve: 1.3 });
      // depois do voo (tempo fixo: o evento moveend dispara cedo quando outra animação é interrompida)
      revealTimers.push(
        window.setTimeout(() => {
          if (propsRef.current.selection?.region?.id !== region.id) return;
          map.easeTo({ bearing: map.getBearing() + 40, duration: 14000, easing: (t) => t, essential: true });
        }, 2050),
      );

      // parede de luz
      (map.getSource('wall') as GeoJSONSource | undefined)?.setData(wallFor(region.rings));
      (map.getSource('outline') as GeoJSONSource | undefined)?.setData({
        type: 'FeatureCollection',
        features: region.rings.map((r) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: r } })),
      });
      WALLS.forEach(([id, h], i) => {
        map.setPaintProperty(id, 'fill-extrusion-height-transition', { duration: 0, delay: 0 });
        map.setPaintProperty(id, 'fill-extrusion-height', 0);
        revealTimers.push(
          window.setTimeout(() => {
            if (!map.getLayer(id)) return;
            map.setPaintProperty(id, 'fill-extrusion-height-transition', { duration: 1400, delay: 0 });
            map.setPaintProperty(id, 'fill-extrusion-height', h);
          }, 500 + i * 160),
        );
      });

      // contorno sendo desenhado (só durante 1,8 s)
      const accent = getClay().accent;
      const t0 = performance.now() + 400;
      const draw = (now: number) => {
        const k = Math.max(0, Math.min(1, (now - t0) / 1800));
        const e = 1 - Math.pow(1 - k, 3);
        if (map.getLayer('outline')) {
          map.setPaintProperty(
            'outline',
            'line-gradient',
            e >= 1
              ? ['interpolate', ['linear'], ['line-progress'], 0, accent, 1, accent]
              : (() => {
                  // paradas sempre crescentes: 0 < p < p+0,001 < 1
                  const p = Math.min(0.997, Math.max(0.001, e));
                  return ['interpolate', ['linear'], ['line-progress'], 0, accent, p, accent, p + 0.001, 'rgba(0,0,0,0)', 1, 'rgba(0,0,0,0)'];
                })(),
          );
          map.setPaintProperty('outline-glow', 'line-opacity', 0.45 * e);
        }
        if (k < 1) drawRaf = requestAnimationFrame(draw);
      };
      drawRaf = requestAnimationFrame(draw);
    } else {
      (map.getSource('wall') as GeoJSONSource | undefined)?.setData(EMPTY);
      (map.getSource('outline') as GeoJSONSource | undefined)?.setData(EMPTY);
    }
    paint();
    // tiles mais detalhados chegam depois do voo da câmera
    const t = window.setTimeout(paint, 1500);

    let marker: Marker | null = null;
    if (region) {
      const el = document.createElement('div');
      el.className = 'bubble-anchor';
      marker = new Marker({ element: el, anchor: 'center' }).setLngLat(region.center).addTo(map);
      setBubbleHost({ el, region });
    } else {
      setBubbleHost(null);
    }
    // serviço: pino no local + rua destacada (sem zona)
    let pin: Marker | null = null;
    let streetTimer = 0;
    if (sel?.kind === 'poi') {
      const color = CATEGORY_META[sel.poi.category].color;
      map.setPaintProperty('street-hl', 'line-color', color);
      const el = document.createElement('div');
      el.className = 'pin-anchor';
      pin = new Marker({ element: el, anchor: 'bottom' }).setLngLat([sel.poi.lng, sel.poi.lat]).addTo(map);
      setPinHost({ el, poi: sel.poi });

      // revelação cinematográfica do serviço: voo girando + ondas + pino pulsando + órbita lenta
      const poi = sel.poi;

      map.flyTo({ center: [poi.lng, poi.lat], zoom: 17.4, pitch: 62, bearing: map.getBearing() + 35, duration: 2000, curve: 1.3, essential: true });
      revealTimers.push(
        window.setTimeout(() => {
          const cur = propsRef.current.selection;
          if (cur?.kind !== 'poi' || cur.poi.id !== poi.id) return;
          setBurst((b) => b + 1);
          [0, 300, 600].forEach((d) => revealTimers.push(window.setTimeout(() => playRipple(map, [poi.lng, poi.lat], color), d)));
          map.easeTo({ bearing: map.getBearing() + 40, duration: 14000, easing: (t) => t, essential: true });
        }, 2050),
      );
      if (sel.street === undefined) {
        // espera os tiles da rua carregarem depois do zoom
        const find = () => {
          const street = nearestStreet(map, sel.poi.lng, sel.poi.lat) ?? '';
          const cur = propsRef.current.selection;
          if (cur?.kind === 'poi' && cur.poi.id === sel.poi.id) propsRef.current.onSelect({ ...cur, street });
        };
        streetTimer = window.setTimeout(() => (map.isMoving() ? map.once('moveend', () => setTimeout(find, 300)) : find()), 400);
      }
    } else {
      map.setFilter('street-hl', ['==', ['get', 'name'], '']);
      setPinHost(null);
    }

    return () => {
      clearTimeout(t);
      revealTimers.forEach(clearTimeout);
      cancelAnimationFrame(drawRaf);
      clearTimeout(streetTimer);
      marker?.remove();
      pin?.remove();
    };
  }, [selKey, ready]);

  // rua destacada muda sem recriar o pino
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    map.setFilter('street-hl', ['==', ['get', 'name'], street ?? '']);
  }, [street, ready]);

  // toque no pino do serviço: câmera orbita o ponto, ondas no chão e a rua pulsa
  const spotlight = (poi: Poi) => {
    const map = mapRef.current;
    if (!map) return;
    propsRef.current.onInteract();
    setBurst((b) => b + 1);
    const color = CATEGORY_META[poi.category].color;
    [0, 350, 700].forEach((d) => setTimeout(() => playRipple(map, [poi.lng, poi.lat], color), d));
    map.easeTo({
      center: [poi.lng, poi.lat],
      zoom: Math.max(map.getZoom(), 18),
      pitch: 68,
      bearing: map.getBearing() + 140,
      duration: 4200,
      easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
      essential: true,
    });
    if (map.getLayer('street-hl')) {
      map.setPaintProperty('street-hl', 'line-opacity-transition', { duration: 500, delay: 0 });
      map.setPaintProperty('street-hl', 'line-opacity', 1);
      [500, 1000, 1500, 2000].forEach((d, i) => setTimeout(() => map.getLayer('street-hl') && map.setPaintProperty('street-hl', 'line-opacity', i % 2 ? 1 : 0.35), d));
      setTimeout(() => map.getLayer('street-hl') && map.setPaintProperty('street-hl', 'line-opacity', 0.75), 2500);
    }
  };

  useImperativeHandle(ref, () => ({
    flyTo(ll, o) {
      mapRef.current?.flyTo({ center: ll, zoom: o?.zoom ?? 16, pitch: 58, duration: o?.duration ?? 2200, essential: true });
    },
    home() {
      mapRef.current?.flyTo({ center: CITY.center, zoom: CITY.zoom, pitch: CITY.pitch, bearing: CITY.bearing, duration: 2400, essential: true });
    },
    spotlight(poi) {
      spotlight(poi);
    },
    zoom(d) {
      const m = mapRef.current;
      m?.easeTo({ zoom: m.getZoom() + d, duration: 400 });
    },
    setAmbient(on) {
      ambientRef.current = on;
    },
  }));

  return (
    <>
      <div ref={container} className="map-canvas" />
      {pinHost &&
        createPortal(<PoiPin key={pinHost.poi.id} poi={pinHost.poi} burst={burst} onActivate={() => spotlight(pinHost.poi)} />, pinHost.el)}
      {bubbleHost && createPortal(<Bubbles key={bubbleHost.region.id} region={bubbleHost.region} />, bubbleHost.el)}
    </>
  );
});

/** área útil do mapa: desconta o painel (direita), o cabeçalho (topo) e o dock (baixo) */
function applyPadding(map: MlMap) {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const hidden = !!document.querySelector('.app.panel-hidden');
  const panel = hidden ? 0 : (document.querySelector('.panel')?.getBoundingClientRect().width ?? 30 * rem);
  map.setPadding({ top: 7 * rem, bottom: 8 * rem, left: 2 * rem, right: panel + 4 * rem });
}

// onda no chão: marcador HTML animado por CSS (não reprocessa o estilo do mapa)
function playRipple(map: MlMap, ll: [number, number], color?: string) {
  const el = document.createElement('div');
  el.className = 'ground-ripple';
  if (color) el.style.setProperty('--rc', color);
  el.innerHTML = '<span></span><span></span>';
  const m = new Marker({ element: el, pitchAlignment: 'map', rotationAlignment: 'map' }).setLngLat(ll).addTo(map);
  setTimeout(() => m.remove(), 1200);
}


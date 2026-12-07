/* eslint-disable @typescript-eslint/no-explicit-any */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { BOUNDARY, BOUNDS, CITY, GOOGLE_KEY } from '../config/city';
import { CATEGORY_META, pois, regionAt, regions } from '../data/mock';
import { importGoogle, onGoogleAuthFailure } from './googleLoader';
import { dotPin, googlePinContent, labelPin } from './pin3d';
import { LAYER_ICON } from '../ui/icons';
import { MapPinned } from 'lucide-react';
import type { MapHandle, MapProps } from './types';

// "3D real": Google Photorealistic 3D via Maps JavaScript API (Map3DElement).
const HOME = {
  center: { lat: CITY.center[1], lng: CITY.center[0], altitude: 0 },
  range: 5200,
  tilt: 62,
  heading: CITY.bearing,
};

const MAX_RANGE = 9000;
const MIN_RANGE = 180;

const hexA = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
const circleAround = (lat: number, lng: number, m: number) =>
  Array.from({ length: 33 }, (_, i) => {
    const a = (i / 32) * Math.PI * 2;
    return { lat: lat + (Math.sin(a) * m) / 110574, lng: lng + (Math.cos(a) * m) / (111320 * Math.cos((lat * Math.PI) / 180)) };
  });

const demandRgba = (d: number, a: number) => {
  const c = d > 0.85 ? [255, 61, 90] : d > 0.65 ? [255, 138, 61] : d > 0.4 ? [255, 210, 63] : [79, 140, 247];
  return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
};

export const PhotorealMap = forwardRef<MapHandle, MapProps>(function PhotorealMap(props, ref) {
  const wrap = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const columnsRef = useRef(new Map<string, any>());
  const markersRef = useRef(new Map<string, { marker: any; category: string }>());
  const libRef = useRef<any>(null);
  const focusRef = useRef<any[]>([]);
  const lastPointer = useRef({ x: 0, y: 0 });
  const markerClickAt = useRef(0);
  const propsRef = useRef(props);
  propsRef.current = props;
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  const fly = (lat: number, lng: number, range = 650, duration = 2200) => {
    const map = mapRef.current;
    if (!map) return;
    map.stopCameraAnimation?.();
    map.flyCameraTo({
      endCamera: { center: { lat, lng, altitude: 0 }, range, tilt: 66, heading: (map.heading ?? 0) + 20 },
      durationMillis: duration,
    });
  };

  // ---------- criação ----------
  useEffect(() => {
    if (!GOOGLE_KEY || !wrap.current) return;
    let disposed = false;
    const off = onGoogleAuthFailure(() =>
      setError('A Google recusou a chave na Maps JavaScript API. Confira as restrições da chave (referrers e APIs permitidas).'),
    );

    (async () => {
      try {
        const { Map3DElement, Marker3DElement, Marker3DInteractiveElement, Polygon3DElement } = await importGoogle('maps3d');
        if (disposed) return;

        const map = new Map3DElement({ ...HOME, mode: 'SATELLITE', defaultUIHidden: true });
        // câmera presa ao município: menos tiles carregados e ninguém se perde
        map.bounds = { west: BOUNDS[0][0], south: BOUNDS[0][1], east: BOUNDS[1][0], north: BOUNDS[1][1] };
        map.minTilt = 25;
        map.maxTilt = 75;
        map.addEventListener('gmp-rangechange', () => {
          if (map.range > MAX_RANGE) map.range = MAX_RANGE;
          if (map.range < MIN_RANGE) map.range = MIN_RANGE;
        });
        map.style.cssText = 'position:absolute;inset:0';
        wrap.current!.append(map);
        mapRef.current = map;

        // contorno do município
        const { Polyline3DElement } = await importGoogle('maps3d');
        const outline = new Polyline3DElement({ altitudeMode: 'CLAMP_TO_GROUND', strokeColor: 'rgba(127,246,248,0.9)', strokeWidth: 4, outerColor: 'rgba(45,226,230,0.35)', outerWidth: 1 });
        const line = BOUNDARY.map(([lng, lat]) => ({ lat, lng }));
        outline.coordinates = line;
        outline.path = line;
        map.append(outline);

        // bairros: lâmina translúcida colorida pela demanda
        for (const r of regions) {
          const coords = r.polygon.map(([lng, lat]) => ({ lat, lng, altitude: 15 }));
          const poly = new Polygon3DElement({
            altitudeMode: 'RELATIVE_TO_GROUND',
            extruded: false,
            drawsOccludedSegments: false,
            fillColor: demandRgba(r.demand, 0.22),
            strokeColor: demandRgba(r.demand, 0.9),
            strokeWidth: 2,
          });
          poly.outerCoordinates = coords;
          poly.path = coords;
          map.append(poly);
          columnsRef.current.set(r.id, poly);
        }

        // pontos de interesse
        for (const p of pois) {
          const color = CATEGORY_META[p.category].color;
          // ponto não selecionado: mesmo desenho da camada do mapa claro
          const marker = new Marker3DInteractiveElement({
            position: { lat: p.lat, lng: p.lng, altitude: 6 },
            altitudeMode: 'RELATIVE_TO_GROUND',
          });
          marker.append(googlePinContent(dotPin(color)));
          marker.addEventListener('gmp-click', () => {
            markerClickAt.current = performance.now();
            const pp = propsRef.current;
            pp.onTap(lastPointer.current.x, lastPointer.current.y);
            pp.onSelect({ kind: 'poi', poi: p, region: regionAt(p.lng, p.lat) });
          });
          // só entra no mapa quando a camada é ligada (efeito de camadas)
          markersRef.current.set(p.id, { marker, category: p.category });
        }

        // toque no mapa
        map.addEventListener('gmp-click', (e: any) => {
          setTimeout(() => {
            if (performance.now() - markerClickAt.current < 200) return;
            const pos = e.position;
            if (!pos) return;
            const pp = propsRef.current;
            pp.onTap(lastPointer.current.x, lastPointer.current.y);
            pp.onSelect({ kind: 'place', lngLat: [pos.lng, pos.lat], region: regionAt(pos.lng, pos.lat) });
            fly(pos.lat, pos.lng, 700);
          }, 30);
        });

        libRef.current = { Marker3DElement, Polygon3DElement, Polyline3DElement };
        setReady(true);
      } catch (err) {
        setError((err as Error).message);
      }
    })();

    return () => {
      disposed = true;
      off();
      mapRef.current?.remove();
      mapRef.current = null;
      columnsRef.current.clear();
      markersRef.current.clear();
    };
  }, []);

  // ---------- camadas ----------
  useEffect(() => {
    if (!ready) return;
    const showCols = props.layers.has('demanda');
    const map = mapRef.current;
    columnsRef.current.forEach((poly) => {
      if (showCols && !poly.isConnected) map.append(poly);
      if (!showCols && poly.isConnected) poly.remove();
    });
    markersRef.current.forEach(({ marker, category }) => {
      const on = props.layers.has(category as never);
      if (on && !marker.isConnected) map.append(marker);
      if (!on && marker.isConnected) marker.remove();
    });
  }, [props.layers, ready]);

  // ---------- seleção ----------
  useEffect(() => {
    if (!ready) return;
    const sel = props.selection;
    const regionId = sel?.kind === 'place' ? sel.region?.id : undefined;
    const timers: number[] = [];
    regions.forEach((r) => {
      const poly = columnsRef.current.get(r.id);
      if (!poly) return;
      const on = r.id === regionId;
      poly.fillColor = on ? 'rgba(255,255,255,0.35)' : demandRgba(r.demand, 0.22);
      poly.strokeColor = on ? '#ffffff' : demandRgba(r.demand, 0.9);
    });

    // pino 3D do serviço ou do bairro (mesmo desenho do mapa claro)
    const map = mapRef.current;
    const lib = libRef.current;
    focusRef.current.forEach((el) => el.remove());
    focusRef.current = [];
    if (!map || !lib) return;
    const add = (lat: number, lng: number, color: string, graphic: ReturnType<typeof labelPin>) => {
      const m = new lib.Marker3DElement({ position: { lat, lng, altitude: 45 }, altitudeMode: 'RELATIVE_TO_GROUND', extruded: true });
      m.append(googlePinContent(graphic));
      const ring = new lib.Polygon3DElement({ altitudeMode: 'CLAMP_TO_GROUND', fillColor: hexA(color, 0.35), strokeColor: color, strokeWidth: 3 });
      const circle = circleAround(lat, lng, 22);
      ring.outerCoordinates = circle;
      ring.path = circle;
      map.append(ring);
      map.append(m);
      focusRef.current.push(m, ring);
    };
    if (sel?.kind === 'poi') {
      // sem vetores de rua no satélite: mostra só o bairro
      if (sel.street === undefined) timers.push(window.setTimeout(() => propsRef.current.onSelect({ ...sel, street: '' }), 0));
      const color = CATEGORY_META[sel.poi.category].color;
      add(sel.poi.lat, sel.poi.lng, color, labelPin({ Icon: LAYER_ICON[sel.poi.category], color, title: sel.poi.name, value: sel.poi.status, embedFont: true }));

      // mesma revelação do bairro: voo girando + órbita lenta
      const center = { lat: sel.poi.lat, lng: sel.poi.lng, altitude: 0 };
      const heading = (map.heading ?? 0) + 35;
      map.stopCameraAnimation?.();
      map.flyCameraTo({ endCamera: { center, range: 650, tilt: 62, heading }, durationMillis: 2000 });
      timers.push(window.setTimeout(() => map.flyCameraAround({ camera: { center, range: 650, tilt: 62, heading }, durationMillis: 40000, repeatCount: 1 }), 2100));
    } else if (sel?.kind === 'place' && sel.region) {
      const r = sel.region;
      add(r.center[1], r.center[0], '#0372ff', labelPin({ Icon: MapPinned, color: '#0372ff', title: r.name, value: `${r.openTickets} ocorrências`, embedFont: true }));

      // revelação: cortina de luz subindo pelo contorno + voo + órbita lenta
      const range = 1200 + Math.sqrt(r.areaKm2) * 1100;
      const heading = (map.heading ?? 0) + 35;
      map.stopCameraAnimation?.();
      map.flyCameraTo({ endCamera: { center: { lat: r.center[1], lng: r.center[0], altitude: 0 }, range, tilt: 60, heading }, durationMillis: 2200 });
      timers.push(
        window.setTimeout(() => {
          map.flyCameraAround({ camera: { center: { lat: r.center[1], lng: r.center[0], altitude: 0 }, range, tilt: 60, heading }, durationMillis: 40000, repeatCount: 1 });
        }, 2300),
      );
      // contorno de luz: linha brilhante no chão + anel translúcido que sobe e flutua (sem parede extrudada,
      // porque o Google pinta a lateral extrudada de cinza opaco)
      const ground = r.polygon.map(([lng, lat]) => ({ lat, lng }));
      const glow = new lib.Polyline3DElement({ altitudeMode: 'CLAMP_TO_GROUND', strokeColor: 'rgba(3,114,255,0.95)', strokeWidth: 7, outerColor: 'rgba(138,188,255,0.55)', outerWidth: 0.9, drawsOccludedSegments: true });
      glow.coordinates = ground;
      glow.path = ground;
      map.append(glow);
      focusRef.current.push(glow);
      const halo = new lib.Polyline3DElement({ altitudeMode: 'RELATIVE_TO_GROUND', strokeColor: 'rgba(79,155,255,0.45)', strokeWidth: 3, drawsOccludedSegments: true });
      map.append(halo);
      focusRef.current.push(halo);
      const steps = 14;
      for (let i = 1; i <= steps; i++) {
        timers.push(
          window.setTimeout(() => {
            const e = 1 - Math.pow(1 - i / steps, 3);
            const coords = r.polygon.map(([lng, lat]) => ({ lat, lng, altitude: 4 + 36 * e }));
            halo.coordinates = coords;
            halo.path = coords;
          }, 500 + i * 80),
        );
      }
    }
    return () => timers.forEach(clearTimeout);
  }, [props.selection, ready]);

  useImperativeHandle(ref, () => ({
    flyTo(ll, o) {
      fly(ll[1], ll[0], o?.zoom && o.zoom >= 17 ? 750 : 1100, o?.duration ?? 2400);
    },
    home() {
      const map = mapRef.current;
      map?.stopCameraAnimation?.();
      map?.flyCameraTo({ endCamera: HOME, durationMillis: 2600 });
    },
    spotlight(poi) {
      fly(poi.lat, poi.lng, 300, 2600);
    },
    zoom(d) {
      const map = mapRef.current;
      if (map) map.range = Math.min(MAX_RANGE, Math.max(MIN_RANGE, map.range * (d > 0 ? 0.6 : 1.6)));
    },
    setAmbient(on) {
      const map = mapRef.current;
      if (!map) return;
      if (on) {
        map.flyCameraAround({
          camera: { center: map.center, range: map.range, tilt: map.tilt, heading: map.heading },
          durationMillis: 90_000,
          repeatCount: 100,
        });
      } else {
        map.stopCameraAnimation?.();
      }
    },
  }));

  if (!GOOGLE_KEY) {
    return (
      <div className="map-canvas key-missing">
        <div className="key-card">
          <h2>Satélite 3D fotorrealista</h2>
          <p>Este modo usa o <b>Google 3D Maps</b> (Maps JavaScript API). Para ativar:</p>
          <ol>
            <li>No Google Cloud, ative a <b>Maps JavaScript API</b>.</li>
            <li>Crie uma chave e restrinja por HTTP referrer.</li>
            <li>Copie <code>.env.example</code> para <code>.env</code> e preencha <code>VITE_GOOGLE_MAPS_API_KEY</code>.</li>
            <li>Reinicie o servidor (<code>npm run dev</code>).</li>
          </ol>
        </div>
      </div>
    );
  }

  return (
    <div
      className="map-canvas"
      ref={wrap}
      onPointerDown={(e) => {
        lastPointer.current = { x: e.clientX, y: e.clientY };
        propsRef.current.onInteract();
      }}
    >
      {error && <div className="g-error">{error}</div>}
    </div>
  );
});

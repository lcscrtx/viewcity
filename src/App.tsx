import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Hand } from 'lucide-react';
import { regionAt, regions, type Poi, type Region } from './data/mock';
import { CityMap } from './map/CityMap';
import type { LayerId, MapHandle, Selection } from './map/types';
import { Header } from './ui/Header';
import { Panel } from './ui/Panel';
import { HeatLegend, LayerDock } from './ui/LayerDock';
import { MapControls } from './ui/MapControls';
import { LiveFeed } from './ui/LiveFeed';

// 3D fotorrealista do Google: só carrega quando o botão "Satélite" é tocado
const PhotorealMap = lazy(() => import('./map/PhotorealMap').then((m) => ({ default: m.PhotorealMap })));

const IDLE_MS = 45_000;
const TOUR_MS = 9_000;
const tourStops = [...regions].sort((a, b) => b.demand - a.demand).slice(0, 6);

interface Tap {
  id: number;
  x: number;
  y: number;
}

export default function App() {
  const mapRef = useRef<MapHandle>(null);
  const [satellite, setSatellite] = useState(false);
  const [layers, setLayers] = useState<Set<LayerId>>(new Set(['demanda']));
  const [selection, setSelection] = useState<Selection | null>(null);
  const [taps, setTaps] = useState<Tap[]>([]);
  const [touring, setTouring] = useState(false);
  const [idle, setIdle] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const lastInteract = useRef(Date.now());

  const interact = useCallback(() => {
    lastInteract.current = Date.now();
    setIdle(false);
    setTouring(false);
  }, []);

  useEffect(() => {
    const t = setInterval(() => {
      if (Date.now() - lastInteract.current > IDLE_MS) setIdle(true);
    }, 2000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    mapRef.current?.setAmbient(idle && !touring);
  }, [idle, touring, satellite]);

  useEffect(() => {
    if (!touring) return;
    let i = 0;
    const go = () => {
      const r = tourStops[i++ % tourStops.length];
      setSelection({ kind: 'place', lngLat: r.center, region: r });
    };
    go();
    const t = setInterval(go, TOUR_MS);
    return () => clearInterval(t);
  }, [touring]);

  const onTap = useCallback((x: number, y: number) => {
    const id = Date.now() + Math.random();
    setTaps((t) => [...t, { id, x, y }]);
    setTimeout(() => setTaps((t) => t.filter((k) => k.id !== id)), 800);
  }, []);

  const toggleLayer = (l: LayerId) => {
    interact();
    setLayers((s) => {
      const n = new Set(s);
      if (n.has(l)) n.delete(l);
      else n.add(l);
      return n;
    });
  };

  const goCity = () => {
    interact();
    setSelection(null);
    mapRef.current?.home();
  };
  const goBairro = (r: Region) => {
    interact();
    setSelection({ kind: 'place', lngLat: r.center, region: r });
  };
  const goService = (p: Poi) => {
    interact();
    setSelection({ kind: 'poi', poi: p, region: regionAt(p.lng, p.lat) });
    setLayers((s) => new Set([...s, p.category]));
  };

  // com o painel escondido, ao escolher bairro ou serviço ele volta (é onde ficam os dados)
  const selKey = !selection ? '' : selection.kind === 'poi' ? selection.poi.id : selection.region?.id ?? '';
  useEffect(() => {
    if (selKey) setPanelOpen(true);
  }, [selKey]);
  // o mapa recentraliza a área útil quando o painel entra ou sai
  useEffect(() => {
    const t = setTimeout(() => window.dispatchEvent(new Event('resize')), 460);
    return () => clearTimeout(t);
  }, [panelOpen]);

  const mapProps = { layers, selection, onSelect: setSelection, onTap, onInteract: interact };

  return (
    <div className={`app ${idle ? 'is-idle' : ''} ${panelOpen ? '' : 'panel-hidden'}`} onContextMenu={(e) => e.preventDefault()}>
      <div className="stage">
        {satellite ? (
          <Suspense fallback={<div className="map-canvas" />}>
            <PhotorealMap ref={mapRef} {...mapProps} />
          </Suspense>
        ) : (
          <CityMap ref={mapRef} {...mapProps} />
        )}
        <div className="map-fade" />
        <div className="taps">
          {taps.map((t) => (
            <span key={t.id} className="tap" style={{ left: t.x, top: t.y }} />
          ))}
        </div>
      </div>

      <Header />
      <div className="live">
        <LiveFeed onPick={goService} paused={!!selection || idle} />
      </div>

      <Panel
        selection={selection}
        onCity={goCity}
        onBairro={goBairro}
        onService={goService}
        onSpotlight={(p) => {
          interact();
          mapRef.current?.spotlight(p);
        }}
      />

      <AnimatePresence>
        {layers.has('demanda') && !satellite && (
          <motion.div className="heat-legend-wrap" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }}>
            <HeatLegend />
          </motion.div>
        )}
      </AnimatePresence>
      <LayerDock layers={layers} onToggle={toggleLayer} />
      <MapControls
        onZoom={(d) => {
          interact();
          mapRef.current?.zoom(d);
        }}
        onHome={goCity}
        satellite={satellite}
        onSatellite={() => {
          interact();
          setSatellite((s) => !s);
        }}
        panelOpen={panelOpen}
        onPanel={() => {
          interact();
          setPanelOpen((o) => !o);
        }}
        touring={touring}
        onTour={() => {
          lastInteract.current = Date.now();
          setIdle(false);
          setTouring((t) => !t);
        }}
      />

      <AnimatePresence>
        {idle && (
          <motion.div className="idle-hint" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <Hand size="1.4em" /> Toque no mapa ou num bairro para começar
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

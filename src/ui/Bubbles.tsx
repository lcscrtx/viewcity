import { useMemo } from 'react';
import { Clock, MapPinned, Smile, Users } from 'lucide-react';
import { CATEGORY_META, type Poi, type Region } from '../data/mock';
import { labelPin } from '../map/pin3d';
import { LAYER_ICON } from './icons';

const ACCENT = '#0372ff'; // --hx-color-accent

// Pino 3D: etiqueta flutuante + haste + disco no chão. Mesmo desenho do modo satélite (pin3d.ts).
function Pin3D({ svg, w, color, burst = 0, onActivate }: { svg: string; w: number; color: string; burst?: number; onActivate?(): void }) {
  return (
    <div
      className={`pin3d ${onActivate ? 'tappable' : ''}`}
      style={{ '--c': color, '--w': `${w / 16}rem` } as React.CSSProperties}
      onMouseDown={(e) => onActivate && e.stopPropagation()}
      onTouchStart={(e) => onActivate && e.stopPropagation()}
      onClick={(e) => {
        if (!onActivate) return;
        e.stopPropagation();
        onActivate();
      }}
    >
      <span className="pin3d-ground">
        <i />
        <i />
      </span>
      <span className="pin3d-stem" />
      <span className="pin3d-label" dangerouslySetInnerHTML={{ __html: svg }} />
      {burst > 0 && (
        <span className="pin3d-burst" key={burst}>
          <i />
          <i />
          <i />
        </span>
      )}
    </div>
  );
}

export function PoiPin({ poi, onActivate, burst }: { poi: Poi; onActivate(): void; burst: number }) {
  const meta = CATEGORY_META[poi.category];
  const g = useMemo(() => labelPin({ Icon: LAYER_ICON[poi.category], color: meta.color, title: poi.name, value: poi.status }), [poi, meta.color]);
  return <Pin3D svg={g.svg} w={g.w} color={meta.color} burst={burst} onActivate={onActivate} />;
}

// Bairro: pino 3D no centro + bolhas com as métricas.
export function Bubbles({ region }: { region: Region }) {
  const g = useMemo(() => labelPin({ Icon: MapPinned, color: ACCENT, title: region.name, value: `${region.openTickets} ocorrências` }), [region]);
  const items = [
    { Icon: Users, value: (region.population / 1000).toFixed(1).replace('.', ','), unit: 'mil', label: 'Habitantes', x: -15, y: -2 },
    { Icon: Clock, value: String(region.avgResponseH).replace('.', ','), unit: 'h', label: 'Resposta', x: 15, y: -2 },
    { Icon: Smile, value: region.satisfaction, unit: '%', label: 'Satisfação', x: 0, y: 9 },
  ];
  return (
    <div className="bubbles">
      <Pin3D svg={g.svg} w={g.w} color={ACCENT} />
      {items.map(({ Icon, value, unit, label, x, y }, i) => (
        <div key={label} className="bubble" style={{ '--x': `${x}rem`, '--y': `${y}rem`, '--d': `${200 + i * 80}ms` } as React.CSSProperties}>
          <Icon size="1.5em" className="bubble-ic" />
          <div className="bubble-val">
            {value}
            {unit && <small>{unit}</small>}
          </div>
          <div className="bubble-lab">{label}</div>
        </div>
      ))}
    </div>
  );
}

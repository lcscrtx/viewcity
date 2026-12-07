import { CATEGORY_META, pois, type Category } from '../data/mock';
import type { LayerId } from '../map/types';
import { LAYER_ICON } from './icons';

const ITEMS: { id: LayerId; label: string; color: string; count?: number }[] = [
  { id: 'demanda', label: 'Pressão', color: 'var(--hx-color-accent)' },
  ...(Object.keys(CATEGORY_META) as Category[]).map((c) => ({
    id: c as LayerId,
    label: CATEGORY_META[c].label,
    color: CATEGORY_META[c].color,
    count: pois.filter((p) => p.category === c).length,
  })),
];

// Camadas do mapa: ícone + nome sempre visíveis (no toque não existe "passar o mouse").
export function LayerDock({ layers, onToggle }: { layers: Set<LayerId>; onToggle(l: LayerId): void }) {
  return (
    <nav className="dock" aria-label="Camadas do mapa">
      {ITEMS.map(({ id, label, color, count }) => {
        const Icon = LAYER_ICON[id];
        const on = layers.has(id);
        return (
          <button key={id} className={`layer ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => onToggle(id)} style={{ '--c': color } as React.CSSProperties}>
            <span className="layer-ic">
              <Icon size="1.3em" />
            </span>
            <span className="layer-txt">
              <b>{label}</b>
              {count !== undefined && <small>{count} pontos</small>}
              {count === undefined && <small>por bairro</small>}
            </span>
          </button>
        );
      })}
    </nav>
  );
}

// Legenda do mapa de calor, logo acima do dock.
export function HeatLegend() {
  return (
    <div className="heat-legend" role="img" aria-label="Pressão de demanda, de baixa a crítica">
      <b>Pressão de demanda</b>
      <span className="heat-bar" />
      <span className="heat-ticks">
        <span>Baixa</span>
        <span>Moderada</span>
        <span>Crítica</span>
      </span>
    </div>
  );
}

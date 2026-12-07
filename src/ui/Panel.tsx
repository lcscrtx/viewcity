import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronLeft, ChevronRight, Clock, Crosshair, Droplets, Lightbulb, MapPin, Route, Shapes, Smile, Trash2, TreePine, Users } from 'lucide-react';
import { CITY } from '../config/city';
import { CATEGORY_META, cityPressure, demandBreakdown, kpis, poisInRegion, regions, statusSeries, type Period, type Poi, type Region } from '../data/mock';
import type { Selection } from '../map/types';
import { LAYER_ICON } from './icons';

// Coluna de contexto: acompanha a navegação cidade › bairro › serviço.
// Tudo aqui é tocável com o dedo (alvos de 56px ou mais em 1080p).

const BLUE = 'var(--hx-color-accent)';
const YELLOW = 'var(--hx-color-warning-fill)';
const RED = 'var(--hx-color-danger)';

const pressureColor = (d: number) => (d > 0.75 ? RED : d > 0.45 ? YELLOW : BLUE);
const pressureLabel = (d: number) => (d > 0.75 ? 'Crítica' : d > 0.45 ? 'Moderada' : 'Controlada');
const fmt = (n: number) => n.toLocaleString('pt-BR');
const dec = (n: number) => String(n).replace('.', ',');
const ago = (m: number) => (m < 1 ? 'agora' : m < 60 ? `há ${m} min` : `há ${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`);

interface Props {
  selection: Selection | null;
  onCity(): void;
  onBairro(r: Region): void;
  onService(p: Poi): void;
  onSpotlight(p: Poi): void;
}

export function Panel({ selection, onCity, onBairro, onService, onSpotlight }: Props) {
  const level = !selection ? 0 : selection.kind === 'place' ? 1 : 2;
  const region = selection?.region ?? null;
  const key = !selection ? 'city' : selection.kind === 'poi' ? selection.poi.id : `b-${region?.id}`;

  return (
    <aside className="panel">
      {level > 0 && (
      <nav className="crumbs" aria-label="Você está em">
        {level > 0 && (
          <button className="crumb-back" onClick={level === 2 && region ? () => onBairro(region) : onCity} aria-label="Voltar">
            <ChevronLeft size="1.4em" />
          </button>
        )}
        {level < 2 && (
          <button className={`crumb ${level === 0 ? 'on' : ''}`} onClick={onCity}>
            {CITY.name}
          </button>
        )}
        {region && (
          <>
            {level < 2 && <ChevronRight size="1em" className="crumb-sep" />}
            <button className={`crumb ${level === 1 ? 'on' : ''}`} onClick={() => onBairro(region)}>
              {region.name}
            </button>
          </>
        )}
        {selection?.kind === 'poi' && (
          <>
            <ChevronRight size="1em" className="crumb-sep" />
            <span className="crumb on">Serviço</span>
          </>
        )}
      </nav>
      )}

      <div className="panel-body">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={key}
            className="panel-view"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.22, ease: [0.2, 0.7, 0.2, 1] }}
          >
            {selection?.kind === 'poi' ? (
              <ServiceView poi={selection.poi} street={selection.street} region={region} onSpotlight={onSpotlight} />
            ) : region ? (
              <BairroView region={region} onService={onService} />
            ) : (
              <CityView onBairro={onBairro} />
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </aside>
  );
}

// ================= CIDADE =================
const KPI_STYLE: Record<string, { Icon: typeof MapPin; color: string }> = {
  tickets: { Icon: MapPin, color: 'var(--hx-color-brand-orange)' },
  response: { Icon: Clock, color: 'var(--hx-color-accent)' },
  satisfaction: { Icon: Smile, color: 'var(--hx-color-success)' },
};
const RANK_COLOR = ['var(--hx-color-danger)', 'var(--hx-color-danger)', 'var(--hx-color-brand-orange)', 'var(--hx-color-brand-orange)', 'var(--hx-color-warning-fill)'];

/** área suave de uma série (para o topo azul e os KPIs) */
function Spark({ data, color, fill = 0.18, height = 32 }: { data: number[]; color: string; fill?: number; height?: number }) {
  const min = Math.min(...data);
  const max = Math.max(...data);
  const pts = data.map((d, i) => [(i / (data.length - 1)) * 100, height - 2 - ((d - min) / (max - min || 1)) * (height - 6)] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
  return (
    <svg className="spark" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden>
      <path d={`${line} L100,${height} L0,${height} Z`} style={{ fill: color, fillOpacity: fill }} />
      <path d={line} style={{ stroke: color }} fill="none" strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

function CityView({ onBairro }: { onBairro(r: Region): void }) {
  const top = [...regions].sort((a, b) => b.demand - a.demand).slice(0, 5);
  const main = ['tickets', 'response', 'satisfaction'].map((id) => kpis.find((k) => k.id === id)!);
  const tickets = main[0];
  const resolvedToday = statusSeries.hora.reduce((s, d) => s + d.resolvidas, 0);
  return (
    <>
      <header className="city-hero">
        <div className="hero-top">
          <span className="hero-live">
            <i /> Ao vivo
          </span>
          <span className="hero-chip" style={{ '--c': pressureColor(cityPressure) } as React.CSSProperties}>
            <i /> Pressão {pressureLabel(cityPressure).toLowerCase()} · {Math.round(cityPressure * 100)}
          </span>
        </div>
        <span className="hero-eyebrow">Visão da cidade</span>
        <h1>{CITY.name}</h1>
        <div className="hero-figures">
          <div>
            <b>{fmt(regions.length)}</b>
            <span>bairros</span>
          </div>
          <div>
            <b>{fmt(Math.round(regions.reduce((a, r) => a + r.population, 0) / 1000))} mil</b>
            <span>habitantes</span>
          </div>
          <div>
            <b>{fmt(resolvedToday)}</b>
            <span>resolvidas hoje</span>
          </div>
        </div>
        <div className="hero-spark">
          <Spark data={tickets.series} color="#ffffff" fill={0.16} height={40} />
          <span>Ocorrências abertas · últimas 24 h</span>
        </div>
      </header>

      <div className="kpis">
        {main.map((k) => {
          const good = (k.delta < 0 && k.good === 'down') || (k.delta > 0 && k.good === 'up');
          const st = KPI_STYLE[k.id];
          return (
            <div className="kpi" key={k.id} style={{ '--c': st.color } as React.CSSProperties}>
              <span className="kpi-ic">
                <st.Icon size="1.05em" />
              </span>
              <b>
                {Number.isInteger(k.value) ? fmt(k.value) : dec(k.value)}
                <small>{k.unit}</small>
              </b>
              <span className="kpi-label">{k.label}</span>
              <Spark data={k.series} color={st.color} height={22} />
              <em className={good ? 'good' : 'bad'}>
                {k.delta > 0 ? '▲' : '▼'} {dec(Math.abs(k.delta))}% <small>vs. semana passada</small>
              </em>
            </div>
          );
        })}
      </div>

      <section className="sec">
        <div className="sec-head">
          <h2>Bairros que pedem atenção</h2>
          <span className="sec-note">índice de pressão</span>
        </div>
        <ol className="rank">
          {top.map((r, i) => (
            <li key={r.id}>
              <button className="row rank-row" onClick={() => onBairro(r)} style={{ '--c': RANK_COLOR[i] } as React.CSSProperties}>
                <span className="rank-n">{i + 1}</span>
                <span className="row-txt">
                  <b>{r.name}</b>
                  <small>
                    {r.openTickets} ocorrências · resposta {dec(r.avgResponseH)}h
                  </small>
                  <span className="rank-bar">
                    <i style={{ width: `${(r.demand / top[0].demand) * 100}%` }} />
                  </span>
                </span>
                <span className="rank-score">
                  <b>{Math.round(r.demand * 100)}</b>
                  <small>{r.satisfaction}% satisf.</small>
                </span>
                <ChevronRight size="1.2em" className="muted" />
              </button>
            </li>
          ))}
        </ol>
      </section>

      <section className="sec">
        <StatusChart />
      </section>

      <section className="sec">
        <h2>O que mais gera chamados</h2>
        <Breakdown />
      </section>
    </>
  );
}

function PressureLine({ value }: { value: number }) {
  return (
    <div className="pressure" style={{ '--c': pressureColor(value) } as React.CSSProperties}>
      <span className="pressure-dot" />
      Pressão {pressureLabel(value).toLowerCase()} · índice {Math.round(value * 100)}
    </div>
  );
}

const PERIODS: { id: Period; label: string }[] = [
  { id: 'hora', label: 'Hoje' },
  { id: 'dia', label: 'Semana' },
  { id: 'mes', label: 'Semestre' },
];

function StatusChart() {
  const [period, setPeriod] = useState<Period>('hora');
  const [focus, setFocus] = useState<number | null>(null);
  const data = statusSeries[period];
  const max = Math.max(...data.map((d) => d.resolvidas + d.andamento + d.abertas));
  return (
    <>
      <div className="sec-head">
        <h2>Ocorrências</h2>
        <div className="seg" role="tablist">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              role="tab"
              aria-selected={period === p.id}
              className={period === p.id ? 'on' : ''}
              onClick={() => {
                setPeriod(p.id);
                setFocus(null);
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <div className="legend">
        <span style={{ '--c': BLUE } as React.CSSProperties}>Resolvidas</span>
        <span style={{ '--c': YELLOW } as React.CSSProperties}>Em andamento</span>
        <span style={{ '--c': RED } as React.CSSProperties}>Abertas</span>
      </div>
      <div className="bars">
        {data.map((d, i) => {
          const total = d.resolvidas + d.andamento + d.abertas;
          return (
            <button key={`${period}-${d.label}`} className={`bar-col ${focus === i ? 'focus' : ''}`} onClick={() => setFocus(focus === i ? null : i)}>
              {focus === i && <span className="bar-tip">{total}</span>}
              <div className="bar-stack" style={{ height: `${(total / max) * 100}%` }}>
                {([
                  [d.abertas, RED],
                  [d.andamento, YELLOW],
                  [d.resolvidas, BLUE],
                ] as const).map(([v, c], k) => (
                  <motion.span
                    key={k}
                    style={{ background: c, flexGrow: v }}
                    initial={{ scaleY: 0 }}
                    animate={{ scaleY: 1 }}
                    transition={{ duration: 0.45, delay: i * 0.03 + k * 0.04, ease: 'easeOut' }}
                  />
                ))}
              </div>
              <span className="bar-lab">{d.label}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

const BUCKET_ICON: Record<string, typeof Route> = {
  'Vias e calçadas': Route,
  'Iluminação e sinalização': Lightbulb,
  'Limpeza urbana': Trash2,
  'Poda e árvores': TreePine,
  'Água e drenagem': Droplets,
};

function Breakdown() {
  const max = Math.max(...demandBreakdown.map((d) => d.pct));
  return (
    <ul className="breakdown">
      {demandBreakdown.map(({ label, pct }) => {
        const Icon = BUCKET_ICON[label] ?? Shapes;
        return (
          <li key={label}>
            <Icon size="1.2em" className="muted" />
            <span className="bd-label">{label}</span>
            <span className="bd-bar">
              <i style={{ width: `${(pct / max) * 100}%` }} />
            </span>
            <b>{pct}%</b>
          </li>
        );
      })}
    </ul>
  );
}

// ================= BAIRRO =================
function BairroView({ region, onService }: { region: Region; onService(p: Poi): void }) {
  const items = poisInRegion(region.id).sort((a, b) => b.level - a.level);
  return (
    <>
      <header className="view-head">
        <span className="eyebrow">Bairro</span>
        <h1>{region.name}</h1>
        <PressureLine value={region.demand} />
      </header>

      <div className="bairro-hero">
        <Gauge value={region.demand} color={pressureColor(region.demand)} />
        <div className="stats">
          <Stat Icon={MapPin} value={fmt(region.openTickets)} label="ocorrências" />
          <Stat Icon={Clock} value={`${dec(region.avgResponseH)}h`} label="resposta média" />
          <Stat Icon={Users} value={fmt(region.population)} label="habitantes" />
          <Stat Icon={Smile} value={`${region.satisfaction}%`} label="satisfação" />
        </div>
      </div>

      <section className="sec">
        <h2>Serviços no bairro · {items.length}</h2>
        {items.length === 0 ? (
          <p className="empty">Nenhum serviço registrado neste bairro agora.</p>
        ) : (
          <ul className="services">
            {items.map((p) => (
              <li key={p.id}>
                <ServiceRow poi={p} onClick={() => onService(p)} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Stat({ Icon, value, label }: { Icon: typeof MapPin; value: string; label: string }) {
  return (
    <div className="stat">
      <Icon size="1.1em" />
      <b>{value}</b>
      <span>{label}</span>
    </div>
  );
}

function Gauge({ value, color }: { value: number; color: string }) {
  const c = Math.PI * 44;
  return (
    <div className="gauge">
      <svg viewBox="0 0 110 62">
        <path d="M11 56 A44 44 0 0 1 99 56" className="gauge-bg" />
        <motion.path
          d="M11 56 A44 44 0 0 1 99 56"
          className="gauge-fg"
          style={{ stroke: color }}
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - value) }}
          transition={{ duration: 0.9, ease: 'easeOut' }}
        />
      </svg>
      <div className="gauge-num">
        <b>{Math.round(value * 100)}</b>
        <span>pressão</span>
      </div>
    </div>
  );
}

function ServiceRow({ poi, onClick }: { poi: Poi; onClick(): void }) {
  const meta = CATEGORY_META[poi.category];
  const Icon = LAYER_ICON[poi.category];
  return (
    <button className="row" onClick={onClick} style={{ '--c': meta.color } as React.CSSProperties}>
      <span className="cat-tile">
        <Icon size="1.25em" />
      </span>
      <span className="row-txt">
        <b>{poi.name}</b>
        <small>
          {meta.label} · {poi.status}
          {poi.category === 'zeladoria' ? ` · ${ago(poi.minutesAgo)}` : ''}
        </small>
      </span>
      <ChevronRight size="1.2em" className="muted" />
    </button>
  );
}

// ================= SERVIÇO =================
const STEPS = ['Recebida', 'Em atendimento', 'Concluída'];

function ServiceView({ poi, street, region, onSpotlight }: { poi: Poi; street?: string; region: Region | null; onSpotlight(p: Poi): void }) {
  const meta = CATEGORY_META[poi.category];
  const Icon = LAYER_ICON[poi.category];
  const step = poi.status === 'Aberta' ? 0 : poi.status === 'Concluída' ? 2 : 1;
  return (
    <div style={{ '--c': meta.color } as React.CSSProperties}>
      <header className="view-head">
        <span className="eyebrow cat">
          <span className="cat-tile sm">
            <Icon size="1em" />
          </span>
          {meta.label}
        </span>
        <h1>{poi.name}</h1>
        <p className="where">
          <MapPin size="1em" />
          {[street === undefined ? 'Localizando a rua…' : street, region?.name].filter(Boolean).join(' · ') || 'Local sem endereço'}
        </p>
      </header>

      {poi.category === 'zeladoria' ? (
        <ol className="steps" aria-label="Andamento">
          {STEPS.map((s, i) => (
            <li key={s} className={i < step ? 'done' : i === step ? 'now' : ''}>
              <span className="step-dot">{i < step ? <Check size="0.9em" /> : i + 1}</span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
      ) : (
        <div className="status-line">
          <span className="status-chip">{poi.status}</span>
          {(poi.category === 'obras' || poi.category === 'saude') && (
            <div className="progress">
              <motion.i initial={{ width: 0 }} animate={{ width: `${poi.level * 100}%` }} transition={{ duration: 0.8, ease: 'easeOut' }} />
              <span>
                {Math.round(poi.level * 100)}% {poi.category === 'obras' ? 'concluída' : 'de ocupação'}
              </span>
            </div>
          )}
        </div>
      )}

      <button className="cta" onClick={() => onSpotlight(poi)}>
        <Crosshair size="1.3em" />
        Mostrar no mapa
      </button>

      <dl className="facts">
        {poi.category === 'zeladoria' && (
          <div>
            <dt>Aberta</dt>
            <dd>{ago(poi.minutesAgo)}</dd>
          </div>
        )}
        {poi.facts.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

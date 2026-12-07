import { Expand, House, Minus, PanelRightClose, PanelRightOpen, Pause, Play, Plus } from 'lucide-react';

interface Props {
  onZoom(d: 1 | -1): void;
  onHome(): void;
  satellite: boolean;
  onSatellite(): void;
  touring: boolean;
  onTour(): void;
  panelOpen: boolean;
  onPanel(): void;
}

// Coluna única de controles, na altura da mão.
export function MapControls({ onZoom, onHome, satellite, onSatellite, touring, onTour, panelOpen, onPanel }: Props) {
  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.();
  };
  return (
    <div className="controls">
      <button className={`ctrl solo ${panelOpen ? '' : 'on'}`} onClick={onPanel} aria-label={panelOpen ? 'Esconder painel' : 'Mostrar painel'} aria-expanded={panelOpen}>
        {panelOpen ? <PanelRightClose size="1.3em" /> : <PanelRightOpen size="1.3em" />}
      </button>
      <div className="ctrl-group">
        <button className="ctrl" onClick={() => onZoom(1)} aria-label="Aproximar">
          <Plus size="1.4em" />
        </button>
        <button className="ctrl" onClick={() => onZoom(-1)} aria-label="Afastar">
          <Minus size="1.4em" />
        </button>
      </div>
      <button className="ctrl solo" onClick={onHome} aria-label="Cidade inteira">
        <House size="1.3em" />
      </button>
      <button className={`ctrl solo ${touring ? 'on' : ''}`} onClick={onTour} aria-label={touring ? 'Parar tour' : 'Tour automático'}>
        {touring ? <Pause size="1.3em" /> : <Play size="1.3em" />}
      </button>
      <button className={`ctrl solo txt ${satellite ? 'on' : ''}`} onClick={onSatellite} aria-label="Alternar satélite 3D">
        {satellite ? 'Mapa' : 'Satélite'}
      </button>
      <button className="ctrl solo" onClick={fullscreen} aria-label="Tela cheia">
        <Expand size="1.2em" />
      </button>
    </div>
  );
}

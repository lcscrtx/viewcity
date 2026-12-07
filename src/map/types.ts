import type { Category, LngLat, Poi, Region } from '../data/mock';

export type LayerId = Category | 'demanda';

export type Selection =
  | { kind: 'poi'; poi: Poi; region: Region | null; street?: string }
  | { kind: 'place'; lngLat: LngLat; region: Region | null };

export interface MapHandle {
  flyTo(lngLat: LngLat, opts?: { zoom?: number; duration?: number }): void;
  home(): void;
  zoom(delta: 1 | -1): void;
  /** destaca o serviço: câmera orbita, ondas no chão, rua pulsa */
  spotlight(poi: Poi): void;
  /** gira a câmera em torno do ponto atual (modo ambiente da TV) */
  setAmbient(on: boolean): void;
}

export interface MapProps {
  layers: Set<LayerId>;
  selection: Selection | null;
  onSelect(sel: Selection | null): void;
  onTap(x: number, y: number): void;
  onInteract(): void;
}

import limite from '../data/limite-jp.json';

// Configuração da cidade. Trocar aqui para outro município.
export const CITY = {
  name: 'João Pessoa',
  uf: 'PB',
  /** entre o Centro (Lagoa) e a orla */
  center: [-34.856, -7.118] as [number, number],
  zoom: 14.4,
  pitch: 62,
  bearing: 70,
  /** raio (km) da área coberta pelos dados simulados */
  radiusKm: 4.6,
  /** raio (km) de cada hexágono de região */
  hexKm: 0.55,
  weather: '29° · ensolarado',
};

/** limite oficial do município (IBGE, malha 2507507) */
export const BOUNDARY = (limite as unknown as { features: { geometry: { coordinates: [number, number][][] } }[] }).features[0].geometry.coordinates[0];

/** caixa que a câmera não pode deixar: [oeste, sul, leste, norte] com folga */
export const BOUNDS: [[number, number], [number, number]] = [
  [-35.02, -7.29],
  [-34.74, -7.01],
];

/** ponto dentro do município (ray casting) — evita dados no mar ou fora da cidade */
export function isLand(lng: number, lat: number) {
  let inside = false;
  for (let i = 0, j = BOUNDARY.length - 1; i < BOUNDARY.length; j = i++) {
    const [xi, yi] = BOUNDARY[i];
    const [xj, yj] = BOUNDARY[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export const GOOGLE_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';

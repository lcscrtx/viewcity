// Glifos Figtree para os textos desenhados pelo MapLibre (nomes de bairro e rua).
// O MapLibre não usa a fonte da página: pede arquivos .pbf de glifos SDF. Aqui eles são gerados
// na hora, no próprio navegador, com a Figtree local (@fontsource-variable/figtree) e o TinySDF.
// No estilo: glyphs = 'figtree://{fontstack}/{range}', text-font = ['Figtree Regular'] / ['Figtree SemiBold'].
import { addProtocol } from 'maplibre-gl';
import TinySDF from '@mapbox/tiny-sdf';

const FAMILY = 'Figtree Variable';
const WEIGHTS: Record<string, number> = { Regular: 400, Medium: 500, SemiBold: 600, Bold: 700 };

// ---------- protobuf mínimo (formato glyphs.proto do MapLibre) ----------
class Pbf {
  bytes: number[] = [];
  varint(n: number) {
    n >>>= 0;
    while (n > 127) {
      this.bytes.push((n & 127) | 128);
      n >>>= 7;
    }
    this.bytes.push(n);
  }
  tag(field: number, wire: number) {
    this.varint((field << 3) | wire);
  }
  uint(field: number, v: number) {
    this.tag(field, 0);
    this.varint(v);
  }
  sint(field: number, v: number) {
    this.tag(field, 0);
    this.varint((v << 1) ^ (v >> 31));
  }
  bytesField(field: number, b: ArrayLike<number>) {
    this.tag(field, 2);
    this.varint(b.length);
    for (let i = 0; i < b.length; i++) this.bytes.push(b[i]);
  }
  string(field: number, s: string) {
    this.bytesField(field, new TextEncoder().encode(s));
  }
  message(field: number, inner: Pbf) {
    this.bytesField(field, inner.bytes);
  }
}

const sdfCache = new Map<number, TinySDF>();
const sdfFor = (weight: number) => {
  let s = sdfCache.get(weight);
  if (!s) {
    // mesmos parâmetros dos glifos de servidor do MapLibre: 24px, buffer 3, raio 8
    s = new TinySDF({ fontSize: 24, buffer: 3, radius: 8, cutoff: 0.25, fontFamily: `'${FAMILY}', sans-serif`, fontWeight: weight });
    sdfCache.set(weight, s);
  }
  return s;
};

async function buildRange(fontstack: string, start: number, end: number) {
  const weightName = fontstack.split(',')[0].trim().replace(/^Figtree\s*/, '') || 'Regular';
  const weight = WEIGHTS[weightName] ?? 400;
  await document.fonts.load(`${weight} 24px '${FAMILY}'`);
  const sdf = sdfFor(weight);
  const stack = new Pbf();
  stack.string(1, fontstack);
  stack.string(2, `${start}-${end}`);
  for (let id = start; id <= end; id++) {
    // só os blocos com texto latino/pontuação; o resto vai vazio
    if (id < 32 || (id > 126 && id < 160) || id > 0x24ff) continue;
    const g = sdf.draw(String.fromCharCode(id));
    const glyph = new Pbf();
    glyph.uint(1, id);
    if (g.glyphWidth > 0 && g.glyphHeight > 0) glyph.bytesField(2, g.data);
    glyph.uint(3, g.glyphWidth);
    glyph.uint(4, g.glyphHeight);
    glyph.sint(5, Math.round(g.glyphLeft));
    glyph.sint(6, Math.round(g.glyphTop - 27));
    glyph.uint(7, Math.round(g.glyphAdvance));
    stack.message(3, glyph);
  }
  const root = new Pbf();
  root.message(1, stack);
  return new Uint8Array(root.bytes).buffer;
}

const cache = new Map<string, Promise<ArrayBuffer>>();
let registered = false;

export function registerFigtreeGlyphs() {
  if (registered) return;
  registered = true;
  addProtocol('figtree', async (params) => {
    // figtree://Figtree SemiBold/0-255
    const m = decodeURIComponent(params.url).match(/^figtree:\/\/(.+)\/(\d+)-(\d+)/);
    if (!m) throw new Error(`URL de glifo inválida: ${params.url}`);
    const key = `${m[1]}|${m[2]}`;
    if (!cache.has(key)) cache.set(key, buildRange(m[1], Number(m[2]), Number(m[3])));
    return { data: await cache.get(key)! };
  });
}

// Pino 3D padrão do produto, igual nos dois mapas (maquete e satélite).
// Gera SVG: no mapa claro vai inline; no Google 3D vai como <img> dentro do marcador.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { LucideIcon } from 'lucide-react';
import figtreeLatin from '@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2?inline';

const INK = '#0d0f14'; // --hx-color-ink-950
const FONT = `'Figtree Variable', 'Figtree', 'Segoe UI', system-ui, sans-serif`;
// no Google 3D o pino vira <img>, que não enxerga as fontes da página: a Figtree vai embutida no SVG
const EMBED_FONT = `<style>@font-face{font-family:'Figtree Variable';font-weight:300 900;src:url(${figtreeLatin}) format('woff2');}</style>`;
let uid = 0;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

let ctx: CanvasRenderingContext2D | null = null;
function textWidth(text: string, px: number, weight: number) {
  ctx ??= document.createElement('canvas').getContext('2d');
  if (!ctx) return text.length * px * 0.62;
  ctx.font = `${weight} ${px}px ${FONT}`;
  return ctx.measureText(text).width * 1.06 + text.length * px * 0.06; // + letter-spacing
}

function icon(Icon: LucideIcon, size: number, x: number, y: number) {
  return renderToStaticMarkup(createElement(Icon, { size, color: '#ffffff', strokeWidth: 2.4 })).replace('<svg ', `<svg x="${x}" y="${y}" `);
}

export interface PinGraphic {
  svg: string;
  w: number;
  h: number;
}

/** Etiqueta do pino: cápsula escura com borda que brilha, ícone, título e valor. */
export function labelPin(o: { Icon: LucideIcon; color: string; title: string; value?: string; embedFont?: boolean }): PinGraphic {
  const id = `pg${uid++}`;
  const H = 52;
  const m = 8; // margem para o brilho
  const ic = 36;
  const title = esc(o.title.toUpperCase());
  const value = o.value ? esc(o.value.toUpperCase()) : '';
  const tw = textWidth(o.title.toUpperCase(), 15, 600);
  const vw = o.value ? textWidth(o.value.toUpperCase(), 15, 700) : 0;
  const W = Math.ceil(8 + ic + 12 + tw + (value ? 12 + vw : 0) + 20);
  const cy = m + H / 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W + m * 2}" height="${H + m * 2}" viewBox="0 0 ${W + m * 2} ${H + m * 2}">
<defs>${o.embedFont ? EMBED_FONT : ''}<filter id="${id}" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="3.5"/></filter></defs>
<rect x="${m}" y="${m}" width="${W}" height="${H}" rx="${H / 2}" fill="none" stroke="${o.color}" stroke-width="5" stroke-opacity="0.55" filter="url(#${id})"/>
<rect x="${m}" y="${m}" width="${W}" height="${H}" rx="${H / 2}" fill="${INK}" fill-opacity="0.92" stroke="${o.color}" stroke-width="2"/>
<circle cx="${m + 8 + ic / 2}" cy="${cy}" r="${ic / 2}" fill="${o.color}"/>
${icon(o.Icon, 18, m + 8 + ic / 2 - 9, cy - 9)}
<text x="${m + 8 + ic + 12}" y="${cy + 5.5}" fill="#ffffff" font-family="${FONT}" font-size="15" font-weight="600" letter-spacing="0.9">${title}</text>
${value ? `<text x="${m + 8 + ic + 12 + tw + 12}" y="${cy + 5.5}" fill="${o.color}" font-family="${FONT}" font-size="15" font-weight="700" letter-spacing="0.9">${value}</text>` : ''}
</svg>`;
  return { svg, w: W + m * 2, h: H + m * 2 };
}

/** Ponto não selecionado: círculo branco com anel da categoria (mesmo desenho da camada do mapa claro). */
export function dotPin(color: string): PinGraphic {
  const s = 30;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">
<circle cx="15" cy="15" r="11" fill="#ffffff" stroke="${color}" stroke-width="4"/>
<circle cx="15" cy="15" r="4" fill="${color}"/>
</svg>`;
  return { svg, w: s, h: s };
}

export const svgDataUri = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** <template><img></template> para o conteúdo de um marcador do Google 3D */
export function googlePinContent(g: PinGraphic) {
  const tpl = document.createElement('template');
  const img = document.createElement('img');
  img.src = svgDataUri(g.svg);
  img.width = g.w;
  img.height = g.h;
  tpl.content.append(img);
  return tpl;
}

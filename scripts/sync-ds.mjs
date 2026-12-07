// Copia do design system Hexagon (../cubo-ds) o que o app usa: tokens e marcas.
// Rodar depois de mudar o DS:  npm run sync:ds
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ds = resolve(process.env.CUBO_DS ?? resolve(root, '../cubo-ds'));

const files = [
  ['dist/tokens.css', 'src/ds/hexagon-tokens.css'],
  ['site/public/brand/cidade-conectada-marca.svg', 'public/brand/cidade-conectada-marca.svg'],
  ['site/public/brand/cidade-conectada-logo.svg', 'public/brand/cidade-conectada-logo.svg'],
  ['site/public/favicon.svg', 'public/favicon.svg'],
];

if (!existsSync(ds)) {
  console.error(`Design system não encontrado em ${ds}. Defina CUBO_DS com o caminho.`);
  process.exit(1);
}
for (const [from, to] of files) {
  const dst = resolve(root, to);
  mkdirSync(dirname(dst), { recursive: true });
  copyFileSync(resolve(ds, from), dst);
  console.log(`✓ ${from} → ${to}`);
}

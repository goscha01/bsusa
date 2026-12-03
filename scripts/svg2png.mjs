import { Resvg } from '@resvg/resvg-js';
import { readFileSync, writeFileSync } from 'node:fs';
import { argv } from 'node:process';

const [,, input, output, widthArg] = argv;
if (!input || !output) {
  console.error('usage: node scripts/svg2png.mjs <in.svg> <out.png> [width]');
  process.exit(2);
}
const width = widthArg ? parseInt(widthArg, 10) : 512;
const svg = readFileSync(input);
const r = new Resvg(svg, { fitTo: { mode: 'width', value: width }, font: { loadSystemFonts: false } });
writeFileSync(output, r.render().asPng());
console.log(`${output}: ${r.render().asPng().length} bytes @ ${width}px wide`);

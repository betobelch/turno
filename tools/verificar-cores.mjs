// Confere os ímãs: contraste do texto (AA) e distância entre as cores em visão normal e em
// simulação de daltonismo (Machado et al., 2009), medida em OKLab x 100.
import { readFileSync } from 'node:fs';

const css = readFileSync('src/styles/_tokens.scss', 'utf8');
const token = (name) => css.match(new RegExp(`--${name}: (#[0-9a-f]{6});`))[1];
const names = ['mustard', 'terracotta', 'slate', 'moss'];
const MIN_DISTANCE = 8;
const VISION = {
  normal: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

const linear = (hex) =>
  [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const contrast = (a, b) => {
  const [hi, lo] = [luminance(linear(a)), luminance(linear(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const oklab = ([r, g, b]) => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};

let failed = false;
const report = (ok, text) => {
  failed ||= !ok;
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${text}`);
};

for (const name of [...names, 'plum', 'teal']) {
  const ratio = contrast(token(name), token('magnet-ink'));
  report(ratio >= 4.5, `texto sobre ${name}: ${ratio.toFixed(1)}:1`);
}
for (const [vision, matrix] of Object.entries(VISION)) {
  const seen = names.map((name) => {
    const rgb = linear(token(name));
    return oklab(
      matrix.map((row) =>
        Math.max(
          0,
          row.reduce((sum, x, i) => sum + x * rgb[i], 0),
        ),
      ),
    );
  });
  let worst = [Infinity, ''];
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const distance = 100 * Math.hypot(...seen[i].map((x, k) => x - seen[j][k]));
      if (distance < worst[0]) worst = [distance, `${names[i]} e ${names[j]}`];
    }
  }
  report(
    worst[0] >= MIN_DISTANCE,
    `${vision}: par mais próximo ${worst[1]}, ${worst[0].toFixed(1)}`,
  );
}
process.exit(failed ? 1 : 0);

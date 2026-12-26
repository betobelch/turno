// Extrai do Lucide (licença ISC) só os ícones usados e grava src/app/shared/ui/icons.ts.
import { readFileSync, writeFileSync } from 'node:fs';

const NAMES =
  `calendar-days clock arrow-left-right users sliders-horizontal chart-column history log-out menu x
chevron-left chevron-right chevron-down undo-2 redo-2 copy trash-2 pencil plus check triangle-alert octagon-x
printer download search sun moon send lock hand repeat info loader-circle user building-2 map-pin layers
languages flask-conical rotate-ccw calendar-off keyboard clipboard-list badge-check wifi-off`
    .split(/\s+/)
    .filter(Boolean);

const entries = NAMES.map((name) => {
  const svg = readFileSync(`node_modules/lucide-static/icons/${name}.svg`, 'utf8');
  const body = svg
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<svg[\s\S]*?>/, '')
    .replace('</svg>', '')
    .replace(/\s*\n\s*/g, '')
    .replace(/ \/>/g, '/>');
  return `  '${name}': '${body}',`;
});

writeFileSync(
  'src/app/shared/ui/icons.ts',
  `// Gerado por tools/gerar-icones.mjs a partir do Lucide (licença ISC). Não editar à mão.\nexport const ICONS = {\n${entries.join('\n')}\n} as const;\n\nexport type IconName = keyof typeof ICONS;\n`,
);

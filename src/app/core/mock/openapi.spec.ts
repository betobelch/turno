import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { MockBackend } from './mock-backend';
import { createSeed } from './seed';

interface Schema {
  required?: string[];
  properties?: Record<string, unknown>;
}

const contract = parse(readFileSync('docs/openapi.yaml', 'utf8')) as {
  paths: Record<string, Record<string, { 'x-so-no'?: string }>>;
  components: { schemas: Record<string, Schema> };
};

it('o simulador e o contrato OpenAPI têm as mesmas rotas', () => {
  const backend = new MockBackend({ load: () => null, save: () => undefined });
  const mocked = backend.routes.map((r) => `${r.method} ${r.path.replace(/:(\w+)/g, '{$1}')}`);
  const collections = ['units', 'sectors', 'posts', 'skills', 'employees', 'shifts', 'needs'];
  const documented = Object.entries(contract.paths).flatMap(([path, item]) =>
    Object.keys(item)
      .filter((key) => key !== 'parameters' && item[key]?.['x-so-no'] !== 'servidor')
      .flatMap((method) =>
        (path.includes('{collection}') ? collections : ['']).map(
          (name) => `${method.toUpperCase()} ${path.replace('{collection}', name)}`,
        ),
      ),
  );
  expect(mocked.sort()).toEqual(documented.sort());
});

it('os dados de demonstração têm exatamente os campos do contrato', () => {
  const seed = createSeed('2026-12-29', '2026-12-29T10:00:00Z');
  const samples = {
    Unit: seed.units,
    Sector: seed.sectors,
    Post: seed.posts,
    Skill: seed.skills,
    Employee: seed.employees,
    ShiftTemplate: seed.shifts,
    CoverageNeed: seed.needs,
    RuleSetting: seed.rules,
    Assignment: seed.assignments,
    WeekSchedule: seed.weeks,
    SwapRequest: seed.swaps,
    AuditEntry: seed.audit,
  };
  for (const [name, items] of Object.entries(samples)) {
    const fields = Object.keys(contract.components.schemas[name]?.properties ?? {}).sort();
    for (const item of items) expect(Object.keys(item).sort(), name).toEqual(fields);
  }
});

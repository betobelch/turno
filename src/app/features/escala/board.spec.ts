import { screen, waitFor, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { DRAFT, openPage } from '../../../testing/setup';
import { addDays } from '../../domain/time';
import { Board } from './board';

const monday = addDays(DRAFT, 7);
const label = (person: string, day: string) => new RegExp(`^${person}, .*${day}`);
const cell = (person: string, day: string) => screen.findByLabelText(label(person, day));
const focused = (person: string, day: string) =>
  waitFor(() => expect(screen.getByLabelText(label(person, day))).toHaveFocus());

describe('quadro pelo teclado', () => {
  it('pega um turno da calha, anda com as setas, solta e explica a recusa', async () => {
    const user = userEvent.setup();
    await openPage(Board, 'manager', `/escala?data=${monday}`);
    await cell('Caio Nogueira', '18 de janeiro');

    await user.click(screen.getByRole('button', { name: /Pegar o turno.*Tarde/ }));
    await focused('Caio Nogueira', '18 de janeiro');
    await user.keyboard('{Enter}');
    expect(await cell('Caio Nogueira', '18 de janeiro')).toHaveAccessibleName(/Tarde: T 14:00/);
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: /Pegar o turno.*Manhã/ }));
    await focused('Caio Nogueira', '18 de janeiro');
    await user.keyboard('{ArrowRight}');
    expect(await screen.findByText(/Só 8h de descanso/)).toBeVisible();
    await focused('Caio Nogueira', '19 de janeiro');
    await user.keyboard('{Enter}');
    expect(await cell('Caio Nogueira', '19 de janeiro')).toHaveAccessibleName(/Sem turno/);
  });
});

it('a pendência leva o foco para a célula', async () => {
  const user = userEvent.setup();
  Element.prototype.scrollIntoView = vi.fn();
  await openPage(Board, 'manager', `/escala?data=${DRAFT}`);
  await cell('Caio Nogueira', '14 de janeiro');
  await user.click(screen.getByRole('button', { name: /Pendências/ }));
  await user.click(await screen.findByRole('button', { name: /Neusa Coutinho.*Habilitação D/ }));
  await focused('Neusa Coutinho', '12 de janeiro');
});

it('o filtro de cargo vem da URL', async () => {
  await openPage(Board, 'manager', `/escala?data=${DRAFT}&cargo=Porteiro`);
  await cell('Neusa Coutinho', '11 de janeiro');
  const rows = within(screen.getByRole('grid')).getAllByRole('rowheader');
  // Três porteiros e a linha de cobertura.
  expect(rows).toHaveLength(4);
});

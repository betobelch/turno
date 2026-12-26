import { screen, waitFor, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { openPage } from '../../testing/setup';
import { Dialogs } from '../shared/ui/dialog';
import { Dialog } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { EmployeeForm } from './cadastros/employee-form';
import { Employees } from './cadastros/employees';
import { ShiftForm } from './cadastros/shift-form';
import { DayPanel } from './painel/day-panel';
import { Reports } from './relatorios/reports';
import { MySchedule } from './trocas/my-schedule';
import { Swaps } from './trocas/swaps';

describe('cadastros', () => {
  // Um diálogo aberto esconde o resto da página de quem usa leitor de tela, e dos testes.
  afterEach(() => {
    TestBed.inject(Dialog).closeAll();
    TestBed.tick();
  });

  it('liga o erro ao campo e só valida o que foi tocado', async () => {
    const user = userEvent.setup();
    await openPage(Employees, 'admin');
    TestBed.inject(Dialogs).open(ShiftForm, null);
    const name = await screen.findByLabelText('Nome');
    expect(name).not.toHaveAttribute('aria-invalid');
    await user.type(name, 'manhã');
    await user.clear(screen.getByLabelText('Fim'));
    await user.type(screen.getByLabelText('Fim'), '08:00');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(name).toHaveAccessibleDescription('Já existe um cadastro com este valor.');
    expect(screen.getByLabelText('Fim')).toHaveAccessibleDescription(
      'O fim precisa ser diferente do início.',
    );
  });

  it('acusa períodos bloqueados que se sobrepõem', async () => {
    const user = userEvent.setup();
    await openPage(Employees, 'admin');
    TestBed.inject(Dialogs).open(EmployeeForm, null);
    const add = await screen.findByRole('button', { name: 'Bloquear período' });
    await user.click(add);
    await user.click(add);
    const [from1, from2] = screen.getAllByLabelText('De') as [HTMLElement, HTMLElement];
    const [to1, to2] = screen.getAllByLabelText('Até') as [HTMLElement, HTMLElement];
    await user.type(from1, '2027-01-01');
    await user.type(to1, '2027-01-10');
    await user.type(from2, '2027-01-10');
    await user.type(to2, '2027-01-12');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(from2).toHaveAccessibleDescription('Este período se sobrepõe a outro.');
  });

  it('busca com espera e mostra só quem combina', async () => {
    const user = userEvent.setup();
    await openPage(Employees, 'admin');
    await screen.findByRole('rowheader', { name: /Caio Nogueira/ });
    await user.type(screen.getByLabelText('Buscar'), 'livia');
    await waitFor(() => expect(screen.getAllByRole('rowheader')).toHaveLength(1));
    expect(screen.getByRole('rowheader', { name: /Lívia Prado/ })).toBeVisible();
  });
});

describe('trocas', () => {
  it('impede aprovar a troca que fere uma regra e aprova a que passa', async () => {
    const user = userEvent.setup();
    await openPage(Swaps, 'manager');
    const [blocked, fine] = await waitFor(() => {
      const buttons = screen.getAllByRole('button', { name: 'Aprovar' });
      expect(buttons).toHaveLength(2);
      return buttons as [HTMLElement, HTMLElement];
    });
    expect(blocked).toBeDisabled();
    expect(screen.getByText(/Rosana Freire: Só 8h de descanso/)).toBeVisible();
    await user.click(fine);
    await waitFor(() => expect(screen.getAllByText('Aprovada')).toHaveLength(2));
  });

  it('mostra ao funcionário só as semanas publicadas', async () => {
    await openPage(MySchedule, 'norte-operacao-01');
    expect(await screen.findAllByText('Ainda não publicada.')).toHaveLength(2);
    // Hoje e o que já passou não podem ser trocados.
    expect(screen.queryByRole('button', { name: /29 de dezembro/ })).toBeNull();
    expect(screen.getByRole('button', { name: /30 de dezembro/ })).toBeVisible();
  });
});

it('o painel do dia separa quem está, quem entra e onde falta', async () => {
  await openPage(DayPanel, 'manager');
  const section = async (name: string) =>
    within((await screen.findByRole('heading', { name })).closest('section') as HTMLElement);
  expect((await section('Trabalhando agora')).getByText('Caio Nogueira')).toBeVisible();
  expect((await section('Entram às 14:00')).getByText('Joel Sampaio')).toBeVisible();
  expect((await section('Falta cobertura')).getAllByText('Falta 1 pessoa').length).toBeGreaterThan(
    0,
  );
});

it('o relatório ordena pela coluna escolhida', async () => {
  const user = userEvent.setup();
  await openPage(Reports, 'manager');
  await user.click(await screen.findByRole('button', { name: 'Horas noturnas' }));
  const [first] = screen.getAllByRole('rowheader');
  expect(['Bruna Vidigal', 'Ítalo Ramos']).toContain(first?.textContent?.trim());
  expect(screen.getByRole('columnheader', { name: 'Horas noturnas' })).toHaveAttribute(
    'aria-sort',
    'descending',
  );
});

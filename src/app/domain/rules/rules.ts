import type { RuleId, Violation } from '../models';
import {
  DAY,
  addDays,
  dayNumber,
  daysBetween,
  overlapMinutes,
  weekStartOf,
  weekdayOf,
  workedMinutes,
} from '../time';
import type { Rule, RuleInput, TimelineItem } from './context';

function violation(
  { employee, setting }: RuleInput,
  item: TimelineItem,
  key: string,
  rest: Partial<Violation> & Pick<Violation, 'excess'>,
): Violation {
  return {
    key: `${setting.rule}|${employee.id}|${key}`,
    rule: setting.rule,
    severity: setting.severity,
    employeeId: employee.id,
    date: item.date,
    assignmentIds: [item.assignment.id],
    ...rest,
  };
}

function byWeek(timeline: readonly TimelineItem[]): Map<string, TimelineItem[]> {
  const weeks = new Map<string, TimelineItem[]>();
  for (const item of timeline) {
    const week = weekStartOf(item.date);
    const items = weeks.get(week);
    if (items) items.push(item);
    else weeks.set(week, [item]);
  }
  return weeks;
}

/** Tempo entre o fim de uma jornada e o início da seguinte. */
const minRest: Rule = (input) => {
  const limit = (input.setting.value ?? 0) * 60;
  const found: Violation[] = [];
  for (let i = 1; i < input.timeline.length; i++) {
    const previous = input.timeline[i - 1] as TimelineItem;
    const current = input.timeline[i] as TimelineItem;
    const actual = current.start - previous.end;
    // Sobreposição é outro problema, tratado à parte.
    if (actual < 0 || actual >= limit) continue;
    found.push(
      violation(input, current, `${previous.date}|${current.date}`, {
        excess: limit - actual,
        actual,
        limit,
        otherDate: previous.date,
        assignmentIds: [previous.assignment.id, current.assignment.id],
      }),
    );
  }
  return found;
};

/**
 * Folga semanal: a maior pausa contínua da semana precisa chegar ao mínimo. Uma pausa conta
 * inteira na semana em que começa, mesmo que termine na segunda seguinte (é o caso de quem
 * sai do turno da noite no domingo de manhã). Se começou antes, conta só a parte desta semana.
 */
const weeklyRest: Rule = (input) => {
  const limit = (input.setting.value ?? 0) * 60;
  const { timeline } = input;
  const found: Violation[] = [];
  for (const [week, items] of byWeek(timeline)) {
    const start = dayNumber(week) * DAY;
    const end = start + 7 * DAY;
    let longest = 0;
    let previousEnd = -Infinity;
    for (let i = 0; i <= timeline.length; i++) {
      const next = timeline[i];
      const nextStart = next?.start ?? Infinity;
      const rest =
        previousEnd >= start && previousEnd < end
          ? nextStart - previousEnd
          : Math.min(nextStart, end) - Math.max(previousEnd, start);
      longest = Math.max(longest, rest);
      previousEnd = Math.max(previousEnd, next?.end ?? Infinity);
    }
    if (longest >= limit) continue;
    found.push(
      violation(input, items.at(-1) as TimelineItem, week, {
        excess: limit - longest,
        actual: longest,
        limit,
        assignmentIds: items.map((item) => item.assignment.id),
      }),
    );
  }
  return found;
};

/** Horas da semana, sem os intervalos, contadas no dia em que o turno começa. */
const maxWeeklyHours: Rule = (input) => {
  const limit = (input.setting.value ?? 0) * 60;
  const found: Violation[] = [];
  for (const [week, items] of byWeek(input.timeline)) {
    let actual = 0;
    let crossing: TimelineItem | undefined;
    for (const item of items) {
      actual += workedMinutes(item.shift);
      if (actual > limit) crossing ??= item;
    }
    if (!crossing) continue;
    found.push(
      violation(input, crossing, week, {
        excess: actual - limit,
        actual,
        limit,
        assignmentIds: items.map((item) => item.assignment.id),
      }),
    );
  }
  return found;
};

/** Dias seguidos com turno, sem parar na virada da semana ou do mês. */
const maxConsecutiveDays: Rule = (input) => {
  const limit = input.setting.value ?? 0;
  const found: Violation[] = [];
  let run: TimelineItem[] = [];
  const close = () => {
    const first = run[0];
    const crossing = run[limit];
    if (first && crossing) {
      found.push(
        violation(input, crossing, first.date, {
          excess: run.length - limit,
          actual: run.length,
          limit,
          assignmentIds: run.map((item) => item.assignment.id),
        }),
      );
    }
  };
  for (const item of input.timeline) {
    const last = run.at(-1);
    if (last?.date === item.date) continue;
    if (last && daysBetween(last.date, item.date) > 1) {
      close();
      run = [];
    }
    run.push(item);
  }
  close();
  return found;
};

const requiredSkill: Rule = (input) =>
  input.timeline.flatMap((item) => {
    const post = input.context.posts.get(item.assignment.postId);
    const missing = (post?.requiredSkillIds ?? []).filter(
      (id) => !input.employee.skillIds.includes(id),
    );
    return missing.length
      ? [
          violation(input, item, `${item.date}|${item.assignment.postId}`, {
            excess: missing.length,
            missingSkillIds: missing,
          }),
        ]
      : [];
  });

/**
 * Folga fixa vale para o dia em que o turno começa. Período bloqueado vale para qualquer dia
 * que o turno toque: o turno da noite da véspera invade a manhã do primeiro dia.
 */
const unavailable: Rule = (input) =>
  input.timeline.flatMap((item) => {
    const dayOff = input.employee.fixedDaysOff.includes(weekdayOf(item.date));
    const blocked = input.employee.unavailabilities.find(
      ({ from, to }) =>
        overlapMinutes(item, {
          start: dayNumber(from) * DAY,
          end: (dayNumber(to) + 1) * DAY,
        }) > 0,
    );
    if (!dayOff && !blocked) return [];
    const otherDate = blocked && blocked.from > item.date ? addDays(item.date, 1) : item.date;
    return [violation(input, item, item.date, { excess: 1, otherDate })];
  });

/** Uma regra nova entra aqui, em RULE_IDS e nos textos. O motor não muda. */
export const RULES: Record<RuleId, Rule> = {
  minRest,
  weeklyRest,
  maxWeeklyHours,
  maxConsecutiveDays,
  requiredSkill,
  unavailable,
};

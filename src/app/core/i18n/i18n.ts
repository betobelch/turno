import { DOCUMENT, Injectable, computed, inject, signal } from '@angular/core';
import { pt } from './pt';

export type MessageKey = keyof typeof pt;
export type Dictionary = Record<MessageKey, string>;
export type Locale = 'pt-BR' | 'en-US';
export type MessageParams = Record<string, string | number>;

type PluralBase<K> = K extends `${infer Base}.one` ? Base : never;
/** Chaves que têm as formas `.one` e `.other`. */
export type PluralKey = PluralBase<MessageKey>;

const STORAGE_KEY = 'turno:locale';

export function interpolate(template: string, params: MessageParams = {}): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in params ? String(params[name]) : whole,
  );
}

/**
 * Tradução em tempo de execução. `t` lê o dicionário de um signal, então os templates
 * se atualizam sozinhos quando o idioma muda. O inglês só é baixado se for usado.
 */
@Injectable({ providedIn: 'root' })
export class I18n {
  private readonly document = inject(DOCUMENT);
  private readonly dictionary = signal<Dictionary>(pt);
  private readonly current = signal<Locale>('pt-BR');

  readonly locale = this.current.asReadonly();

  private readonly formats = computed(() => {
    const locale = this.current();
    const make = (options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options });
    return {
      weekdayShort: make({ weekday: 'short' }),
      weekdayLong: make({ weekday: 'long' }),
      dayMonth: make({ day: '2-digit', month: '2-digit' }),
      full: make({ weekday: 'long', day: 'numeric', month: 'long' }),
      medium: make({ day: 'numeric', month: 'short', year: 'numeric' }),
      month: make({ month: 'long', year: 'numeric' }),
      number: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }),
      // Instantes reais (histórico) usam o fuso de quem está vendo.
      instant: new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' }),
      plural: new Intl.PluralRules(locale),
    };
  });

  readonly t = (key: MessageKey, params?: MessageParams): string =>
    interpolate(this.dictionary()[key], params);

  /** Texto de um valor conhecido, como `of('role', 'admin')`. Chave inexistente não compila. */
  readonly of = <P extends string, N extends string>(
    prefix: P,
    name: N,
    ...rest: `${P}.${N}` extends MessageKey ? [params?: MessageParams] : [missingKey: never]
  ): string => this.t(`${prefix}.${name}` as MessageKey, rest[0]);

  readonly plural = (key: PluralKey, n: number, params: MessageParams = {}): string => {
    const form = this.formats().plural.select(n) === 'one' ? 'one' : 'other';
    return this.t(`${key}.${form}` as MessageKey, { n, ...params });
  };

  /** Formata uma data de calendário (AAAA-MM-DD), sem deslocamento de fuso. */
  readonly date = (
    isoDate: string,
    format: 'weekdayShort' | 'weekdayLong' | 'dayMonth' | 'full' | 'medium' | 'month' = 'medium',
  ): string => {
    const formatter = this.formats()[format];
    return formatter.format(new Date(`${isoDate}T00:00:00Z`)).replace(/\.$/, '');
  };

  /** 0 = domingo. 2023-01-01 foi um domingo. */
  readonly weekday = (day: number, long = false): string =>
    this.date(`2023-01-0${day + 1}`, long ? 'weekdayLong' : 'weekdayShort').replace('.', '');

  readonly instant = (iso: string): string => this.formats().instant.format(new Date(iso));

  readonly number = (value: number): string => this.formats().number.format(value);

  /** "06:00" em pt-BR e "6:00 AM" em en-US. */
  readonly time = (hhmm: string): string => {
    if (this.current() === 'pt-BR') return hhmm;
    const [h = 0, m = 0] = hhmm.split(':').map(Number);
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  };

  /** Minutos para "7h" ou "7h30". */
  readonly hours = (minutes: number): string => {
    const sign = minutes < 0 ? '-' : '';
    const abs = Math.abs(minutes);
    const rest = abs % 60;
    return `${sign}${Math.floor(abs / 60)}h${rest ? String(rest).padStart(2, '0') : ''}`;
  };

  async use(locale: Locale): Promise<void> {
    this.dictionary.set(locale === 'en-US' ? (await import('./en')).en : pt);
    this.current.set(locale);
    this.document.documentElement.lang = locale;
    localStorage.setItem(STORAGE_KEY, locale);
  }

  async restore(): Promise<void> {
    if (localStorage.getItem(STORAGE_KEY) === 'en-US') await this.use('en-US');
  }
}

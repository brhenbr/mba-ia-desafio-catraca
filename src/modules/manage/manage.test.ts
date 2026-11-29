import { describe, expect, it } from 'vitest';
import { html } from '../../core/html.ts';
import type { ModuleContext } from '../../core/types.ts';
import { getManageApi, type ManageSection } from './api.ts';
import { FORM_ERRORS, parseUrlEncoded, readEventForm, toEventInput } from './forms.ts';
import { createSectionRegistry } from './sections.ts';
import { formatStart } from './views/pages.ts';

const section = (id: string, order?: number): ManageSection => ({
  id,
  title: id,
  order,
  render: async () => html``,
});

describe('registro de seções (contratos §5)', () => {
  it('ordena por order (padrão 100) e desempata por id', () => {
    const registry = createSectionRegistry();
    for (const s of [section('example', 900), section('zeta'), section('checkin', 20), section('alfa'), section('dashboard', 10)]) {
      registry.add(s);
    }
    expect(registry.list().map((s) => s.id)).toEqual(['dashboard', 'checkin', 'alfa', 'zeta', 'example']);
  });

  it('id repetido, inválido ou reservado lança erro', () => {
    const registry = createSectionRegistry();
    registry.add(section('checkin'));
    expect(() => registry.add(section('checkin'))).toThrow(/já registrada/);
    for (const id of ['', 'Com Espaço', '../x', 'a/b', ':x', '*', '1abc', 'a'.repeat(41)]) {
      expect(() => registry.add(section(id)), id).toThrow(/id inválido/);
    }
    for (const id of ['publish', 'cancel']) {
      expect(() => registry.add(section(id)), id).toThrow(/reservado/);
    }
  });

  it('depois de selado (aplicação pronta) não aceita seção', () => {
    const registry = createSectionRegistry();
    registry.seal();
    expect(() => registry.add(section('tarde'))).toThrow(/durante register/);
  });

  it('getManageApi lança se manage não registrou', () => {
    expect(() => getManageApi({} as ModuleContext)).toThrow(/dependsOn/);
    const api = {};
    expect(getManageApi({ manage: api } as ModuleContext)).toBe(api);
  });
});

describe('formulário de evento', () => {
  it('lê urlencoded: acentos, +, primeiro valor repetido e sem byte nulo', () => {
    expect(parseUrlEncoded('name=Jazz+no+Por%C3%A3o&name=outro&price=100%2C00&x=a%00b')).toEqual({
      name: 'Jazz no Porão',
      price: '100,00',
      x: 'ab',
    });
    const proto = parseUrlEncoded('__proto__=x');
    expect(Object.getPrototypeOf(proto)).toBe(Object.prototype);
  });

  it('campos ausentes ou que não são texto viram texto vazio', () => {
    const empty = { name: '', location: '', startsAt: '', capacity: '', price: '' };
    expect(readEventForm(undefined)).toEqual(empty);
    expect(readEventForm('texto solto')).toEqual(empty);
    expect(readEventForm({ name: 3, capacity: ['5'] })).toEqual(empty);
  });

  it('converte location em venue, datetime-local em -03:00 e mantém o preço como texto', () => {
    const input = toEventInput(
      { name: 'a', location: 'Bar', startsAt: '2027-03-01T20:00', capacity: ' 5 ', price: '100,00' },
      '-03:00',
    );
    expect(input).toEqual({ name: 'a', venue: 'Bar', startsAt: new Date('2027-03-01T23:00:00Z'), capacity: 5, price: '100,00' });
  });

  it.each(['', '2.5', '-1', '1e3', '0x10', 'cinco', '5,0'])('lotação "%s" vira NaN (F02 rejeita)', (capacity) => {
    const input = toEventInput({ name: 'a', location: 'b', startsAt: '', capacity, price: '1' }, '-03:00');
    expect(input.capacity).toBeNaN();
    expect(input.startsAt.getTime()).toBeNaN();
  });

  it('textos de form-error são os do contrato §15', () => {
    expect(FORM_ERRORS).toEqual({
      invalid_name: 'Informe o nome',
      invalid_venue: 'Informe o local',
      invalid_start: 'A data deve ser futura',
      invalid_capacity: 'Lotação deve ser um inteiro de 1 ou mais',
      invalid_price: 'Preço inválido (até 2 casas, maior que zero)',
      invalid_state: 'Ação não permitida neste estado',
    });
  });

  it('mostra a data no deslocamento do produto', () => {
    expect(formatStart(new Date('2027-03-02T01:30:00Z'), '-03:00')).toBe('01/03/2027 22:30');
  });
});

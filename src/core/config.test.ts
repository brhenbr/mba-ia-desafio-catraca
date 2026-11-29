import { describe, expect, it } from 'vitest';
import { loadConfig, readDemoCredentials } from './config.ts';

const testVars = {
  GATEWAY_DELAY_MS_0001: '150',
  GATEWAY_DELAY_MS_0003: '200',
  CATRACA_GATE_LEVEL: 'fast',
  CATRACA_TEST_TOKEN: 'segredo',
};

describe('config: perfil padrão ignora variáveis de teste (F00-A07, ADR 0007)', () => {
  it('não lê atrasos, token nem nível do gate', () => {
    const c = loadConfig({ ...testVars });
    expect(c.profile).toBe('default');
    expect(c.gatewayDelaysMs).toEqual({});
    expect(c.testToken).toBeUndefined();
    expect(c.gateLevel).toBe('full');
  });

  it('perfil explícito default também ignora', () => {
    const c = loadConfig({ ...testVars, CATRACA_PROFILE: 'default' });
    expect(c.gatewayDelaysMs).toEqual({});
    expect(c.testToken).toBeUndefined();
  });

  it('sem nenhuma variável de pagamento, não há atraso configurado', () => {
    expect(loadConfig({}).gatewayDelaysMs).toEqual({});
  });
});

describe('config: perfil de teste', () => {
  it('lê atrasos por final, token e nível', () => {
    const c = loadConfig({ ...testVars, CATRACA_PROFILE: 'test', GATEWAY_DELAY_MS_DEFAULT: '100' });
    expect(c.gatewayDelaysMs).toEqual({ '0001': 150, '0003': 200, DEFAULT: 100 });
    expect(c.testToken).toBe('segredo');
    expect(c.gateLevel).toBe('fast');
  });

  it('usa token padrão quando não informado', () => {
    expect(loadConfig({ CATRACA_PROFILE: 'test' }).testToken).toBe('catraca-test-token');
  });

  it('rejeita atraso inválido', () => {
    expect(() => loadConfig({ CATRACA_PROFILE: 'test', GATEWAY_DELAY_MS_0001: 'abc' })).toThrow(/inválida/);
    expect(() => loadConfig({ CATRACA_PROFILE: 'test', GATEWAY_DELAY_MS_0001: '-5' })).toThrow(/inválida/);
  });
});

describe('config: demais valores', () => {
  it('rejeita perfil desconhecido', () => {
    expect(() => loadConfig({ CATRACA_PROFILE: 'prod' })).toThrow(/CATRACA_PROFILE/);
  });

  it('chave de parceiro vem da fonte única', () => {
    expect(loadConfig({}).partnerApiKey).toBe(readDemoCredentials().partnerApiKey);
  });

  it('fonte única tem 2 organizadores e 1 participante', () => {
    const c = readDemoCredentials();
    expect(c.organizers).toHaveLength(2);
    expect(c.participant.email).toMatch(/@/);
  });

  it('deslocamento padrão é -03:00 e overrides prevalecem', () => {
    expect(loadConfig({}).utcOffset).toBe('-03:00');
    expect(loadConfig({}, { port: 1234 }).port).toBe(1234);
  });
});

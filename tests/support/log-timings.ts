/**
 * O `responseTime` do log é um número de ponto flutuante medido pelo servidor, e a cauda dele pode
 * repetir os dígitos do cartão de teste (visto: `"responseTime":2.740000000000009` contém
 * `400000000000`). Antes de procurar o cartão nos logs, zera **só** o valor desse campo. Um número com
 * 10 dígitos ou mais antes do ponto (um cartão, por exemplo) não é tocado.
 */
export const withoutTimings = (logs: string): string =>
  logs.replace(/"responseTime":\d{1,9}(?:\.\d+)?(?:e[-+]?\d+)?(?=[,}])/g, '"responseTime":0');

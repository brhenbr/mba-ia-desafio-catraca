const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const OFFSET_RE = /^([+-])(\d{2}):(\d{2})$/;

function offsetMinutes(offset: string): number {
  const m = OFFSET_RE.exec(offset);
  if (!m) throw new Error(`deslocamento inválido: ${offset}`);
  const total = Number(m[2]) * 60 + Number(m[3]);
  return m[1] === '-' ? -total : total;
}

/**
 * Interpreta o valor de um `datetime-local` ("2026-12-01T20:30") no deslocamento fixo
 * do produto (ADR 0009). Devolve `null` se o texto ou a data forem inválidos.
 */
export function parseLocalDateTime(text: string, offset = '-03:00'): Date | null {
  const m = LOCAL_RE.exec(text.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number) as [number, number, number, number, number, number];
  const utc = Date.UTC(y, mo - 1, d, h, mi) - offsetMinutes(offset) * 60_000;
  const date = new Date(utc);
  // Rejeita datas que o Date normalizaria (31/02, hora 25).
  const back = new Date(utc + offsetMinutes(offset) * 60_000);
  if (
    back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d ||
    back.getUTCHours() !== h || back.getUTCMinutes() !== mi
  ) {
    return null;
  }
  return date;
}

/** ISO 8601 com o deslocamento do produto, ex.: "2026-12-01T20:30:00-03:00". */
export function toApiIso(date: Date, offset = '-03:00'): string {
  const shifted = new Date(date.getTime() + offsetMinutes(offset) * 60_000);
  return `${shifted.toISOString().slice(0, 19)}${offset}`;
}

/** "1 year", "3 years". */
export const plural = (n: number, word: string, many = word + 's') => `${n.toLocaleString('en-GB')} ${n === 1 ? word : many}`;

/** Parse "1200", "-500", "500 BCE", "500 BC", "1200 CE" into a signed year. */
export function parseYear(text: string): number | null {
  const m = text.trim().match(/^(-?\d[\d,]*)\s*(bce|bc|ce|ad)?$/i);
  if (!m) return null;
  let y = Number(m[1].replace(/,/g, ''));
  if (m[2] && /^bc/i.test(m[2])) y = -Math.abs(y);
  return Number.isFinite(y) ? y : null;
}

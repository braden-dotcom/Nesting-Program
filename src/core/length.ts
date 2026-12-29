export const FOOT = 192;

export function mmToSixteenths(mm: number): number {
  return Math.round((mm / 25.4) * 16);
}

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}

/** 11 -> "11/16", 8 -> "1/2" */
function fraction(n: number): string {
  const g = gcd(n, 16);
  return `${n / g}/${16 / g}`;
}

/** Inches with a fraction: 234 -> "14 5/8" */
export function formatInches(len: number): string {
  const whole = Math.floor(len / 16);
  const rest = len % 16;
  if (!rest) return String(whole);
  return whole ? `${whole} ${fraction(rest)}` : fraction(rest);
}

/** The feet-inches form used on the lists: "33- 2 7/16". Feet are not padded. */
export function formatFeet(len: number): string {
  const feet = Math.floor(len / FOOT);
  const inches = Math.floor((len % FOOT) / 16);
  const rest = len % 16;
  return `${feet}-${String(inches).padStart(2)}${rest ? ` ${fraction(rest)}` : ''}`;
}

/** Friendlier form for the screen: 33' 2 7/16" */
export function displayFeet(len: number): string {
  const feet = Math.floor(len / FOOT);
  const rest = len % FOOT;
  if (!rest) return `${feet}'`;
  return feet ? `${feet}' ${formatInches(rest)}"` : `${formatInches(rest)}"`;
}

function parseNumber(text: string): number | null {
  const m = /^(?:(\d+(?:\.\d+)?)(?:[\s-]+(\d+)\/(\d+))?|(\d+)\/(\d+))$/.exec(text.trim());
  if (!m) return null;
  if (m[4]) return Number(m[5]) ? Number(m[4]) / Number(m[5]) : null;
  if (m[3] && !Number(m[3])) return null;
  return Number(m[1]) + (m[2] ? Number(m[2]) / Number(m[3]) : 0);
}

/** Inches such as "12", "1/2", "7-5/8", "0.375" in sixteenths (may be fractional). */
export function parseInches(text: string): number | null {
  const n = parseNumber(text.replace(/"/g, ''));
  return n === null ? null : n * 16;
}

/** What a person types for a length: 40, 40', 40-6, 40' 6 1/2", 126". A bare number is feet. */
export function parseLength(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  if (/"$/.test(t) && !t.includes("'") && !/^\d+\s*-/.test(t)) {
    const n = parseInches(t);
    return n === null ? null : Math.round(n);
  }
  const m = /^(\d+(?:\.\d+)?)\s*(?:'\s*-?|-)?\s*(.*)$/.exec(t);
  if (!m) return null;
  const feet = Number(m[1]);
  if (!m[2]) return Math.round(feet * FOOT);
  const inches = parseInches(m[2]);
  return inches === null || inches >= FOOT ? null : Math.round(feet * FOOT + inches);
}

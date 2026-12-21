/** Fechas del año NBA. Las fechas se guardan como texto ISO "AAAA-MM-DD" (sin hora). */

export const toDate = (iso: string): Date => new Date(`${iso}T12:00:00Z`);
export const toIso = (d: Date): string => d.toISOString().slice(0, 10);

export function addDays(iso: string, days: number): string {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toIso(d);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000);
}

/** Mismo día del mes siguiente (o el último día si no existe). */
export function addMonth(iso: string): string {
  const d = toDate(iso);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return toIso(d);
}

/**
 * Fechas clave de la temporada que termina en `season` (ej. 2027 = 2026-27).
 * Aproximan el calendario real de la NBA.
 */
export function keyDates(season: number) {
  const y0 = season - 1;
  return {
    seasonStart: `${y0}-10-20`,
    tradeDeadline: `${season}-02-05`,
    draft: `${season}-06-25`,
    freeAgency: `${season}-07-01`,
    /** Último día para decidir opciones y renovar antes de que el contrato venza. */
    resignDeadline: `${season}-06-30`,
    trainingCamp: `${season}-10-01`,
    nextSeasonStart: `${season}-10-20`,
  };
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** "21 dic 2026" */
export function formatDate(iso: string): string {
  const d = toDate(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

import type { League, Player } from "./types.js";

/** Umbrales salariales de una temporada (USD). */
export interface CapSettings {
  season: number;
  cap: number;
  tax: number;
  apron1: number;
  apron2: number;
  minPayroll: number;
  mleNonTax: number;
  mleTax: number;
  mleRoom: number;
  biannual: number;
  /** Salario mínimo según años de experiencia (índice 0 a 10+). */
  minSalary: number[];
}

/** Cifras oficiales 2026-27 (nba.com). El mínimo y la bianual son aproximados (+6,5% sobre 2025-26). */
export const CAP_2027: CapSettings = {
  season: 2027,
  cap: 164_961_000,
  tax: 200_428_000,
  apron1: 209_015_000,
  apron2: 221_686_000,
  minPayroll: 148_465_000,
  mleNonTax: 15_044_000,
  mleTax: 6_064_000,
  mleRoom: 9_366_000,
  biannual: 5_468_000,
  minSalary: [1_355_600, 2_181_600, 2_445_500, 2_533_500, 2_621_500, 2_841_400, 3_061_300, 3_281_200, 3_501_100, 3_518_600, 3_870_400],
};

export const ROSTER_MAX = 15;
export const ROSTER_MIN = 13;
export const TWO_WAY_MAX = 3;

/** Sube todos los umbrales un porcentaje (el tope de la NBA sube como máximo 10% al año). */
export function growCap(prev: CapSettings, growth: number): CapSettings {
  const g = (x: number) => Math.round((x * (1 + growth)) / 1000) * 1000;
  return {
    season: prev.season + 1,
    cap: g(prev.cap),
    tax: g(prev.tax),
    apron1: g(prev.apron1),
    apron2: g(prev.apron2),
    minPayroll: g(prev.minPayroll),
    mleNonTax: g(prev.mleNonTax),
    mleTax: g(prev.mleTax),
    mleRoom: g(prev.mleRoom),
    biannual: g(prev.biannual),
    minSalary: prev.minSalary.map(g),
  };
}

export function minSalaryFor(cap: CapSettings, yearsExp: number): number {
  return cap.minSalary[Math.min(Math.max(yearsExp, 0), 10)]!;
}

/** Contrato máximo: 25% del tope (0-6 años), 30% (7-9), 35% (10+). */
export function maxSalaryFor(cap: CapSettings, yearsExp: number): number {
  const pct = yearsExp >= 10 ? 0.35 : yearsExp >= 7 ? 0.3 : 0.25;
  return Math.round(cap.cap * pct);
}

/** Escala de novatos de primera ronda (primer año). Aproximada a la escala real. */
export function rookieScale(cap: CapSettings, pick: number): number {
  const first = cap.cap * 0.0895; // ~14,8 M en 2026-27 para el número 1
  return Math.round((first * Math.exp(-0.0538 * (pick - 1))) / 1000) * 1000;
}

/** Salario de un jugador en una temporada (0 si no tiene contrato ese año). */
export function salaryIn(p: Player, season: number): number {
  const c = p.contract;
  if (!c) return 0;
  return c.salaries[season - c.startSeason] ?? 0;
}

/** Última temporada del contrato. */
export const contractEnd = (p: Player): number =>
  p.contract ? p.contract.startSeason + p.contract.salaries.length - 1 : 0;

export interface DeadMoney {
  teamId: number;
  season: number;
  amount: number;
  playerName: string;
}

export interface Payroll {
  total: number;
  players: number;
  dead: number;
  twoWayCount: number;
  standardCount: number;
}

export function payroll(league: League, dead: DeadMoney[], teamId: number, season: number): Payroll {
  let players = 0;
  let twoWayCount = 0;
  let standardCount = 0;
  for (const p of league.players) {
    if (p.teamId !== teamId || p.retired) continue;
    if (p.contract?.twoWay) {
      twoWayCount++;
      continue;
    }
    standardCount++;
    players += salaryIn(p, season);
  }
  const deadAmount = dead.filter((d) => d.teamId === teamId && d.season === season).reduce((a, d) => a + d.amount, 0);
  return { total: players + deadAmount, players, dead: deadAmount, twoWayCount, standardCount };
}

/**
 * Impuesto de lujo: tasa progresiva por cada tramo de 5 M sobre el umbral
 * (1,50 / 1,75 / 2,50 / 3,25 y +0,50 por cada tramo siguiente).
 */
export function luxuryTax(cap: CapSettings, total: number): number {
  let over = total - cap.tax;
  if (over <= 0) return 0;
  const bracket = 5_000_000 * (cap.cap / CAP_2027.cap);
  let rate = 1.5;
  let tax = 0;
  let i = 0;
  while (over > 0) {
    const chunk = Math.min(over, bracket);
    tax += chunk * rate;
    over -= chunk;
    i++;
    rate = i === 1 ? 1.75 : i === 2 ? 2.5 : i === 3 ? 3.25 : rate + 0.5;
  }
  return Math.round(tax);
}

export type CapLevel = "bajo el tope" | "sobre el tope" | "pagando impuesto" | "sobre el primer apron" | "sobre el segundo apron";

export function capLevel(cap: CapSettings, total: number): CapLevel {
  if (total > cap.apron2) return "sobre el segundo apron";
  if (total > cap.apron1) return "sobre el primer apron";
  if (total > cap.tax) return "pagando impuesto";
  if (total > cap.cap) return "sobre el tope";
  return "bajo el tope";
}

import { maxSalaryFor, minSalaryFor, salaryIn, contractEnd, type CapSettings } from "./cap.js";
import { clamp } from "./random.js";
import { playerOvr } from "./ratings.js";
import type { League, Player } from "./types.js";

export type Strategy = "contender" | "middle" | "rebuilding";

/** Valor deportivo de un OVR (crece rápido: una estrella vale mucho más que dos titulares). */
export const ovrWorth = (ovr: number): number => Math.exp((ovr - 45) / 7);

/** OVR que se espera que tenga dentro de ~3 años. */
export function projectedOvr(p: Player, season: number): number {
  const ovr = playerOvr(p);
  const age = season - p.born;
  if (age <= 25) return ovr + (Math.max(p.hidden.pot, ovr) - ovr) * 0.7;
  if (age <= 28) return ovr;
  return ovr - (age - 28) * 1.6;
}

/** Valor de un jugador para un equipo, sin contar su contrato. */
export function playerValue(p: Player, season: number, strategy: Strategy = "middle"): number {
  const now = ovrWorth(playerOvr(p));
  const future = ovrWorth(projectedOvr(p, season));
  const w = strategy === "contender" ? 0.85 : strategy === "rebuilding" ? 0.35 : 0.6;
  return now * w + future * (1 - w);
}

/**
 * Salario de mercado según calidad, como fracción del tope.
 * Calibrado para que la suma se parezca a las nóminas reales de 2026-27.
 */
export function marketSalary(p: Player, cap: CapSettings, season: number): number {
  const ovr = playerOvr(p);
  const proj = projectedOvr(p, season);
  const rating = Math.max(ovr, (ovr + proj) / 2);
  const pct = 0.36 * Math.pow(clamp((rating - 38) / 34, 0, 1.1), 1.6);
  const raw = pct * cap.cap;
  return Math.round(clamp(raw, minSalaryFor(cap, p.exp), maxSalaryFor(cap, p.exp)) / 10_000) * 10_000;
}

/** Años de contrato que pide según su edad. */
export function desiredYears(p: Player, season: number): number {
  const age = season - p.born;
  if (age <= 24) return 4;
  if (age <= 28) return 4;
  if (age <= 31) return 3;
  if (age <= 33) return 2;
  return 1;
}

/** Salarios año a año con aumentos anuales (8% con derechos Bird, 5% sin ellos). */
export function buildSalaries(first: number, years: number, bird: boolean): number[] {
  const raise = bird ? 0.08 : 0.05;
  return Array.from({ length: years }, (_, i) => Math.round((first * (1 + raise * i)) / 10_000) * 10_000);
}

/** Excedente del contrato: positivo si cobra menos de lo que vale. Suma los años que quedan. */
export function contractSurplus(p: Player, cap: CapSettings, season: number): number {
  if (!p.contract || p.contract.twoWay) return 0;
  let surplus = 0;
  const end = contractEnd(p);
  for (let s = season; s <= end; s++) {
    const discount = Math.pow(0.85, s - season);
    surplus += (marketSalary(p, cap, season) - salaryIn(p, s)) * discount;
  }
  return surplus;
}

/** Fuerza del equipo: promedio ponderado de los 8 mejores OVR. */
export function teamStrength(league: League, teamId: number): number {
  return allStrengths(league).get(teamId) ?? 40;
}

function teamStrengthDirect(league: League, teamId: number): number {
  const ovrs = league.players
    .filter((p) => p.teamId === teamId && !p.retired)
    .map(playerOvr)
    .sort((a, b) => b - a)
    .slice(0, 8);
  const w = [1.4, 1.3, 1.2, 1.1, 1, 0.8, 0.7, 0.6];
  let s = 0;
  let t = 0;
  ovrs.forEach((o, i) => {
    s += o * w[i]!;
    t += w[i]!;
  });
  return t > 0 ? s / t : 40;
}

/**
 * Caché de fuerzas por equipo: se recalcula si cambió la cantidad o el equipo de algún jugador
 * (la firma es barata comparada con recalcular OVR de toda la liga).
 */
let cache: { league: League; signature: string; strengths: Map<number, number> } | null = null;

function signature(league: League): string {
  let h = 0;
  for (const p of league.players) h = (h * 31 + (p.teamId ?? 0) * 7 + p.id + (p.retired ? 1 : 0) + p.ratings.three) | 0;
  return `${league.season}:${league.players.length}:${h}`;
}

export function allStrengths(league: League): Map<number, number> {
  const sig = signature(league);
  if (cache && cache.league === league && cache.signature === sig) return cache.strengths;
  const byTeam = new Map<number, number[]>();
  for (const p of league.players) {
    if (p.teamId === null || p.retired) continue;
    if (!byTeam.has(p.teamId)) byTeam.set(p.teamId, []);
    byTeam.get(p.teamId)!.push(playerOvr(p));
  }
  const strengths = new Map<number, number>();
  const w = [1.4, 1.3, 1.2, 1.1, 1, 0.8, 0.7, 0.6];
  for (const t of league.teams) {
    const ovrs = (byTeam.get(t.id) ?? []).sort((a, b) => b - a).slice(0, 8);
    let s = 0;
    let tw = 0;
    ovrs.forEach((o, i) => {
      s += o * w[i]!;
      tw += w[i]!;
    });
    strengths.set(t.id, tw > 0 ? s / tw : 40);
  }
  cache = { league, signature: sig, strengths };
  return strengths;
}

const rankCache = new WeakMap<Map<number, number>, Map<number, number>>();

/** Puesto de cada equipo por fuerza (0 = el mejor). Se calcula una vez por cada cambio de plantillas. */
export function strengthRanks(league: League): Map<number, number> {
  const strengths = allStrengths(league);
  let ranks = rankCache.get(strengths);
  if (!ranks) {
    const sorted = [...league.teams].sort((a, b) => strengths.get(b.id)! - strengths.get(a.id)!);
    ranks = new Map(sorted.map((t, i) => [t.id, i]));
    rankCache.set(strengths, ranks);
  }
  return ranks;
}

/** Plan del equipo según su fuerza relativa en la liga. */
export function teamStrategy(league: League, teamId: number): Strategy {
  const rank = strengthRanks(league).get(teamId) ?? 15;
  if (rank < 10) return "contender";
  if (rank >= 20) return "rebuilding";
  return "middle";
}

void teamStrengthDirect;

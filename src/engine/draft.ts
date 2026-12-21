import { minSalaryFor, rookieScale, type CapSettings } from "./cap.js";
import { generatePlayer } from "./playerGen.js";
import { clamp, Rng } from "./random.js";
import { playerOvr } from "./ratings.js";
import type { League, Player } from "./types.js";
import { ovrWorth } from "./value.js";

export interface DraftPick {
  season: number;
  round: 1 | 2;
  originalTeamId: number;
  ownerId: number;
}

export const pickId = (p: Pick<DraftPick, "season" | "round" | "originalTeamId">): string =>
  `${p.season}-${p.round}-${p.originalTeamId}`;

/** Selecciones de las próximas temporadas; las que ya se cambiaron en la vida real parten con su dueño real. */
export function initialPicks(league: League, fromSeason: number, years = 7): DraftPick[] {
  const picks: DraftPick[] = [];
  const idOf = new Map(league.teams.map((t) => [t.abbrev, t.id]));
  for (let s = fromSeason; s < fromSeason + years; s++) {
    for (const t of league.teams) {
      for (const round of [1, 2] as const) {
        const real = league.tradedPicks?.find((p) => p.season === s && p.round === round && p.original === t.abbrev);
        const ownerId = (real && idOf.get(real.owner)) ?? t.id;
        picks.push({ season: s, round, originalTeamId: t.id, ownerId });
      }
    }
  }
  return picks;
}

/** Genera la camada del draft: ~70 prospectos de 19 a 22 años. */
export function generateDraftClass(league: League, draftSeason: number, rng: Rng): Player[] {
  const out: Player[] = [];
  for (let i = 0; i < 70; i++) {
    const age = rng.pick([19, 19, 19, 20, 20, 21, 22]);
    // Unos pocos prospectos de élite; la mayoría, proyectos.
    const elite = i < 4 ? 11 : i < 12 ? 6 : i < 30 ? 2 : 0;
    const level = rng.normal(34 + elite, 4) + (age - 19) * 1.2;
    const p = generatePlayer(league.nextPlayerId++, draftSeason, rng, { level, age });
    const current = playerOvr(p);
    const growth = rng.uniform(4, 14) + elite * 1.3 + (22 - age) * 2.5;
    p.hidden.pot = Math.round(clamp(current + growth, current, 90));
    p.exp = 0;
    p.prospect = draftSeason;
    out.push(p);
  }
  league.players.push(...out);
  return out;
}

export const prospects = (league: League, season: number): Player[] =>
  league.players.filter((p) => p.prospect === season && p.teamId === null && !p.retired);

/** Probabilidades reales de la lotería (sobre 1000) para el número 1, del peor al 14.º peor récord. */
export const LOTTERY_ODDS = [140, 140, 140, 125, 105, 90, 75, 60, 45, 30, 20, 15, 10, 5];

export interface DraftSlot {
  pick: number; // 1-60
  round: 1 | 2;
  originalTeamId: number;
  ownerId: number;
  playerId?: number;
}

export interface DraftState {
  season: number;
  slots: DraftSlot[];
  /** Equipos que subieron en la lotería (puesto previo -> puesto final), para el mensaje. */
  lotteryWinners: { teamId: number; from: number; to: number }[];
}

/**
 * Orden del draft. `byRecord` = ids del peor al mejor récord; `nonPlayoff` = los 14 sin playoffs.
 */
export function buildDraftOrder(season: number, byRecord: number[], nonPlayoff: Set<number>, picks: DraftPick[], rng: Rng): DraftState {
  const lottery = byRecord.filter((id) => nonPlayoff.has(id));
  const rest = byRecord.filter((id) => !nonPlayoff.has(id));
  const pool = lottery.map((id, i) => ({ id, w: LOTTERY_ODDS[i] ?? 0, seed: i + 1 }));
  const winners: typeof pool = [];
  for (let k = 0; k < 4 && pool.length > 0; k++) {
    const idx = rng.weightedIndex(pool.map((x) => x.w));
    winners.push(pool.splice(idx, 1)[0]!);
  }
  const firstRound = [...winners.map((w) => w.id), ...pool.map((x) => x.id), ...rest];
  const owner = (round: 1 | 2, original: number) =>
    picks.find((p) => p.season === season && p.round === round && p.originalTeamId === original)?.ownerId ?? original;
  const slots: DraftSlot[] = [];
  firstRound.forEach((id, i) => slots.push({ pick: i + 1, round: 1, originalTeamId: id, ownerId: owner(1, id) }));
  byRecord.forEach((id, i) => slots.push({ pick: 31 + i, round: 2, originalTeamId: id, ownerId: owner(2, id) }));
  const lotteryWinners = winners.map((w, i) => ({ teamId: w.id, from: w.seed, to: i + 1 })).filter((w) => w.to < w.from);
  return { season, slots, lotteryWinners };
}

/** Puntaje con el que la IA elige: mezcla de nivel actual y techo. */
export function draftScore(p: Player): number {
  const now = playerOvr(p);
  return ovrWorth(now) * 0.35 + ovrWorth((now + p.hidden.pot * 2) / 3) * 0.65;
}

export function bestAvailable(league: League, season: number): Player | undefined {
  return prospects(league, season).sort((a, b) => draftScore(b) - draftScore(a))[0];
}

/** Firma al elegido: escala de novato en 1.ª ronda (4 años, opción de equipo al final), mínimo en 2.ª. */
export function signDraftee(p: Player, slot: DraftSlot, cap: CapSettings, season: number, standardCount: number): void {
  p.teamId = slot.ownerId;
  p.prospect = undefined;
  p.draft = { season, round: slot.round, pick: slot.pick, teamId: slot.ownerId };
  // El contrato empieza la temporada siguiente al draft.
  const start = season + 1;
  if (slot.round === 1) {
    const first = rookieScale(cap, slot.pick);
    p.contract = {
      salaries: [0, 1, 2, 3].map((i) => Math.round((first * (1 + 0.05 * i)) / 1000) * 1000),
      startSeason: start,
      option: "team",
      rookie: true,
    };
  } else if (standardCount >= 15) {
    p.contract = { salaries: [636_000], startSeason: start, twoWay: true };
  } else {
    const min = minSalaryFor(cap, 0);
    p.contract = { salaries: [min, Math.round(min * 1.05)], startSeason: start, rookie: true };
  }
}

/** Valor estimado de una selección para el que la recibe. */
export function pickValue(pick: DraftPick, currentSeason: number, projectedSlot: number): number {
  const yearsOut = Math.max(0, pick.season - currentSeason);
  if (pick.round === 2) return 0.5 * Math.pow(0.9, yearsOut);
  // Cuanto más lejos, más incierto: se acerca a una selección media (15).
  const certainty = Math.pow(0.75, yearsOut);
  const slot = projectedSlot * certainty + 15 * (1 - certainty);
  return 10 * Math.exp(-0.075 * (slot - 1)) * Math.pow(0.92, yearsOut);
}


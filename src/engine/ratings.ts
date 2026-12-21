import type { Player, Position, Ratings } from "./types.js";

type Weights = Partial<Record<keyof Ratings, number>>;

/** Peso de cada atributo en la valoración general (OVR) según posición. */
const OVR_WEIGHTS: Record<Position, Weights> = {
  PG: { three: 3, mid: 2, ft: 1, inside: 1.5, handle: 3, pass: 3, iq: 2.5, perD: 2, stl: 1, spd: 2, jmp: 0.5, endu: 0.5, reb: 0.3 },
  SG: { three: 3.5, mid: 2.5, ft: 1, inside: 1.5, handle: 2, pass: 1.5, iq: 2, perD: 2.5, stl: 1, spd: 1.5, jmp: 0.8, endu: 0.5, reb: 0.5 },
  SF: { three: 2.5, mid: 2, ft: 0.8, inside: 2, handle: 1.5, pass: 1.2, iq: 2, perD: 2.5, intD: 1, stl: 1, blk: 0.5, spd: 1.2, jmp: 1, str: 0.8, endu: 0.5, reb: 1 },
  PF: { three: 1.5, mid: 1.5, ft: 0.5, inside: 2.5, handle: 0.8, pass: 1, iq: 2, perD: 1.2, intD: 2.5, stl: 0.5, blk: 1.2, spd: 0.8, jmp: 1.2, str: 1.5, endu: 0.5, reb: 2.2 },
  C: { three: 0.8, mid: 1, ft: 0.4, inside: 3, handle: 0.4, pass: 1, iq: 2, perD: 0.6, intD: 3.2, blk: 2, jmp: 1.2, str: 2, endu: 0.5, reb: 3 },
};

/**
 * OVR en escala aproximada 30-90. Un titular promedio de la NBA ronda 60,
 * un All-Star 70 y un MVP 78+.
 */
export function ovr(ratings: Ratings, pos: Position): number {
  const w = OVR_WEIGHTS[pos];
  let sum = 0;
  let total = 0;
  for (const [k, weight] of Object.entries(w) as [keyof Ratings, number][]) {
    sum += ratings[k] * weight;
    total += weight;
  }
  const avg = sum / total;
  // Estira la escala para que las diferencias entre buenos y malos se noten.
  return Math.round(Math.min(99, 50 + (avg - 50) * 1.4));
}

export const playerOvr = (p: Player): number => ovr(p.ratings, p.pos);

export const age = (p: Player, season: number): number => season - p.born;

/** Composites 0-1 que usa el simulador de partidos. */
export interface Composites {
  usage: number; // cuánto busca tirar
  shoot3: number;
  shootMid: number;
  finish: number;
  freeThrow: number;
  ballSafety: number; // evita pérdidas
  passing: number;
  rebounding: number;
  perimeterD: number;
  interiorD: number;
  stealing: number;
  blocking: number;
  endurance: number;
  /** Preferencias de tipo de tiro (sin normalizar). */
  tendency3: number;
  tendencyMid: number;
  tendencyRim: number;
}

const r = (x: number) => x / 100;

export function composites(p: Player): Composites {
  const t = p.ratings;
  const heightBonus = (p.heightCm - 198) / 30; // ~ -0.3 (base bajo) a +0.4 (pívot alto)
  const shoot3 = r(t.three);
  const finish = r(0.55 * t.inside + 0.2 * t.jmp + 0.15 * t.str + 0.1 * t.spd) + heightBonus * 0.08;
  const shootMid = r(0.8 * t.mid + 0.2 * t.iq);
  return {
    usage: Math.pow(r(0.3 * t.three + 0.2 * t.mid + 0.3 * t.inside + 0.2 * t.handle), 1.8),
    shoot3,
    shootMid,
    finish,
    freeThrow: r(t.ft),
    ballSafety: r(0.5 * t.handle + 0.3 * t.iq + 0.2 * t.pass),
    passing: r(0.6 * t.pass + 0.4 * t.iq),
    rebounding: r(0.6 * t.reb + 0.2 * t.jmp + 0.2 * t.str) + heightBonus * 0.15,
    perimeterD: r(0.6 * t.perD + 0.25 * t.spd + 0.15 * t.iq),
    interiorD: r(0.55 * t.intD + 0.2 * t.str + 0.15 * t.jmp) + heightBonus * 0.1,
    stealing: r(0.7 * t.stl + 0.3 * t.spd),
    blocking: r(0.6 * t.blk + 0.25 * t.jmp) + heightBonus * 0.2,
    endurance: r(t.endu),
    tendency3: Math.pow(shoot3, 3) * 2.7,
    tendencyMid: Math.pow(shootMid, 3) * 1.3,
    tendencyRim: Math.pow(Math.max(0.05, finish), 3) * 2.6,
  };
}

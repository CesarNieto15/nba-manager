import { clamp, Rng } from "./random.js";
import { ovr } from "./ratings.js";
import { RATING_KEYS, type League, type Player, type Position, type Ratings, type Team } from "./types.js";

const FIRST = ["James", "Marcus", "Tyler", "Jalen", "Andre", "Darius", "Kevin", "Malik", "Isaiah", "Jordan", "Cameron", "Devin", "Luka", "Nikola", "Josh", "Brandon", "Anthony", "Chris", "Tre", "Keon", "Mateo", "Diego", "Javier", "Ousmane", "Victor", "Amen", "Scoot", "Cade", "Evan", "Jaden"];
const LAST = ["Johnson", "Williams", "Brown", "Davis", "Miller", "Wilson", "Moore", "Taylor", "Thomas", "Jackson", "White", "Harris", "Martin", "Thompson", "Robinson", "Walker", "Young", "Allen", "King", "Wright", "Scott", "Green", "Baker", "Adams", "Nelson", "Carter", "Mitchell", "Perez", "Roberts", "Diallo", "Okafor", "Petrovic", "Silva", "Mendoza", "Fournier", "Kovac"];

const HEIGHT: Record<Position, number> = { PG: 189, SG: 196, SF: 202, PF: 206, C: 211 };

/** Fortalezas típicas por posición (se suman al nivel base). */
const TEMPLATE: Record<Position, Partial<Ratings>> = {
  PG: { three: 4, handle: 14, pass: 14, iq: 4, perD: 2, stl: 4, spd: 12, intD: -16, blk: -18, str: -10, reb: -14, inside: -4 },
  SG: { three: 8, mid: 4, handle: 6, pass: 2, perD: 4, stl: 2, spd: 8, intD: -12, blk: -14, str: -6, reb: -10 },
  SF: { three: 2, mid: 2, perD: 4, spd: 2, jmp: 4, intD: -4, blk: -6, reb: -4 },
  PF: { three: -6, inside: 6, handle: -8, pass: -4, perD: -4, intD: 8, blk: 6, spd: -6, str: 8, reb: 10 },
  C: { three: -16, mid: -6, ft: -10, inside: 12, handle: -16, pass: -6, perD: -12, intD: 16, blk: 16, spd: -12, str: 14, reb: 18, jmp: 2 },
};

export interface GenOptions {
  pos?: Position;
  /** Nivel base de atributos (~50 es un jugador de rotación). */
  level?: number;
  age?: number;
}

export function generatePlayer(id: number, season: number, rng: Rng, opts: GenOptions = {}): Player {
  const pos = opts.pos ?? rng.pick<Position>(["PG", "SG", "SF", "PF", "C"]);
  const level = opts.level ?? rng.normal(48, 8);
  const age = opts.age ?? rng.int(19, 34);
  const template = TEMPLATE[pos];
  const ratings = {} as Ratings;
  for (const k of RATING_KEYS) {
    ratings[k] = Math.round(clamp(level + (template[k] ?? 0) + rng.normal(0, 7), 10, 99));
  }
  const heightCm = Math.round(HEIGHT[pos] + rng.normal(0, 3.5));
  const current = ovr(ratings, pos);
  const youth = Math.max(0, 27 - age);
  const pot = Math.round(clamp(current + youth * rng.uniform(0.5, 2.2), current, 95));
  return {
    id,
    name: `${rng.pick(FIRST)} ${rng.pick(LAST)}`,
    teamId: null,
    pos,
    born: season - age,
    exp: Math.max(0, age - rng.int(19, 22)),
    heightCm,
    ratings,
    hidden: { pot, workEthic: rng.int(20, 95), injuryProne: rng.int(5, 80) },
    contract: null,
    stats: {},
    playoffStats: {},
    injuryGames: 0,
  };
}

/**
 * Liga de prueba con jugadores inventados: 15 por equipo con niveles
 * parecidos a una plantilla NBA (una estrella, titulares, banca).
 */
export function generateRandomLeague(teams: Team[], season: number, seed: number): League {
  const rng = new Rng(seed);
  const players: Player[] = [];
  let nextId = 1;
  const positions: Position[] = ["PG", "SG", "SF", "PF", "C", "PG", "SG", "SF", "PF", "C", "SG", "SF", "PF", "PG", "C"];
  const levels = [64, 58, 55, 53, 52, 49, 48, 46, 45, 43, 41, 40, 38, 37, 36];
  for (const team of teams) {
    const teamShift = rng.normal(0, 3);
    positions.forEach((pos, i) => {
      const p = generatePlayer(nextId++, season, rng, { pos, level: levels[i]! + teamShift + rng.normal(0, 2.5) });
      p.teamId = team.id;
      players.push(p);
    });
  }
  return { season, teams: teams.map((t) => ({ ...t })), players, nextPlayerId: nextId };
}

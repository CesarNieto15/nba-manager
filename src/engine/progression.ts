import { clamp, Rng } from "./random.js";
import { playerOvr } from "./ratings.js";
import { RATING_KEYS, type League, type Player, type Ratings } from "./types.js";

const PHYSICAL: (keyof Ratings)[] = ["spd", "jmp", "endu"];
const SKILL_IQ: (keyof Ratings)[] = ["iq", "pass", "ft", "three", "mid"];

/** Cambio medio de atributos por edad (en puntos de atributo). */
function baseDelta(age: number): number {
  if (age <= 20) return 2.8;
  if (age <= 22) return 1.8;
  if (age <= 24) return 0.9;
  if (age <= 26) return 0.4;
  if (age <= 28) return -0.4;
  if (age <= 30) return -1;
  if (age <= 32) return -2.2;
  if (age <= 34) return -3.5;
  return -5;
}

/** Progresión de un jugador al terminar la temporada. Devuelve el cambio de OVR. */
export function progressPlayer(p: Player, season: number, rng: Rng): number {
  const before = playerOvr(p);
  const age = season - p.born;
  let delta = baseDelta(age) - 1.1;
  // Los jóvenes con margen hasta su potencial crecen más; la ética de trabajo suma.
  if (age <= 26) delta += clamp((p.hidden.pot - before) / 10, -1, 2);
  delta += (p.hidden.workEthic - 57) / 40;
  // Suerte del año: algunos explotan, otros se estancan.
  delta += rng.normal(0, 1.8);

  for (const k of RATING_KEYS) {
    let d = delta + rng.normal(0, 1.5);
    if (PHYSICAL.includes(k) && age >= 28) d -= 1.2;
    if (SKILL_IQ.includes(k) && age >= 27) d += 0.8;
    p.ratings[k] = Math.round(clamp(p.ratings[k] + d, 5, 99));
  }
  const after = playerOvr(p);
  if (age <= 26) p.hidden.pot = Math.max(after, Math.round(p.hidden.pot + rng.normal(0, 1.5)));
  else p.hidden.pot = after;
  return after - before;
}

/** ¿Se retira este jugador al terminar la temporada? */
export function shouldRetire(p: Player, season: number, rng: Rng): boolean {
  const age = season - p.born;
  const unsignedEarly = p.teamId === null && !p.prospect;
  if (unsignedEarly && age >= 28 && rng.chance(0.35 + (50 - playerOvr(p)) * 0.04)) return true;
  if (unsignedEarly && playerOvr(p) < 40 && rng.chance(0.5)) return true;
  if (age < 33) return false;
  const quality = playerOvr(p);
  const unsigned = p.teamId === null;
  let prob = (age - 32) * 0.12 + (55 - quality) * 0.025 + (unsigned ? 0.25 : 0);
  if (age >= 40) prob = 0.95;
  return rng.chance(clamp(prob, 0, 0.95));
}

/** Cierre de temporada: progresión, retiros y avance del año. */
export function endOfSeason(league: League, rng: Rng): { retired: Player[] } {
  const retired: Player[] = [];
  for (const p of league.players) {
    if (p.retired) continue;
    progressPlayer(p, league.season, rng);
    p.injuryGames = Math.max(0, p.injuryGames - 20); // se recuperan en el verano
    if (shouldRetire(p, league.season, rng)) {
      p.retired = true;
      p.teamId = null;
      retired.push(p);
    }
  }
  league.season++;
  return { retired };
}

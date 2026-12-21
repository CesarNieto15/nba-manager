/**
 * Todo lo que le da vida a la liga fuera de los partidos: premios, salón de la fama,
 * noticias y el dueño del equipo (objetivos y despido).
 */
import { show } from "./display.js";
import { clamp } from "./random.js";
import { playerOvr } from "./ratings.js";
import { capFor, teamName, teamPayroll, type GameState } from "./state.js";
import type { AwardKind, Player, StatLine } from "./types.js";
import { teamStrength } from "./value.js";

// --- Noticias ---

export type NewsKind = "trade" | "signing" | "injury" | "streak" | "award" | "retire" | "champion" | "draft" | "owner" | "record";

export interface NewsItem {
  id: number;
  date: string;
  kind: NewsKind;
  text: string;
  teamIds: number[];
}

const MAX_NEWS = 300;

export function addNews(game: GameState, kind: NewsKind, text: string, teamIds: number[] = []): void {
  game.news ??= [];
  game.news.push({ id: game.nextId++, date: game.date, kind, text, teamIds });
  if (game.news.length > MAX_NEWS) game.news.splice(0, game.news.length - MAX_NEWS);
}

/** Rachas: se llama después de cada día con los partidos nuevos. */
export function trackStreaks(game: GameState, fromIndex: number): void {
  game.streaks ??= {};
  const s = game.season;
  for (const g of s.games.slice(fromIndex)) {
    if (g.playoffs) continue;
    const homeWon = g.homePts > g.awayPts;
    for (const [teamId, won] of [[g.home, homeWon], [g.away, !homeWon]] as const) {
      const prev = game.streaks[teamId] ?? 0;
      const next = won ? (prev > 0 ? prev + 1 : 1) : prev < 0 ? prev - 1 : -1;
      game.streaks[teamId] = next;
      if (next >= 8 && next % 4 === 0) addNews(game, "streak", `${teamName(game, teamId)} suma ${next} victorias seguidas.`, [teamId]);
      if (next <= -10 && next % 5 === 0) addNews(game, "streak", `${teamName(game, teamId)} acumula ${-next} derrotas seguidas.`, [teamId]);
    }
  }
}

// --- Premios ---

export interface SeasonAwards {
  season: number;
  mvp?: number;
  dpoy?: number;
  roy?: number;
  sixth?: number;
  mip?: number;
  finalsMvp?: number;
  allNba: number[][];
}

export const AWARD_NAMES: Record<AwardKind, string> = {
  mvp: "MVP",
  finalsMvp: "MVP de las Finales",
  dpoy: "Defensor del Año",
  roy: "Novato del Año",
  sixth: "Sexto Hombre",
  mip: "Jugador de Mayor Progreso",
  allNba1: "1.er equipo All-NBA",
  allNba2: "2.º equipo All-NBA",
  allNba3: "3.er equipo All-NBA",
  champion: "Campeón",
};

/** Game Score total de una línea (versión de John Hollinger). */
export const gameScore = (s: StatLine): number =>
  s.pts + 0.4 * s.fgm - 0.7 * s.fga - 0.4 * (s.fta - s.ftm) + 0.7 * s.orb + 0.3 * s.drb + s.stl + 0.7 * s.ast + 0.7 * s.blk - 0.4 * s.pf - s.tov;

function giveAward(p: Player, season: number, kind: AwardKind): void {
  p.awards ??= [];
  p.awards.push({ season, kind });
}

/** Premios de la temporada regular. Se entregan al terminar la fase regular. */
export function regularSeasonAwards(game: GameState): SeasonAwards {
  const season = game.league.season;
  const records = game.season.records;
  const winPct = (p: Player) => {
    const r = p.teamId !== null ? records[p.teamId] : undefined;
    return r && r.w + r.l > 0 ? r.w / (r.w + r.l) : 0.3;
  };
  const players = game.league.players.filter((p) => !p.retired && p.stats[season]);
  const maxGp = Math.max(1, ...players.map((p) => p.stats[season]!.gp));
  const minGp = Math.min(65, Math.round(maxGp * 0.79));
  const line = (p: Player) => p.stats[season]!;
  const perGame = (p: Player) => gameScore(line(p)) / Math.max(1, line(p).gp);
  const mpg = (p: Player) => line(p).min / Math.max(1, line(p).gp);
  const eligible = players.filter((p) => line(p).gp >= minGp);

  const best = (pool: Player[], score: (p: Player) => number): Player | undefined =>
    pool.reduce<Player | undefined>((a, p) => (a === undefined || score(p) > score(a) ? p : a), undefined);

  const mvpScore = (p: Player) => perGame(p) + winPct(p) * 9 + mpg(p) * 0.05;
  const ranked = [...eligible].sort((a, b) => mvpScore(b) - mvpScore(a));
  const mvp = ranked[0];
  const allNba = [ranked.slice(0, 5), ranked.slice(5, 10), ranked.slice(10, 15)];

  const defScore = (p: Player) => {
    const s = line(p);
    const r = p.ratings;
    return Math.max(r.perD, r.intD) * 0.6 + Math.min(r.perD, r.intD) * 0.15 + ((s.stl * 1.2 + s.blk * 1.4 + s.drb * 0.2) / s.gp) * 3 + winPct(p) * 8;
  };
  const dpoy = best(eligible.filter((p) => mpg(p) >= 24), defScore);

  const isRookie = (p: Player) => p.draft?.season === season - 1 || (!p.draft && p.exp === 0);
  const roy = best(players.filter((p) => isRookie(p) && line(p).gp >= Math.round(maxGp * 0.6)), (p) => perGame(p) + mpg(p) * 0.1);

  const sixth = best(eligible.filter((p) => line(p).gs / line(p).gp < 0.3), (p) => perGame(p) + winPct(p) * 3);

  const prevSeason = season - 1;
  const mip = best(
    eligible.filter((p) => !isRookie(p) && (p.stats[prevSeason]?.gp ?? 0) >= 30 && p.id !== mvp?.id),
    (p) => {
      const prev = p.stats[prevSeason]!;
      return perGame(p) - gameScore(prev) / prev.gp + (line(p).pts / line(p).gp - prev.pts / prev.gp) * 0.3;
    },
  );

  const awards: SeasonAwards = { season, mvp: mvp?.id, dpoy: dpoy?.id, roy: roy?.id, sixth: sixth?.id, mip: mip?.id, allNba: allNba.map((t) => t.map((p) => p.id)) };
  const give: [Player | undefined, AwardKind][] = [[mvp, "mvp"], [dpoy, "dpoy"], [roy, "roy"], [sixth, "sixth"], [mip, "mip"]];
  for (const [p, kind] of give) if (p) giveAward(p, season, kind);
  allNba.forEach((team, i) => team.forEach((p) => giveAward(p, season, (["allNba1", "allNba2", "allNba3"] as const)[i]!)));

  game.awards ??= [];
  game.awards = game.awards.filter((a) => a.season !== season);
  game.awards.push(awards);

  const who = (p?: Player) => (p ? `${p.name} (${p.teamId !== null ? teamName(game, p.teamId) : "libre"})` : "desierto");
  addNews(game, "award", `MVP de la temporada: ${who(mvp)}.`, mvp?.teamId != null ? [mvp.teamId] : []);
  addNews(game, "award", `Defensor del Año: ${who(dpoy)}. Novato del Año: ${who(roy)}. Sexto Hombre: ${who(sixth)}. Mayor Progreso: ${who(mip)}.`);
  return awards;
}

/** Campeones y MVP de las Finales. */
export function finalsAwards(game: GameState, champion: number): void {
  const season = game.league.season;
  const roster = game.league.players.filter((p) => p.teamId === champion && !p.retired);
  for (const p of roster) if ((p.stats[season]?.gp ?? 0) + (p.playoffStats[season]?.gp ?? 0) > 0) giveAward(p, season, "champion");
  const fmvp = roster
    .filter((p) => p.playoffStats[season])
    .sort((a, b) => gameScore(b.playoffStats[season]!) - gameScore(a.playoffStats[season]!))[0];
  game.awards ??= [];
  let entry = game.awards.find((a) => a.season === season);
  if (!entry) {
    entry = { season, allNba: [] };
    game.awards.push(entry);
  }
  if (fmvp) {
    entry.finalsMvp = fmvp.id;
    giveAward(fmvp, season, "finalsMvp");
  }
  addNews(game, "champion", `${teamName(game, champion)} es campeón de la NBA${fmvp ? `. MVP de las Finales: ${fmvp.name}` : ""}.`, [champion]);
}

// --- Salón de la fama ---

const AWARD_POINTS: Partial<Record<AwardKind, number>> = { mvp: 8, finalsMvp: 4, dpoy: 3, roy: 1, allNba1: 4, allNba2: 2.5, allNba3: 1.5, champion: 1.5, sixth: 0.5, mip: 0.5 };

export function careerTotals(p: Player, playoffs = false): StatLine & { seasons: number } {
  const src = playoffs ? p.playoffStats : p.stats;
  const t = { gp: 0, gs: 0, min: 0, pts: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, orb: 0, drb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0, pm: 0, seasons: 0 };
  for (const s of Object.values(src)) {
    if (!s.gp) continue;
    t.seasons++;
    for (const k of Object.keys(s) as (keyof StatLine)[]) t[k] += s[k];
  }
  return t;
}

/** Puntaje de legado: estadísticas de carrera, premios y mejor nivel. */
export function legacyScore(p: Player): number {
  const c = careerTotals(p);
  let score = c.pts / 1000 + ((c.orb + c.drb) / 1000) * 0.6 + (c.ast / 1000) * 0.9 + ((c.stl + c.blk) / 1000) * 0.8;
  for (const a of p.awards ?? []) score += AWARD_POINTS[a.kind] ?? 0;
  score += Math.max(0, show(p.peak ?? playerOvr(p)) - 85) * 0.6;
  return score;
}

export const HOF_THRESHOLD = 30;

/** Revisa a los recién retirados y los mete al salón de la fama si corresponde. */
export function inductHallOfFame(game: GameState, retired: Player[]): Player[] {
  const inducted = retired.filter((p) => p.hof === undefined && legacyScore(p) >= HOF_THRESHOLD);
  for (const p of inducted) p.hof = game.league.season;
  if (inducted.length) addNews(game, "retire", `Entran al salón de la fama: ${inducted.map((p) => p.name).join(", ")}.`);
  return inducted;
}

/** Actualiza el mejor OVR de carrera de cada jugador. */
export function updatePeaks(game: GameState): void {
  for (const p of game.league.players) {
    if (p.retired) continue;
    const o = playerOvr(p);
    if (p.peak === undefined || o > p.peak) p.peak = o;
  }
}

// --- Dueño ---

/** 0 no clasifica, 1 play-in, 2 playoffs, 3 segunda ronda, 4 final de conferencia, 5 finales, 6 campeón. */
export type GoalLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface OwnerGoal {
  season: number;
  level?: GoalLevel;
  minWins?: number;
  text: string;
}

export interface OwnerState {
  goal: OwnerGoal;
  /** Paciencia del dueño, 0-100. En 0 te despide. */
  patience: number;
  log: { season: number; teamId: number; goal: string; result: string; met: boolean; change: number }[];
  /** Si te despidieron: equipos que te ofrecen trabajo. */
  fired?: { season: number; offers: number[] };
}

const LEVEL_TEXT: Record<GoalLevel, string> = {
  0: "",
  1: "Llegar al play-in",
  2: "Clasificar a los playoffs",
  3: "Ganar una serie de playoffs",
  4: "Llegar a la final de conferencia",
  5: "Llegar a las Finales",
  6: "Ganar el campeonato",
};

export function ownerGoalFor(game: GameState, teamId = game.userTeamId): OwnerGoal {
  const season = game.league.season;
  const ranked = game.league.teams.map((t) => ({ id: t.id, s: teamStrength(game.league, t.id) })).sort((a, b) => b.s - a.s);
  const rank = ranked.findIndex((x) => x.id === teamId) + 1;
  let level: GoalLevel | undefined;
  if (rank <= 2) level = 5;
  else if (rank <= 5) level = 4;
  else if (rank <= 9) level = 3;
  else if (rank <= 14) level = 2;
  else if (rank <= 19) level = 1;
  if (level !== undefined) return { season, level, text: LEVEL_TEXT[level] };
  const minWins = rank <= 24 ? 30 : 22;
  return { season, minWins, text: `Reconstruir: ganar al menos ${minWins} partidos` };
}

export function newOwner(game: GameState): OwnerState {
  return { goal: ownerGoalFor(game), patience: 60, log: [] };
}

export function levelReached(game: GameState, teamId: number): GoalLevel {
  const s = game.season;
  if (s.champion === teamId) return 6;
  const rounds = s.series.filter((x) => x.high === teamId || x.low === teamId).map((x) => x.round);
  if (rounds.length) return (2 + Math.max(...rounds)) as GoalLevel;
  return s.playIn?.some((g) => g.home === teamId || g.away === teamId) ? 1 : 0;
}

/** Evalúa la temporada al terminar las Finales. Devuelve el mensaje del dueño. */
export function evaluateOwner(game: GameState, resultText: string): { message: string; fired: boolean } {
  game.owner ??= newOwner(game);
  const o = game.owner;
  const teamId = game.userTeamId;
  const rec = game.season.records[teamId]!;
  let met: boolean;
  let change: number;
  if (o.goal.level !== undefined) {
    const diff = levelReached(game, teamId) - o.goal.level;
    met = diff >= 0;
    change = met ? 10 + diff * 6 : diff === -1 ? -15 : -30;
  } else {
    const diff = rec.w - (o.goal.minWins ?? 0);
    met = diff >= 0;
    change = met ? 10 + Math.min(10, Math.floor(diff / 5) * 3) : diff >= -8 ? -15 : -25;
  }
  // Pagar impuesto de lujo sin cumplir molesta más.
  const pr = teamPayroll(game, teamId);
  const overTax = pr.total > capFor(game).tax;
  if (!met && overTax) change -= 5;
  o.patience = clamp(o.patience + change, 0, 100);
  o.log.push({ season: game.league.season, teamId, goal: o.goal.text, result: resultText, met, change });

  if (o.patience <= 0) {
    const ranked = game.league.teams
      .filter((t) => t.id !== teamId)
      .map((t) => ({ id: t.id, s: teamStrength(game.league, t.id) }))
      .sort((a, b) => a.s - b.s);
    o.fired = { season: game.league.season, offers: ranked.slice(0, 3).map((x) => x.id) };
    addNews(game, "owner", `${teamName(game, teamId)} despide a su gerente general.`, [teamId]);
    return { message: "El dueño perdió la paciencia: estás despedido. Tienes ofertas de otros equipos.", fired: true };
  }
  const mood = o.patience >= 75 ? "muy contento" : o.patience >= 50 ? "conforme" : o.patience >= 25 ? "preocupado" : "a punto de despedirte";
  const verdict = met ? "Cumpliste el objetivo" : "No cumpliste el objetivo";
  return { message: `${verdict} ("${o.goal.text}"). El dueño está ${mood} (${o.patience}/100).${overTax && !met ? " Además le molesta pagar impuesto de lujo." : ""}`, fired: false };
}

/** Tomar el trabajo en otro equipo después de un despido. */
export function takeJob(game: GameState, teamId: number): void {
  game.userTeamId = teamId;
  game.owner = { goal: ownerGoalFor(game, teamId), patience: 55, log: game.owner?.log ?? [] };
  addNews(game, "owner", `${teamName(game, teamId)} contrata a un nuevo gerente general: tú.`, [teamId]);
}

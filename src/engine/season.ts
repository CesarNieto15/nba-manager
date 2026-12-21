import { simGame, type GameResult } from "./gameSim.js";
import { Rng } from "./random.js";
import { buildSchedule, type ScheduledGame } from "./schedule.js";
import { addStatLine, emptyStatLine, type Conference, type League, type Player, type StatLine } from "./types.js";

export interface TeamRecord {
  teamId: number;
  w: number;
  l: number;
  homeW: number;
  homeL: number;
  confW: number;
  confL: number;
  pf: number;
  pa: number;
  /** Victorias contra cada rival (por id). */
  vs: Record<number, number>;
}

export interface GameSummary {
  day: number;
  home: number;
  away: number;
  homePts: number;
  awayPts: number;
  overtimes: number;
  playoffs: boolean;
}

export interface Series {
  round: number; // 0 = primera ronda, 3 = finales
  conf: Conference | "Finals";
  high: number; // mejor sembrado (ventaja de localía)
  low: number;
  highWins: number;
  lowWins: number;
}

export type Phase = "regular" | "playin" | "playoffs" | "done";

export interface SeasonState {
  season: number;
  phase: Phase;
  day: number;
  schedule: ScheduledGame[];
  records: Record<number, TeamRecord>;
  games: GameSummary[];
  /** Sembrados finales 1-8 por conferencia (después del play-in). */
  seeds?: Record<Conference, number[]>;
  playIn?: { conf: Conference; home: number; away: number; kind: "7v8" | "9v10" | "final"; winner?: number }[];
  series: Series[];
  champion?: number;
}

export function newSeason(league: League, seed: number): SeasonState {
  const rng = new Rng(seed);
  const records: Record<number, TeamRecord> = {};
  for (const t of league.teams) {
    records[t.id] = { teamId: t.id, w: 0, l: 0, homeW: 0, homeL: 0, confW: 0, confL: 0, pf: 0, pa: 0, vs: {} };
  }
  return {
    season: league.season,
    phase: "regular",
    day: 0,
    schedule: buildSchedule(league.teams, rng),
    records,
    games: [],
    series: [],
  };
}

const rosterOf = (league: League, teamId: number): Player[] =>
  league.players.filter((p) => p.teamId === teamId && !p.retired);

function teamById(league: League, id: number) {
  const t = league.teams.find((x) => x.id === id);
  if (!t) throw new Error(`Equipo ${id} no existe`);
  return t;
}

function playOne(league: League, state: SeasonState, home: number, away: number, rng: Rng, playoffs: boolean): GameResult {
  const result = simGame(teamById(league, home), rosterOf(league, home), teamById(league, away), rosterOf(league, away), rng);
  const byId = new Map(league.players.map((p) => [p.id, p]));

  // Los lesionados de ambos equipos cumplen un partido de baja.
  for (const teamId of [home, away]) {
    for (const p of rosterOf(league, teamId)) if (p.injuryGames > 0) p.injuryGames--;
  }
  for (const [side, teamId] of [[result.home, home], [result.away, away]] as const) {
    const abbrev = teamById(league, teamId).abbrev;
    for (const [pid, line] of side.box) {
      const p = byId.get(pid)!;
      if (!playoffs && line.min > 0) {
        p.teamsBy ??= {};
        const list = (p.teamsBy[state.season] ??= []);
        if (list[list.length - 1] !== abbrev) list.push(abbrev);
      }
      const bucket = playoffs ? p.playoffStats : p.stats;
      bucket[state.season] ??= emptyStatLine();
      addStatLine(bucket[state.season]!, line);
    }
  }
  for (const inj of result.injuries) {
    const p = byId.get(inj.pid);
    if (p) p.injuryGames = Math.max(p.injuryGames, inj.games);
  }
  state.games.push({
    day: state.day,
    home,
    away,
    homePts: result.home.pts,
    awayPts: result.away.pts,
    overtimes: result.overtimes,
    playoffs,
  });
  return result;
}

function recordRegular(league: League, state: SeasonState, home: number, away: number, r: GameResult): void {
  const h = state.records[home]!;
  const a = state.records[away]!;
  const homeWon = r.home.pts > r.away.pts;
  const sameConf = teamById(league, home).conf === teamById(league, away).conf;
  h.pf += r.home.pts; h.pa += r.away.pts;
  a.pf += r.away.pts; a.pa += r.home.pts;
  const [winner, loser] = homeWon ? [h, a] : [a, h];
  winner.w++;
  loser.l++;
  winner.vs[loser.teamId] = (winner.vs[loser.teamId] ?? 0) + 1;
  if (homeWon) h.homeW++; else h.homeL++;
  if (sameConf) { winner.confW++; loser.confL++; }
}

/** Simula un día. Devuelve false si la temporada ya terminó. */
export function simDay(league: League, state: SeasonState, rng: Rng): boolean {
  if (state.phase === "done") return false;
  if (state.phase === "regular") {
    const today = state.schedule.filter((g) => g.day === state.day);
    for (const g of today) recordRegular(league, state, g.home, g.away, playOne(league, state, g.home, g.away, rng, false));
    state.day++;
    if (!state.schedule.some((g) => g.day >= state.day)) startPlayIn(league, state);
    return true;
  }
  if (state.phase === "playin") {
    simPlayInDay(league, state, rng);
    state.day++;
    return true;
  }
  simPlayoffDay(league, state, rng);
  state.day += 2; // en playoffs se juega día por medio
  return true;
}

export function simToEnd(league: League, state: SeasonState, rng: Rng, stopAt?: Phase): void {
  while (state.phase !== "done" && state.phase !== stopAt) simDay(league, state, rng);
}

const winPct = (r: TeamRecord) => (r.w + r.l === 0 ? 0 : r.w / (r.w + r.l));

/** Clasificación de una conferencia con desempates simplificados. */
export function standings(league: League, state: SeasonState, conf: Conference): TeamRecord[] {
  const recs = league.teams.filter((t) => t.conf === conf).map((t) => state.records[t.id]!);
  return recs.sort((a, b) => {
    const d = winPct(b) - winPct(a);
    if (d !== 0) return d;
    const h2h = (b.vs[a.teamId] ?? 0) - (a.vs[b.teamId] ?? 0);
    if (h2h !== 0) return h2h;
    const confD = b.confW - b.confL - (a.confW - a.confL);
    if (confD !== 0) return confD;
    return b.pf - b.pa - (a.pf - a.pa);
  });
}

function startPlayIn(league: League, state: SeasonState): void {
  state.phase = "playin";
  state.seeds = { East: [], West: [] };
  state.playIn = [];
  for (const conf of ["East", "West"] as Conference[]) {
    const s = standings(league, state, conf).map((r) => r.teamId);
    state.seeds[conf] = s.slice(0, 6);
    state.playIn.push({ conf, home: s[6]!, away: s[7]!, kind: "7v8" });
    state.playIn.push({ conf, home: s[8]!, away: s[9]!, kind: "9v10" });
  }
}

function simPlayInDay(league: League, state: SeasonState, rng: Rng): void {
  const pending = state.playIn!.filter((g) => g.winner === undefined);
  if (pending.length === 0) return startPlayoffs(state);
  for (const g of pending) {
    const r = playOne(league, state, g.home, g.away, rng, false);
    g.winner = r.home.pts > r.away.pts ? g.home : g.away;
  }
  for (const conf of ["East", "West"] as Conference[]) {
    const games = state.playIn!.filter((g) => g.conf === conf);
    const g78 = games.find((g) => g.kind === "7v8")!;
    const g910 = games.find((g) => g.kind === "9v10")!;
    const final = games.find((g) => g.kind === "final");
    if (!final && g78.winner !== undefined && g910.winner !== undefined) {
      const loser78 = g78.winner === g78.home ? g78.away : g78.home;
      state.seeds![conf][6] = g78.winner;
      state.playIn!.push({ conf, home: loser78, away: g910.winner, kind: "final" });
    } else if (final?.winner !== undefined) {
      state.seeds![conf][7] = final.winner;
    }
  }
  if (state.playIn!.every((g) => g.winner !== undefined) && state.playIn!.length === 6) startPlayoffs(state);
}

function startPlayoffs(state: SeasonState): void {
  state.phase = "playoffs";
  for (const conf of ["East", "West"] as Conference[]) {
    const s = state.seeds![conf];
    for (const [a, b] of [[0, 7], [3, 4], [2, 5], [1, 6]] as const) {
      state.series.push({ round: 0, conf, high: s[a]!, low: s[b]!, highWins: 0, lowWins: 0 });
    }
  }
}

const seriesDone = (s: Series) => s.highWins === 4 || s.lowWins === 4;
const seriesWinner = (s: Series) => (s.highWins === 4 ? s.high : s.low);

function simPlayoffDay(league: League, state: SeasonState, rng: Rng): void {
  const round = Math.max(...state.series.map((s) => s.round));
  const active = state.series.filter((s) => s.round === round && !seriesDone(s));
  for (const s of active) {
    const gameNo = s.highWins + s.lowWins; // 0-6, formato 2-2-1-1-1
    const highHome = [0, 1, 4, 6].includes(gameNo);
    const [home, away] = highHome ? [s.high, s.low] : [s.low, s.high];
    const r = playOne(league, state, home, away, rng, true);
    const winner = r.home.pts > r.away.pts ? home : away;
    if (winner === s.high) s.highWins++; else s.lowWins++;
  }
  const current = state.series.filter((s) => s.round === round);
  if (!current.every(seriesDone)) return;

  if (round === 3) {
    state.champion = seriesWinner(current[0]!);
    state.phase = "done";
    return;
  }
  const better = (a: number, b: number) => {
    const ra = state.records[a]!;
    const rb = state.records[b]!;
    return winPct(ra) >= winPct(rb) ? [a, b] : [b, a];
  };
  if (round === 2) {
    const [high, low] = better(seriesWinner(current[0]!), seriesWinner(current[1]!));
    state.series.push({ round: 3, conf: "Finals", high: high!, low: low!, highWins: 0, lowWins: 0 });
    return;
  }
  for (const conf of ["East", "West"] as Conference[]) {
    const winners = current.filter((s) => s.conf === conf).map(seriesWinner);
    for (let i = 0; i < winners.length; i += 2) {
      const [high, low] = better(winners[i]!, winners[i + 1]!);
      state.series.push({ round: round + 1, conf, high: high!, low: low!, highWins: 0, lowWins: 0 });
    }
  }
}

/** Totales de la liga en temporada regular (para calibrar). */
export function leagueTotals(league: League, season: number): StatLine {
  const total = emptyStatLine();
  for (const p of league.players) {
    const s = p.stats[season];
    if (s) addStatLine(total, s);
  }
  return total;
}

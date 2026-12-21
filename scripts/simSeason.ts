/**
 * Simula temporadas completas e imprime promedios por equipo y partido, para comparar con la NBA real.
 * Uso: npm run sim:season -- [temporadas] [semilla] [--prueba]
 * Por defecto usa la liga real 2026-27; con --prueba usa jugadores inventados.
 */
import { readFileSync } from "node:fs";
import { NBA_TEAMS } from "../src/data/teams.js";
import type { League } from "../src/engine/types.js";
import { generateRandomLeague } from "../src/engine/playerGen.js";
import { endOfSeason } from "../src/engine/progression.js";
import { Rng } from "../src/engine/random.js";
import { leagueTotals, newSeason, simToEnd, standings } from "../src/engine/season.js";
import { playerOvr } from "../src/engine/ratings.js";

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const seasons = Number(args[0] ?? 1);
const seed = Number(args[1] ?? 42);
const useTest = process.argv.includes("--prueba");
const league: League = useTest
  ? generateRandomLeague(NBA_TEAMS, 2027, seed)
  : JSON.parse(readFileSync(new URL("../src/data/league-2027.json", import.meta.url), "utf-8"));
const rng = new Rng(seed + 1);

for (let s = 0; s < seasons; s++) {
  const t0 = performance.now();
  const state = newSeason(league, seed + s);
  simToEnd(league, state, rng);
  const ms = performance.now() - t0;
  const tot = leagueTotals(league, league.season);
  const teamGames = state.games.filter((g) => !g.playoffs).length * 2;
  const pg = (x: number) => (x / teamGames).toFixed(1);
  const pct = (a: number, b: number) => ((100 * a) / b).toFixed(1) + "%";
  const champ = league.teams.find((t) => t.id === state.champion)!;
  const east = standings(league, state, "East")[0]!;
  const west = standings(league, state, "West")[0]!;
  const name = (id: number) => league.teams.find((t) => t.id === id)!.abbrev;
  console.log(`\nTemporada ${league.season - 1}-${String(league.season).slice(2)}  (${(ms / 1000).toFixed(1)} s, ${state.games.length} partidos)`);
  console.log(`  PTS ${pg(tot.pts)} | FG ${pct(tot.fgm, tot.fga)} | 3PA ${pg(tot.tpa)} 3P ${pct(tot.tpm, tot.tpa)} | FTA ${pg(tot.fta)} FT ${pct(tot.ftm, tot.fta)}`);
  console.log(`  FGA ${pg(tot.fga)} | ORB ${pg(tot.orb)} DRB ${pg(tot.drb)} | AST ${pg(tot.ast)} | STL ${pg(tot.stl)} BLK ${pg(tot.blk)} TOV ${pg(tot.tov)} PF ${pg(tot.pf)}`);
  console.log(`  Mejor Este ${name(east.teamId)} ${east.w}-${east.l} | Mejor Oeste ${name(west.teamId)} ${west.w}-${west.l} | Campeón ${champ.abbrev}`);
  const top = league.players
    .filter((p) => (p.stats[league.season]?.gp ?? 0) > 50)
    .map((p) => ({ p, s: p.stats[league.season]! }))
    .sort((a, b) => b.s.pts / b.s.gp - a.s.pts / a.s.gp)
    .slice(0, 3);
  for (const { p, s } of top) {
    const g = s.gp;
    console.log(`  ${p.name} (${p.pos}, OVR ${playerOvr(p)}): ${(s.pts / g).toFixed(1)} pts, ${((s.orb + s.drb) / g).toFixed(1)} reb, ${(s.ast / g).toFixed(1)} ast, ${(s.min / g).toFixed(1)} min`);
  }
  const active = league.players.filter((p) => p.teamId !== null && !p.retired);
  const avgOvr = active.reduce((acc, p) => acc + playerOvr(p), 0) / active.length;
  const avgAge = active.reduce((acc, p) => acc + (league.season - p.born), 0) / active.length;
  console.log(`  OVR promedio ${avgOvr.toFixed(1)} | edad promedio ${avgAge.toFixed(1)} | jugadores ${active.length}`);
  endOfSeason(league, rng);
}

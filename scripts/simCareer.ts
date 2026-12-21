/**
 * Juega varias temporadas seguidas con el usuario en piloto automático (draft automático)
 * y muestra cómo evoluciona la liga. Uso: npm run sim:career -- [temporadas] [semilla]
 */
import { readFileSync } from "node:fs";
import { capFor, teamPayroll } from "../src/engine/state.js";
import { newGame, simulate } from "../src/engine/game.js";
import { takeJob } from "../src/engine/legacy.js";
import { playerOvr } from "../src/engine/ratings.js";
import { freeAgents } from "../src/engine/freeAgency.js";
import { standings } from "../src/engine/season.js";
import type { League } from "../src/engine/types.js";

const args = process.argv.slice(2);
const seasons = Number(args[0] ?? 3);
const seed = Number(args[1] ?? 1);
const league: League = JSON.parse(readFileSync(new URL("../src/data/league-2027.json", import.meta.url), "utf-8"));
const game = newGame(league, 23, seed);
game.settings.autoDraft = true;
const abbr = (id: number) => game.league.teams.find((t) => t.id === id)!.abbrev;
const t0 = performance.now();

for (let i = 0; i < seasons; i++) {
  simulate(game, "playoffsEnd", []);
  const s = game.season;
  const east = standings(game.league, s, "East");
  const west = standings(game.league, s, "West");
  const recs = Object.values(s.records).map((r) => r.w).sort((a, b) => b - a);
  const h = game.history[game.history.length - 1]!;
  console.log(`\n${h.season - 1}-${String(h.season).slice(2)}: campeón ${abbr(h.champion)} | mejor Este ${abbr(east[0]!.teamId)} ${east[0]!.w}-${east[0]!.l} | mejor Oeste ${abbr(west[0]!.teamId)} ${west[0]!.w}-${west[0]!.l} | victorias máx ${recs[0]} mín ${recs[29]}`);
  console.log(`  LAL (usuario): ${h.userWins}-${h.userLosses}, ${h.userResult} | dueño ${game.owner?.patience}/100${game.owner?.fired ? " DESPEDIDO" : ""}`);
  const aw = game.awards?.find((a) => a.season === h.season);
  const nm = (id?: number) => game.league.players.find((p) => p.id === id)?.name ?? "-";
  if (aw) console.log(`  MVP ${nm(aw.mvp)} | DPOY ${nm(aw.dpoy)} | ROY ${nm(aw.roy)} | 6MOY ${nm(aw.sixth)} | MIP ${nm(aw.mip)} | FMVP ${nm(aw.finalsMvp)}`);
  if (aw) console.log(`  All-NBA 1: ${aw.allNba[0]?.map(nm).join(", ")}`);
  if (game.owner?.fired) { console.log("  (despedido: toma el trabajo en " + abbr(game.owner.fired.offers[0]!) + ")"); takeJob(game, game.owner.fired.offers[0]!); }
  simulate(game, "nextSeason", []);
  const cap = capFor(game);
  const payrolls = game.league.teams.map((t) => teamPayroll(game, t.id));
  const active = game.league.players.filter((p) => p.teamId !== null && !p.retired);
  const avgOvr = active.reduce((a, p) => a + playerOvr(p), 0) / active.length;
  const over = (x: number) => payrolls.filter((p) => p.total > x).length;
  console.log(`  Nueva temporada ${game.league.season}: tope ${(cap.cap / 1e6).toFixed(1)} M | equipos sobre tope ${over(cap.cap)}, impuesto ${over(cap.tax)}, 2.º apron ${over(cap.apron2)}`);
  console.log(`  Plantillas ${Math.min(...payrolls.map((p) => p.standardCount))}-${Math.max(...payrolls.map((p) => p.standardCount))} | OVR medio ${avgOvr.toFixed(1)} | agentes libres ${freeAgents(game).length} | mensajes ${game.inbox.length}`);
}
const trades = game.inbox.filter((m) => m.kind === "trade").length;
const hof = game.league.players.filter((p) => p.hof !== undefined).map((p) => `${p.name} (${p.hof})`);
console.log(`\nSalón de la fama: ${hof.join(", ") || "nadie"} | noticias ${game.news?.length}`);
console.log(game.news?.slice(-8).map((n) => `  ${n.date} ${n.text}`).join("\n"));
console.log(`\n${((performance.now() - t0) / 1000).toFixed(1)} s en total, ${trades} mensajes de intercambios`);

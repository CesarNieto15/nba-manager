/**
 * Convierte scripts/data/bref-<año>.json (estadísticas, plantillas y contratos reales)
 * en src/data/league-<año>.json: la liga inicial del juego, con atributos calculados.
 *
 * Uso: npx tsx scripts/data/buildLeague.ts 2027
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NBA_TEAMS } from "../../src/data/teams.js";
import { clamp, Rng } from "../../src/engine/random.js";
import { ovr } from "../../src/engine/ratings.js";
import { RATING_KEYS, type League, type Player, type Position, type Ratings } from "../../src/engine/types.js";

interface RawSeason {
  games: number | null;
  games_started: number | null;
  mp_per_g: number | null;
  fg_per_g: number | null;
  fga_per_g: number | null;
  fg3_per_g: number | null;
  fg3a_per_g: number | null;
  ft_per_g: number | null;
  fta_per_g: number | null;
  orb_per_g: number | null;
  drb_per_g: number | null;
  ast_per_g: number | null;
  stl_per_g: number | null;
  blk_per_g: number | null;
  tov_per_g: number | null;
  pf_per_g: number | null;
  pts_per_g: number | null;
  shooting?: Record<string, number | null>;
}

interface RawPlayer {
  bref: string;
  name: string;
  twoWay: boolean;
  team: string;
  pos: string | null;
  heightCm: number;
  weightLb: number | null;
  birthDate: string;
  exp: string | null;
  salaries?: number[];
  option?: "player" | "team";
  stats: Record<string, RawSeason | null>;
}

const here = dirname(fileURLToPath(import.meta.url));
const season = Number(process.argv[2] ?? 2027);
const raw = JSON.parse(readFileSync(join(here, `bref-${season}.json`), "utf-8")) as { players: RawPlayer[] };
const rng = new Rng(season);

const TWO_WAY_SALARY = 636_435;

/** Totales combinados de las dos últimas temporadas (la anterior pesa 70%). */
interface Totals {
  min: number;
  games: number;
  gs: number;
  fg: number; fga: number; fg3: number; fg3a: number; ft: number; fta: number;
  orb: number; drb: number; ast: number; stl: number; blk: number; tov: number; pf: number; pts: number;
  rimA: number; rimM: number; shortA: number; shortM: number; midA: number; midM: number;
}

function combine(p: RawPlayer): Totals {
  const t: Totals = { min: 0, games: 0, gs: 0, fg: 0, fga: 0, fg3: 0, fg3a: 0, ft: 0, fta: 0, orb: 0, drb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0, pts: 0, rimA: 0, rimM: 0, shortA: 0, shortM: 0, midA: 0, midM: 0 };
  const entries: [string, number][] = [[String(season), 1], [String(season - 1), 0.7]];
  for (const [year, weight] of entries) {
    const s = p.stats[year];
    if (!s || !s.games) continue;
    const g = s.games * weight;
    const v = (x: number | null) => (x ?? 0) * g;
    t.games += g;
    t.gs += (s.games_started ?? 0) * weight;
    t.min += v(s.mp_per_g);
    t.fg += v(s.fg_per_g); t.fga += v(s.fga_per_g);
    t.fg3 += v(s.fg3_per_g); t.fg3a += v(s.fg3a_per_g);
    t.ft += v(s.ft_per_g); t.fta += v(s.fta_per_g);
    t.orb += v(s.orb_per_g); t.drb += v(s.drb_per_g); t.ast += v(s.ast_per_g);
    t.stl += v(s.stl_per_g); t.blk += v(s.blk_per_g); t.tov += v(s.tov_per_g);
    t.pf += v(s.pf_per_g); t.pts += v(s.pts_per_g);
    const sh = s.shooting;
    if (sh) {
      const fga = v(s.fga_per_g);
      const a = (k: string) => (sh[k] ?? 0) * fga;
      t.rimA += a("pct_fga_00_03"); t.rimM += a("pct_fga_00_03") * (sh.fg_pct_00_03 ?? 0);
      t.shortA += a("pct_fga_03_10"); t.shortM += a("pct_fga_03_10") * (sh.fg_pct_03_10 ?? 0);
      const mid = a("pct_fga_10_16") + a("pct_fga_16_xx");
      t.midA += mid;
      t.midM += a("pct_fga_10_16") * (sh.fg_pct_10_16 ?? 0) + a("pct_fga_16_xx") * (sh.fg_pct_16_xx ?? 0);
    }
  }
  return t;
}

/** Porcentaje regresado a la media de la liga según el volumen. */
const reg = (made: number, att: number, mean: number, prior: number) => (made + mean * prior) / (att + prior);

const toPos = (pos: string | null, heightCm: number): Position => {
  const p = (pos ?? "").split(/[-/]/)[0];
  if (p === "PG" || p === "SG" || p === "SF" || p === "PF" || p === "C") return p;
  if (p === "G") return heightCm >= 196 ? "SG" : "PG";
  if (p === "F") return heightCm >= 206 ? "PF" : "SF";
  return heightCm >= 210 ? "C" : heightCm >= 203 ? "PF" : heightCm >= 198 ? "SF" : heightCm >= 192 ? "SG" : "PG";
};

const birthYear = (d: string) => {
  const m = d.match(/(\d{4})/);
  const date = new Date(d);
  // Edad al 1 de febrero de la temporada: quien nace después de febrero cuenta un año menos.
  if (!m) return season - 24;
  const year = Number(m[1]);
  return !Number.isNaN(date.getTime()) && date.getMonth() >= 2 ? year + 1 : year;
};

// --- Métricas por 36 minutos ---
interface Metrics {
  p: RawPlayer;
  t: Totals;
  pos: Position;
  mpg: number;
  m: Record<string, number>;
}

const all: Metrics[] = raw.players.map((p) => {
  const t = combine(p);
  const per36 = (x: number) => (t.min > 0 ? (x * 36) / t.min : 0);
  const fga36 = per36(t.fga);
  const rimShare = t.fga > 0 ? (t.rimA + t.shortA * 0.5) / t.fga : 0.3;
  const m = {
    three: reg(t.fg3, t.fg3a, 0.33, 120) * 100 + Math.min(per36(t.fg3a), 10) * 0.8,
    mid: reg(t.midM + t.shortM * 0.5, t.midA + t.shortA * 0.5, 0.42, 60) * 100 + reg(t.ft, t.fta, 0.75, 60) * 20,
    ft: reg(t.ft, t.fta, 0.76, 50) * 100,
    inside: reg(t.rimM, t.rimA, 0.66, 50) * 100 + per36(t.fta) * 1.2 + rimShare * 10,
    handle: per36(t.ast) * 0.6 + fga36 * 0.4 - (t.fga + t.ast > 0 ? (t.tov / (t.fga + t.ast + 0.44 * t.fta)) * 40 : 0),
    pass: per36(t.ast),
    iq: (t.tov > 0 ? Math.min(t.ast / t.tov, 4) : 1.5) + (t.min / Math.max(t.games, 1)) / 10,
    perD: per36(t.stl) * 2 + (t.min / Math.max(t.games, 1)) / 10 - per36(t.pf) * 0.3,
    intD: per36(t.blk) * 1.5 + per36(t.drb) * 0.25,
    stl: per36(t.stl),
    blk: per36(t.blk),
    reb: per36(t.orb) * 1.2 + per36(t.drb),
    usage: fga36 + per36(t.fta) * 0.44 + per36(t.ast) * 0.33,
    pts: per36(t.pts),
    gmsc: per36(t.pts + 0.4 * t.fg - 0.7 * t.fga - 0.4 * (t.fta - t.ft) + 0.7 * t.orb + 0.3 * t.drb + t.stl + 0.7 * t.ast + 0.7 * t.blk - 0.4 * t.pf - t.tov),
    mpg: t.games > 0 ? t.min / t.games : 0,
  };
  const pos = toPos(p.pos, p.heightCm);
  return { p, t, pos, mpg: t.games > 0 ? t.min / t.games : 0, m };
});

const qualified = all.filter((x) => x.t.min >= 400);
const stats: Record<string, { mean: number; sd: number }> = {};
for (const key of Object.keys(qualified[0]!.m)) {
  const vals = qualified.map((x) => x.m[key]!);
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length) || 1;
  stats[key] = { mean, sd };
}
const z = (x: Metrics, key: string) => (x.m[key]! - stats[key]!.mean) / stats[key]!.sd;

/** Atributo 0-100 a partir de una combinación de z-scores, con "nivel" del jugador sumado. */
const rate = (zValue: number, level: number, spread = 11) => Math.round(clamp(47 + level + zValue * spread, 15, 99));

function buildRatings(x: Metrics): { ratings: Ratings; confidence: number } {
  // Confianza en los números: con pocos minutos se acerca al promedio de su perfil.
  const confidence = clamp(x.t.min / 1200, 0, 1);
  const zc = (key: string) => clamp(z(x, key), -2.8, 3.2) * confidence;
  // Nivel general: minutos por partido, titularidades y producción (los mejores juegan más).
  const startRate = x.t.games > 0 ? x.t.gs / x.t.games : 0;
  const level = clamp((x.mpg - 20) * 0.35 + startRate * 2 + zc("usage") * 2.5 + zc("pts") * 2, -10, 14) * (0.4 + 0.6 * confidence);
  const h = (x.p.heightCm - 200) / 8; // z aproximado de altura
  const w = ((x.p.weightLb ?? 220) - 220) / 25;
  const age = season - birthYear(x.p.birthDate);
  const youth = clamp((27 - age) / 6, -1.5, 1.2);

  const ratings: Ratings = {
    three: rate(zc("three"), level * 0.6),
    mid: rate(zc("mid"), level * 0.6),
    ft: rate(zc("ft"), 0, 12),
    inside: rate(zc("inside") * 0.7 + h * 0.3, level * 0.7),
    handle: rate(zc("handle") - h * 0.5, level * 0.6),
    pass: rate(zc("pass") - h * 0.2, level * 0.5),
    iq: rate(zc("iq") * 0.8, level * 0.8 + clamp(age - 25, -4, 6) * 0.6),
    perD: rate(zc("perD") * 0.8 - h * 0.2, level * 0.6),
    intD: rate(zc("intD") * 0.7 + h * 0.4, level * 0.6),
    stl: rate(zc("stl"), level * 0.4),
    blk: rate(zc("blk") * 0.8 + h * 0.3, level * 0.3),
    spd: rate(-h * 0.8 + youth * 0.4 + zc("stl") * 0.3, level * 0.3),
    jmp: rate(youth * 0.5 + zc("blk") * 0.3 + zc("reb") * 0.2, level * 0.3),
    str: rate(w * 0.7 + h * 0.4, level * 0.2),
    endu: rate((x.mpg - 24) / 7, level * 0.4),
    reb: rate(zc("reb") * 0.8 + h * 0.3, level * 0.4),
  };
  // Ancla el OVR al impacto real (Game Score por 36 min y minutos por partido), conservando el perfil.
  const impact = clamp(z(x, "gmsc"), -2.5, 4) * 0.65 + clamp(z(x, "mpg"), -2.5, 2.5) * 0.35;
  const target = 50 + (impact * 8.5 + clamp(age - 30, 0, 8) * -0.3) * confidence - (1 - confidence) * 5;
  for (let i = 0; i < 4; i++) {
    const diff = (target - ovr(ratings, x.pos)) / 1.4;
    for (const k of RATING_KEYS) if (k !== "ft") ratings[k] = Math.round(clamp(ratings[k] + diff, 10, 99));
  }
  return { ratings, confidence };
}

const teamByAbbrev = new Map(NBA_TEAMS.map((t) => [t.abbrev, t]));
const players: Player[] = [];
let nextId = 1;
for (const x of all) {
  const { ratings, confidence } = buildRatings(x);
  // Sin datos (novatos): perfil discreto según posición, con algo de variación.
  if (confidence < 0.15) {
    for (const k of RATING_KEYS) ratings[k] = Math.round(clamp(ratings[k] - 4 + rng.normal(0, 4), 15, 99));
  }
  const born = birthYear(x.p.birthDate);
  const age = season - born;
  const current = ovr(ratings, x.pos);
  const youth = Math.max(0, 26 - age);
  const pot = Math.round(clamp(current + youth * rng.uniform(0.5, 2), current, 95));
  const salaries = x.p.salaries && x.p.salaries.length > 0 ? x.p.salaries : [TWO_WAY_SALARY];
  const team = teamByAbbrev.get(x.p.team);
  players.push({
    id: nextId++,
    name: x.p.name,
    teamId: team ? team.id : null,
    pos: x.pos,
    born,
    exp: x.p.exp && /^\d+$/.test(x.p.exp) ? Number(x.p.exp) : 0,
    heightCm: x.p.heightCm,
    ratings,
    hidden: { pot, workEthic: rng.int(30, 90), injuryProne: rng.int(10, 70) },
    contract: {
      salaries,
      startSeason: season,
      ...(x.p.option ? { option: x.p.option } : {}),
      ...(x.p.twoWay ? { twoWay: true } : {}),
    },
    stats: {},
    playoffStats: {},
    injuryGames: 0,
  });
}

const league: League = {
  season,
  teams: NBA_TEAMS.map(({ nbaId: _nbaId, ...t }) => t),
  players,
  nextPlayerId: nextId,
};
const outPath = join(here, "../../src/data", `league-${season}.json`);
writeFileSync(outPath, JSON.stringify(league));

const top = [...players].sort((a, b) => ovr(b.ratings, b.pos) - ovr(a.ratings, a.pos)).slice(0, 25);
console.log(`${players.length} jugadores -> ${outPath}`);
for (const p of top) {
  const t = league.teams.find((tt) => tt.id === p.teamId)?.abbrev ?? "FA";
  console.log(`${String(ovr(p.ratings, p.pos)).padStart(3)} ${p.name} (${p.pos}, ${t}, ${season - p.born} años)`);
}

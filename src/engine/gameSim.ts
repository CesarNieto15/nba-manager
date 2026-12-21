import { composites, playerOvr, type Composites } from "./ratings.js";
import { clamp, Rng } from "./random.js";
import { emptyStatLine, type Player, type StatLine, type Team } from "./types.js";

/** Parámetros de calibración. Ajustados para parecerse a los promedios de la NBA actual. */
export const SIM = {
  quarterSeconds: 720,
  overtimeSeconds: 300,
  possessionSeconds: 14.5,
  possessionSd: 4.5,
  baseTov: 0.145,
  stealShareOfTov: 0.62,
  base3: 0.333,
  baseMid: 0.42,
  baseRim: 0.62,
  blockRate: 0.14,
  midBlockRate: 0.03,
  teamReboundShare: 0.15,
  shootingFoul: { three: 0.015, mid: 0.06, rim: 0.165 },
  bonusFoulPerPossession: 0.05,
  plainFoulPerPossession: 0.075,
  baseOrb: 0.24,
  homeBoost: 0.009,
  assistRate: { three: 0.82, mid: 0.5, rim: 0.55 },
  drainPerSecond: 0.00036,
  recoverPerSecond: 0.0009,
  injuryPer48: 0.0045,
  /** Ventaja en % de acierto por cada punto de OVR promedio en cancha sobre el rival. */
  ovrEdge: 0.0075,
  orbExponent: 1,
};

/** Minutos objetivo por lugar en la rotación (suma 240). */
const MINUTES_BY_SLOT = [34, 33, 32, 31, 30, 22, 20, 17, 12, 8, 1];

export interface TeamGameResult {
  teamId: number;
  pts: number;
  quarters: number[];
  box: Map<number, StatLine>;
  starters: number[];
}

export interface Injury {
  pid: number;
  games: number;
}

export interface GameResult {
  home: TeamGameResult;
  away: TeamGameResult;
  overtimes: number;
  injuries: Injury[];
}

type ShotType = "three" | "mid" | "rim";

class Side {
  readonly comp: Composites[];
  readonly ovr: number[];
  readonly stats: StatLine[];
  readonly energy: number[];
  readonly seconds: number[];
  readonly target: number[];
  onCourt: number[] = [];
  pts = 0;
  quarters: number[] = [];
  starters: number[] = [];

  constructor(readonly team: Team, readonly players: Player[], readonly isHome: boolean) {
    this.comp = players.map(composites);
    this.ovr = players.map(playerOvr);
    this.stats = players.map(() => emptyStatLine());
    this.energy = players.map(() => 1);
    this.seconds = players.map(() => 0);
    const raw = players.map((_, i) => MINUTES_BY_SLOT[i] ?? 0);
    const total = raw.reduce((a, b) => a + b, 0);
    this.target = raw.map((m) => (m * 240) / total);
  }

  perf(i: number): number {
    return 0.86 + 0.14 * (this.energy[i] ?? 1);
  }

  avg(key: keyof Composites): number {
    let s = 0;
    for (const i of this.onCourt) s += this.comp[i]![key] * this.perf(i);
    return s / this.onCourt.length;
  }

  /** OVR promedio de los 5 en cancha, afectado por el cansancio. */
  avgOvr(): number {
    let s = 0;
    for (const i of this.onCourt) s += this.ovr[i]! * this.perf(i);
    return s / this.onCourt.length;
  }

  /** Elige los 5 en cancha según minutos objetivo pendientes y cansancio. */
  substitute(remainingSeconds: number): void {
    const remainingMin = Math.max(remainingSeconds / 60, 1);
    const scored = this.players.map((_, i) => {
      const s = this.stats[i]!;
      if (s.pf >= 6) return { i, p: -Infinity };
      const behind = (this.target[i]! - this.seconds[i]! / 60) / remainingMin;
      const tired = (this.energy[i] ?? 1) < 0.72 ? 0.6 : 0;
      return { i, p: behind - tired + (this.target[i]! > 0 ? 0 : -5) };
    });
    scored.sort((a, b) => b.p - a.p);
    this.onCourt = scored.slice(0, 5).map((x) => x.i);
  }

  tick(seconds: number): void {
    const on = new Set(this.onCourt);
    for (let i = 0; i < this.players.length; i++) {
      if (on.has(i)) {
        this.seconds[i]! += seconds;
        const drain = SIM.drainPerSecond * (1.45 - this.comp[i]!.endurance);
        this.energy[i] = Math.max(0.3, this.energy[i]! - drain * seconds);
      } else {
        this.energy[i] = Math.min(1, this.energy[i]! + SIM.recoverPerSecond * seconds);
      }
    }
  }

  plusMinus(points: number): void {
    for (const i of this.onCourt) this.stats[i]!.pm += points;
  }
}

/** Ordena la plantilla disponible según la rotación del equipo o por OVR. */
export function rotationOrder(team: Team, roster: Player[]): Player[] {
  const healthy = roster.filter((p) => p.injuryGames <= 0);
  const byOvr = [...healthy].sort((a, b) => playerOvr(b) - playerOvr(a));
  if (!team.rotation) return byOvr;
  const map = new Map(healthy.map((p) => [p.id, p]));
  const ordered = team.rotation.map((id) => map.get(id)).filter((p): p is Player => !!p);
  const rest = byOvr.filter((p) => !team.rotation!.includes(p.id));
  return [...ordered, ...rest];
}

export function simGame(
  homeTeam: Team,
  homeRoster: Player[],
  awayTeam: Team,
  awayRoster: Player[],
  rng: Rng,
): GameResult {
  const home = new Side(homeTeam, rotationOrder(homeTeam, homeRoster).slice(0, 13), true);
  const away = new Side(awayTeam, rotationOrder(awayTeam, awayRoster).slice(0, 13), false);
  if (home.players.length < 5 || away.players.length < 5) {
    throw new Error(`Equipo sin 5 jugadores sanos: ${homeTeam.abbrev} vs ${awayTeam.abbrev}`);
  }

  const totalRegulation = SIM.quarterSeconds * 4;
  let elapsed = 0;
  let period = 0;
  let offense = rng.chance(0.5) ? home : away;

  const playPeriod = (length: number, isOvertime: boolean) => {
    let clock = length;
    let sinceSub = 0;
    const startHome = home.pts;
    const startAway = away.pts;
    const remaining = () => (isOvertime ? clock : totalRegulation - elapsed);
    home.substitute(remaining());
    away.substitute(remaining());
    if (period === 0) {
      home.starters = home.onCourt.map((i) => home.players[i]!.id);
      away.starters = away.onCourt.map((i) => away.players[i]!.id);
    }
    while (clock > 0) {
      const duration = Math.min(clock, clamp(rng.normal(SIM.possessionSeconds, SIM.possessionSd), 4, 24));
      home.tick(duration);
      away.tick(duration);
      clock -= duration;
      elapsed += duration;
      sinceSub += duration;
      const defense = offense === home ? away : home;
      simPossession(offense, defense, rng);
      offense = defense;
      if (sinceSub >= 150 && clock > 20) {
        home.substitute(remaining());
        away.substitute(remaining());
        sinceSub = 0;
      }
    }
    home.quarters.push(home.pts - startHome);
    away.quarters.push(away.pts - startAway);
    period++;
  };

  for (let q = 0; q < 4; q++) playPeriod(SIM.quarterSeconds, false);
  let overtimes = 0;
  while (home.pts === away.pts) {
    playPeriod(SIM.overtimeSeconds, true);
    overtimes++;
  }

  const injuries: Injury[] = [];
  for (const side of [home, away]) {
    side.players.forEach((p, i) => {
      const min = side.seconds[i]! / 60;
      const s = side.stats[i]!;
      s.min = min;
      if (min > 0) s.gp = 1;
      if (side.starters.includes(p.id)) s.gs = 1;
      const risk = (SIM.injuryPer48 * min) / 48 * (0.5 + p.hidden.injuryProne / 100);
      if (min > 0 && rng.chance(risk)) {
        const games = Math.max(1, Math.round(Math.exp(rng.normal(1.3, 1.1))));
        injuries.push({ pid: p.id, games: Math.min(games, 82) });
      }
    });
  }

  const toResult = (side: Side): TeamGameResult => ({
    teamId: side.team.id,
    pts: side.pts,
    quarters: side.quarters,
    box: new Map(side.players.map((p, i) => [p.id, side.stats[i]!])),
    starters: side.starters,
  });

  return { home: toResult(home), away: toResult(away), overtimes, injuries };
}

function pickWeighted(side: Side, rng: Rng, weight: (i: number) => number, exclude?: number): number {
  const candidates = side.onCourt.filter((i) => i !== exclude);
  const idx = rng.weightedIndex(candidates.map(weight));
  return candidates[idx]!;
}

function score(off: Side, def: Side, pts: number): void {
  off.pts += pts;
  off.plusMinus(pts);
  def.plusMinus(-pts);
}

function freeThrows(off: Side, def: Side, shooter: number, n: number, rng: Rng): boolean {
  const s = off.stats[shooter]!;
  let lastMade = true;
  const pct = clamp(0.78 + (off.comp[shooter]!.freeThrow - 0.5) * 0.6, 0.4, 0.95);
  for (let k = 0; k < n; k++) {
    s.fta++;
    lastMade = rng.chance(pct);
    if (lastMade) {
      s.ftm++;
      s.pts++;
      score(off, def, 1);
    }
  }
  return lastMade;
}

function simPossession(off: Side, def: Side, rng: Rng): void {
  // Faltas sin tiro (antes del bonus) y en bonus.
  if (rng.chance(SIM.plainFoulPerPossession)) {
    def.stats[pickWeighted(def, rng, () => 1)]!.pf++;
  }
  if (rng.chance(SIM.bonusFoulPerPossession)) {
    def.stats[pickWeighted(def, rng, () => 1)]!.pf++;
    const fouled = pickWeighted(off, rng, (i) => off.comp[i]!.usage + 0.05);
    const made = freeThrows(off, def, fouled, 2, rng);
    if (made) return;
    return rebound(off, def, rng, true) ? shotLoop(off, def, rng, 1) : undefined;
  }

  // Pérdida.
  const safety = off.avg("ballSafety");
  const pressure = def.avg("stealing");
  const tovProb = clamp(SIM.baseTov * (1 + (0.55 - safety) * 1.3) * (1 + (pressure - 0.5) * 0.9), 0.06, 0.25);
  if (rng.chance(tovProb)) {
    const loser = pickWeighted(off, rng, (i) => off.comp[i]!.usage * (1.4 - off.comp[i]!.ballSafety) + 0.02);
    off.stats[loser]!.tov++;
    if (rng.chance(SIM.stealShareOfTov)) {
      const stealer = pickWeighted(def, rng, (i) => Math.pow(def.comp[i]!.stealing, 2));
      def.stats[stealer]!.stl++;
    }
    return;
  }

  shotLoop(off, def, rng, 0);
}

function shotLoop(off: Side, def: Side, rng: Rng, putbacks: number): void {
  for (let attempt = putbacks; attempt < 5; attempt++) {
    const shooter = pickWeighted(off, rng, (i) => off.comp[i]!.usage * off.perf(i));
    const c = off.comp[shooter]!;
    const types: ShotType[] = ["three", "mid", "rim"];
    // Tras rebote ofensivo, más tiros cerca del aro.
    const rimBias = attempt > 0 ? 1.8 : 1;
    const type = types[rng.weightedIndex([c.tendency3, c.tendencyMid, c.tendencyRim * rimBias])]!;
    const perf = off.perf(shooter);
    const homeAdj = off.isHome ? SIM.homeBoost : -SIM.homeBoost;

    let prob: number;
    if (type === "three") prob = SIM.base3 + (c.shoot3 - 0.5) * 0.42 - (def.avg("perimeterD") - 0.5) * 0.14;
    else if (type === "mid") prob = SIM.baseMid + (c.shootMid - 0.5) * 0.38 - (def.avg("perimeterD") - 0.5) * 0.12;
    else prob = SIM.baseRim + (c.finish - 0.5) * 0.42 - (def.avg("interiorD") - 0.5) * 0.18;
    prob += (off.avgOvr() - def.avgOvr()) * SIM.ovrEdge;
    prob = clamp((prob + homeAdj) * (0.92 + 0.08 * perf), 0.12, 0.85);

    const s = off.stats[shooter]!;
    const value = type === "three" ? 3 : 2;
    const fouled = rng.chance(SIM.shootingFoul[type]);

    if (fouled) {
      def.stats[pickWeighted(def, rng, (i) => (type === "rim" ? def.comp[i]!.interiorD : def.comp[i]!.perimeterD))]!.pf++;
      const made = rng.chance(prob * 0.6);
      if (made) {
        s.fga++;
        s.fgm++;
        if (type === "three") { s.tpa++; s.tpm++; }
        s.pts += value;
        score(off, def, value);
        maybeAssist(off, shooter, type, rng);
        const ftMade = freeThrows(off, def, shooter, 1, rng);
        if (ftMade) return;
      } else {
        const ftMade = freeThrows(off, def, shooter, value, rng);
        if (ftMade) return;
      }
      if (rebound(off, def, rng, true)) continue;
      return;
    }

    s.fga++;
    if (type === "three") s.tpa++;

    if (type !== "three") {
      const base = type === "rim" ? SIM.blockRate : SIM.midBlockRate;
      const blockChance = clamp(base + (def.avg("blocking") - 0.5) * 0.12, 0.02, 0.2);
      if (rng.chance(blockChance)) {
        const blocker = pickWeighted(def, rng, (i) => Math.pow(def.comp[i]!.blocking, 3));
        def.stats[blocker]!.blk++;
        if (rebound(off, def, rng, false)) continue;
        return;
      }
    }

    if (rng.chance(prob)) {
      s.fgm++;
      if (type === "three") s.tpm++;
      s.pts += value;
      score(off, def, value);
      maybeAssist(off, shooter, type, rng);
      return;
    }

    if (rebound(off, def, rng, false)) continue;
    return;
  }
}

function maybeAssist(off: Side, shooter: number, type: ShotType, rng: Rng): void {
  const rate = SIM.assistRate[type] * (0.75 + off.avg("passing") * 0.5);
  if (!rng.chance(rate)) return;
  const passer = pickWeighted(off, rng, (i) => Math.pow(off.comp[i]!.passing, 3), shooter);
  off.stats[passer]!.ast++;
}

/** Devuelve true si el ataque recupera el balón. */
function rebound(off: Side, def: Side, rng: Rng, afterFreeThrow: boolean): boolean {
  const offReb = off.avg("rebounding");
  const defReb = def.avg("rebounding");
  let orb = SIM.baseOrb * Math.pow(offReb / Math.max(defReb, 0.05), SIM.orbExponent);
  if (afterFreeThrow) orb *= 0.55;
  const offensive = rng.chance(clamp(orb, 0.08, 0.45));
  if (rng.chance(SIM.teamReboundShare)) return offensive; // rebote de equipo
  if (offensive) {
    off.stats[pickWeighted(off, rng, (i) => Math.pow(Math.max(off.comp[i]!.rebounding, 0.05), 3))]!.orb++;
    return true;
  }
  def.stats[pickWeighted(def, rng, (i) => Math.pow(Math.max(def.comp[i]!.rebounding, 0.05), 3))]!.drb++;
  return false;
}

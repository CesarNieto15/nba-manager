import { Rng } from "./random.js";
import type { Team } from "./types.js";

export interface ScheduledGame {
  day: number;
  home: number;
  away: number;
}

/**
 * Calendario de 82 partidos con el formato real de la NBA:
 * 4 contra cada rival de división (16), 4 contra 6 equipos de la conferencia (24),
 * 3 contra los otros 4 de la conferencia (12) y 2 contra cada equipo de la otra conferencia (30).
 */
export function buildMatchups(teams: Team[]): { home: number; away: number }[] {
  const games: { home: number; away: number }[] = [];
  const add = (home: number, away: number, n: number) => {
    for (let i = 0; i < n; i++) games.push({ home, away });
  };

  const byConf = (conf: string) => teams.filter((t) => t.conf === conf);
  for (const conf of ["East", "West"]) {
    const confTeams = byConf(conf);
    const divNames = [...new Set(confTeams.map((t) => t.div))];
    if (divNames.length !== 3) throw new Error("Cada conferencia necesita 3 divisiones");
    const divs = divNames.map((d) => confTeams.filter((t) => t.div === d));
    if (divs.some((d) => d.length !== 5)) throw new Error("Cada división necesita 5 equipos");

    // División: 4 partidos (2 y 2).
    for (const div of divs) {
      for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) {
        add(div[i]!.id, div[j]!.id, 2);
        add(div[j]!.id, div[i]!.id, 2);
      }
    }
    // Otras divisiones de la conferencia: el equipo i de X juega 3 veces contra j = i e i+1 de Y.
    for (let x = 0; x < 3; x++) for (let y = x + 1; y < 3; y++) {
      const X = divs[x]!;
      const Y = divs[y]!;
      for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
        const a = X[i]!.id;
        const b = Y[j]!.id;
        if (j === i) { add(a, b, 2); add(b, a, 1); }
        else if (j === (i + 1) % 5) { add(a, b, 1); add(b, a, 2); }
        else { add(a, b, 2); add(b, a, 2); }
      }
    }
  }
  // Otra conferencia: 2 partidos (1 y 1).
  for (const e of byConf("East")) for (const w of byConf("West")) {
    add(e.id, w.id, 1);
    add(w.id, e.id, 1);
  }
  return games;
}

/** Reparte los partidos en días: nadie juega dos veces el mismo día. */
export function buildSchedule(teams: Team[], rng: Rng): ScheduledGame[] {
  const pending = rng.shuffle(buildMatchups(teams));
  const remaining = new Map<number, number>();
  for (const g of pending) {
    remaining.set(g.home, (remaining.get(g.home) ?? 0) + 1);
    remaining.set(g.away, (remaining.get(g.away) ?? 0) + 1);
  }
  const schedule: ScheduledGame[] = [];
  let day = 0;
  const lastPlayed = new Map<number, number>();
  while (pending.length > 0) {
    const busy = new Set<number>();
    const maxToday = 6 + (day % 3 === 0 ? 3 : 0);
    // Prioriza a los equipos con más partidos pendientes y que no jugaron ayer.
    pending.sort((a, b) => priority(b) - priority(a));
    let count = 0;
    for (let i = 0; i < pending.length && count < maxToday; ) {
      const g = pending[i]!;
      if (busy.has(g.home) || busy.has(g.away)) { i++; continue; }
      busy.add(g.home);
      busy.add(g.away);
      schedule.push({ day, ...g });
      lastPlayed.set(g.home, day);
      lastPlayed.set(g.away, day);
      remaining.set(g.home, remaining.get(g.home)! - 1);
      remaining.set(g.away, remaining.get(g.away)! - 1);
      pending.splice(i, 1);
      count++;
    }
    day++;
  }
  return schedule;

  function priority(g: { home: number; away: number }): number {
    const rest = (t: number) => (lastPlayed.get(t) === day - 1 ? -3 : 0);
    return (remaining.get(g.home) ?? 0) + (remaining.get(g.away) ?? 0) + rest(g.home) + rest(g.away) + rng.next();
  }
}

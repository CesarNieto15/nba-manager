import { describe, expect, it } from "vitest";
import { NBA_TEAMS } from "../src/data/teams.js";
import { simGame } from "../src/engine/gameSim.js";
import { generateRandomLeague } from "../src/engine/playerGen.js";
import { endOfSeason } from "../src/engine/progression.js";
import { Rng } from "../src/engine/random.js";
import { buildMatchups, buildSchedule } from "../src/engine/schedule.js";
import { newSeason, simToEnd } from "../src/engine/season.js";

const teams = NBA_TEAMS;

describe("calendario", () => {
  it("cada equipo juega 82 partidos, 41 de local", () => {
    const games = buildMatchups(teams);
    expect(games).toHaveLength(1230);
    for (const t of teams) {
      expect(games.filter((g) => g.home === t.id)).toHaveLength(41);
      expect(games.filter((g) => g.away === t.id)).toHaveLength(41);
    }
  });

  it("nadie juega dos veces el mismo día", () => {
    const schedule = buildSchedule(teams, new Rng(1));
    const seen = new Set<string>();
    for (const g of schedule) {
      for (const t of [g.home, g.away]) {
        const key = `${g.day}-${t}`;
        expect(seen.has(key)).toBe(false);
        seen.add(key);
      }
    }
    const days = Math.max(...schedule.map((g) => g.day)) + 1;
    expect(days).toBeLessThan(200);
  });
});

describe("partido", () => {
  const league = generateRandomLeague(teams, 2027, 5);
  const roster = (id: number) => league.players.filter((p) => p.teamId === id);

  it("la caja cuadra con el marcador y los minutos", () => {
    const r = simGame(teams[0]!, roster(1), teams[1]!, roster(2), new Rng(9));
    for (const side of [r.home, r.away]) {
      const lines = [...side.box.values()];
      expect(lines.reduce((a, s) => a + s.pts, 0)).toBe(side.pts);
      const minutes = lines.reduce((a, s) => a + s.min, 0);
      expect(minutes).toBeCloseTo(240 + 25 * r.overtimes, 3);
      expect(side.quarters.reduce((a, b) => a + b, 0)).toBe(side.pts);
      expect(side.starters).toHaveLength(5);
    }
    expect(r.home.pts).not.toBe(r.away.pts);
  });

  it("es reproducible con la misma semilla", () => {
    const a = simGame(teams[2]!, roster(3), teams[3]!, roster(4), new Rng(123));
    const b = simGame(teams[2]!, roster(3), teams[3]!, roster(4), new Rng(123));
    expect([a.home.pts, a.away.pts]).toEqual([b.home.pts, b.away.pts]);
  });
});

describe("temporada", () => {
  it("se juega completa y hay campeón", () => {
    const league = generateRandomLeague(teams, 2027, 11);
    const state = newSeason(league, 3);
    simToEnd(league, state, new Rng(4));
    expect(state.phase).toBe("done");
    for (const r of Object.values(state.records)) expect(r.w + r.l).toBe(82);
    expect(state.seeds!.East).toHaveLength(8);
    expect(state.seeds!.West).toHaveLength(8);
    expect(state.series.filter((s) => s.round === 0)).toHaveLength(8);
    const finals = state.series.find((s) => s.round === 3)!;
    expect([finals.high, finals.low]).toContain(state.champion);
    // Avanza al año siguiente con progresión.
    endOfSeason(league, new Rng(5));
    expect(league.season).toBe(2028);
  });
});

import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { capFor, teamPayroll, type GameState } from "../src/engine/state.js";
import { newGame, simulate } from "../src/engine/game.js";
import { talentCurve } from "../src/engine/progression.js";
import type { League } from "../src/engine/types.js";

const league = (): League => JSON.parse(readFileSync(new URL("../src/data/league-2027.json", import.meta.url), "utf-8"));

describe("equilibrio de la liga tras dos temporadas", () => {
  let game: GameState;
  let before: number[];
  beforeAll(() => {
    game = newGame(league(), 14, 5);
    game.settings.autoDraft = true;
    before = talentCurve(game.league);
    for (let i = 0; i < 2; i++) {
      game.owner!.patience = 100;
      simulate(game, "nextSeason", []);
    }
  }, 120_000);

  it("ningún equipo de la IA queda bajo la nómina mínima", () => {
    const min = capFor(game).minPayroll;
    for (const t of game.league.teams) if (t.id !== game.userTeamId) expect(teamPayroll(game, t.id).total).toBeGreaterThanOrEqual(min - 1);
  });

  it("las medias de los mejores no se inflan", () => {
    const mean = (a: number[]) => a.slice(0, 100).reduce((x, y) => x + y, 0) / 100;
    expect(Math.abs(mean(talentCurve(game.league)) - mean(before))).toBeLessThan(2.5);
  });

  it("la IA hace cambios sin regalar un montón de selecciones", () => {
    const trades = game.news!.filter((n) => n.kind === "trade");
    expect(trades.length).toBeGreaterThan(10);
    // Cada lado puede poner como mucho 3 selecciones.
    for (const n of trades) for (const side of n.text.split(";")) expect((side.match(/ronda/g) ?? []).length).toBeLessThanOrEqual(3);
  });
});

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CAP_2027, luxuryTax, rookieScale } from "../src/engine/cap.js";
import { buildDraftOrder, initialPicks, pickId } from "../src/engine/draft.js";
import { freeAgents, makeOffer } from "../src/engine/freeAgency.js";
import { expiring, newGame, offerResign, resignAsk, simulate, userDraftPick } from "../src/engine/game.js";
import { Rng } from "../src/engine/random.js";
import { playerOvr } from "../src/engine/ratings.js";
import { teamPayroll } from "../src/engine/state.js";
import { proposeTrade, validateTrade } from "../src/engine/trade.js";
import type { League } from "../src/engine/types.js";

const loadLeague = (): League => JSON.parse(readFileSync(new URL("../src/data/league-2027.json", import.meta.url), "utf-8"));
const LAL = 23;

describe("límite salarial", () => {
  it("impuesto progresivo por tramos de 5 M", () => {
    expect(luxuryTax(CAP_2027, CAP_2027.tax)).toBe(0);
    expect(luxuryTax(CAP_2027, CAP_2027.tax + 5_000_000)).toBe(7_500_000);
    expect(luxuryTax(CAP_2027, CAP_2027.tax + 10_000_000)).toBe(7_500_000 + 8_750_000);
  });
  it("escala de novatos decrece con la selección", () => {
    expect(rookieScale(CAP_2027, 1)).toBeGreaterThan(rookieScale(CAP_2027, 30) * 4);
  });
});

describe("draft", () => {
  it("la lotería solo mueve a los 14 sin playoffs y hay 60 selecciones", () => {
    const league = loadLeague();
    const byRecord = league.teams.map((t) => t.id);
    const nonPlayoff = new Set(byRecord.slice(0, 14));
    const d = buildDraftOrder(2027, byRecord, nonPlayoff, initialPicks(league, 2027), new Rng(3));
    expect(d.slots).toHaveLength(60);
    for (const s of d.slots.slice(0, 14)) expect(nonPlayoff.has(s.originalTeamId)).toBe(true);
    expect(d.slots.slice(14, 30).map((s) => s.originalTeamId)).toEqual(byRecord.slice(14));
  });
});

describe("intercambios", () => {
  it("rechaza recibir mucho más salario estando sobre el tope", () => {
    const game = newGame(loadLeague(), LAL, 1);
    const lal = game.league.players.filter((p) => p.teamId === LAL && !p.contract?.twoWay);
    const cheap = lal.sort((a, b) => a.contract!.salaries[0]! - b.contract!.salaries[0]!)[0]!;
    const star = game.league.players.find((p) => p.name === "Nikola Jokić")!;
    const errors = validateTrade(game, {
      sides: [
        { teamId: LAL, playerIds: [cheap.id], pickIds: [] },
        { teamId: star.teamId!, playerIds: [star.id], pickIds: [] },
      ],
    });
    expect(errors.join(" ")).toMatch(/tope|apron/);
  });

  it("la IA no regala a su estrella por una segunda ronda", () => {
    const game = newGame(loadLeague(), LAL, 1);
    const star = game.league.players.find((p) => p.name === "Shai Gilgeous-Alexander")!;
    const lalPick = game.picks.find((p) => p.ownerId === LAL && p.round === 2)!;
    const res = proposeTrade(game, {
      sides: [
        { teamId: LAL, playerIds: [], pickIds: [pickId(lalPick)] },
        { teamId: star.teamId!, playerIds: [star.id], pickIds: [] },
      ],
    });
    expect(res.ok).toBe(false);
    expect(star.teamId).not.toBe(LAL);
  });
});

describe("ciclo completo", () => {
  it("draft, renovaciones, agencia libre y nueva temporada", () => {
    const game = newGame(loadLeague(), LAL, 7);
    const r1 = simulate(game, "month", []);
    expect(r1.days).toBeGreaterThanOrEqual(28);

    simulate(game, "playoffsEnd", []);
    expect(game.history).toHaveLength(1);
    expect(game.draft?.slots).toHaveLength(60);

    // Draft: se detiene en el turno del usuario y deja elegir.
    let r = simulate(game, "draft");
    while (r.stop === "draft-pick") {
      const best = game.league.players.filter((p) => p.prospect === 2027).sort((a, b) => playerOvr(b) - playerOvr(a))[0]!;
      expect(userDraftPick(game, best.id)).toBeNull();
      expect(best.teamId).toBe(LAL);
      r = simulate(game, "draft");
    }
    expect(game.phase).toBe("resign");

    // Renovar a un jugador que termina contrato, pagando lo que pide.
    const exp = expiring(game, LAL).filter((p) => !p.contract?.twoWay);
    if (exp.length) {
      const p = exp[0]!;
      const ask = resignAsk(game, p);
      expect(offerResign(game, p.id, ask.salary, ask.years).ok).toBe(true);
    }

    simulate(game, "freeAgency", []);
    expect(game.phase).toBe("freeAgency");
    expect(game.league.season).toBe(2028);

    // Ofertar al mejor agente libre al mínimo: lo normal es que no acepte enseguida, pero la oferta queda registrada.
    const fa = freeAgents(game).sort((a, b) => playerOvr(b) - playerOvr(a))[0]!;
    const err = makeOffer(game, LAL, fa.id, 1_000_000_000, 2);
    expect(err).toBeTruthy(); // más que el máximo
    simulate(game, "nextSeason", []);
    expect(game.phase).toBe("regular");
    for (const t of game.league.teams) {
      const pr = teamPayroll(game, t.id);
      expect(pr.standardCount).toBeGreaterThanOrEqual(13);
      expect(pr.standardCount).toBeLessThanOrEqual(15);
    }
    expect(Math.min(...game.picks.map((p) => p.season))).toBe(2028);
  }, 60_000);
});

import { addNews } from "./legacy.js";
import { daysBetween, keyDates } from "./calendar.js";
import { contractEnd, maxSalaryFor, minSalaryFor, ROSTER_MAX, ROSTER_MIN, salaryIn } from "./cap.js";
import { clamp, Rng } from "./random.js";
import { playerOvr } from "./ratings.js";
import { capFor, millions, sendMessage, teamName, teamPayroll, type ContractOffer, type GameState } from "./state.js";
import type { Player } from "./types.js";
import { buildSalaries, desiredYears, marketSalary, playerValue, teamStrategy, teamStrength } from "./value.js";

export const freeAgents = (game: GameState): Player[] =>
  game.league.players.filter((p) => p.teamId === null && !p.retired && p.prospect === undefined);

/** Lo que pide un agente libre. Se fija una vez por mercado, con algo de variación. */
export function askFor(game: GameState, p: Player, rng?: Rng): { salary: number; years: number } {
  const existing = game.asks[p.id];
  if (existing) return existing;
  const cap = capFor(game);
  const mood = rng ? rng.uniform(0.95, 1.15) : 1.05;
  const salary = clamp(Math.round((marketSalary(p, cap, game.league.season) * mood) / 10_000) * 10_000, minSalaryFor(cap, p.exp), maxSalaryFor(cap, p.exp));
  const ask = { salary, years: desiredYears(p, game.league.season) };
  game.asks[p.id] = ask;
  return ask;
}

export type SigningMethod = "espacio" | "bird" | "mínimo" | "mid-level" | "mid-level contribuyente" | "mid-level con espacio";

/** ¿Con qué mecanismo puede fichar este equipo a este jugador por ese salario? null = no puede. */
export function signingMethod(game: GameState, teamId: number, p: Player, firstYear: number, years: number): SigningMethod | null {
  const cap = capFor(game);
  const pr = teamPayroll(game, teamId);
  if (pr.standardCount >= ROSTER_MAX) return null;
  if (firstYear > maxSalaryFor(cap, p.exp)) return null;
  const after = pr.total + firstYear;
  const hard = game.hardCapped[teamId];
  if (hard && after > cap.apron1) return null;
  if (p.lastTeamId === teamId && years <= 5) return "bird";
  if (years > 4) return null;
  if (after <= cap.cap) return "espacio";
  if (firstYear <= minSalaryFor(cap, p.exp) && years <= 2) return "mínimo";
  if (game.mleUsed[teamId]) return null;
  if (pr.total <= cap.cap && firstYear <= cap.mleRoom) return "mid-level con espacio";
  if (firstYear <= cap.mleNonTax && after <= cap.apron1) return "mid-level";
  if (firstYear <= cap.mleTax && pr.total <= cap.apron2 && years <= 2) return "mid-level contribuyente";
  return null;
}

export function sign(game: GameState, p: Player, teamId: number, salaries: number[], method: SigningMethod): void {
  p.teamId = teamId;
  p.contract = { salaries, startSeason: contractStartSeason(game) };
  p.lastTeamId = teamId;
  if (method === "mid-level") {
    game.mleUsed[teamId] = "nonTax";
    game.hardCapped[teamId] = true;
  } else if (method === "mid-level contribuyente") game.mleUsed[teamId] = "tax";
  else if (method === "mid-level con espacio") game.mleUsed[teamId] = "room";
  delete game.asks[p.id];
  game.faOffers = game.faOffers.filter((o) => o.playerId !== p.id);
  if (playerOvr(p) >= 55) {
    const total = salaries.reduce((x, y) => x + y, 0);
    addNews(game, "signing", `${p.name} firma con ${teamName(game, teamId)}: ${millions(total)} por ${salaries.length} año(s).`, [teamId]);
  }
}

/** Entre el 1 de julio y el inicio de temporada, los contratos parten la temporada siguiente. */
export function contractStartSeason(game: GameState): number {
  return game.league.season;
}

/** El usuario (o la IA) hace una oferta. Devuelve un error si no es posible. */
export function makeOffer(game: GameState, teamId: number, playerId: number, firstYear: number, years: number): string | null {
  const p = game.league.players.find((x) => x.id === playerId);
  if (!p || p.teamId !== null || p.retired || p.prospect !== undefined) return "Ese jugador no es agente libre.";
  if (game.phase === "draft" || game.phase === "resign" || game.phase === "offseason") return "El mercado de agentes libres abre el 1 de julio.";
  const cap = capFor(game);
  if (firstYear < minSalaryFor(cap, p.exp)) return `El mínimo para ${p.name} es ${millions(minSalaryFor(cap, p.exp))}.`;
  years = clamp(Math.round(years), 1, 5);
  const method = signingMethod(game, teamId, p, firstYear, years);
  if (!method) return "No tienes espacio salarial, excepción disponible o lugar en la plantilla para esa oferta.";
  const salaries = buildSalaries(firstYear, years, method === "bird");
  game.faOffers = game.faOffers.filter((o) => !(o.playerId === playerId && o.teamId === teamId));
  game.faOffers.push({ playerId, teamId, salaries, date: game.date, fromUser: teamId === game.userTeamId });
  return null;
}

/** Puntaje de una oferta para el jugador: dinero respecto a lo que pide, equipo ganador y años. */
function offerScore(game: GameState, p: Player, o: ContractOffer): number {
  const ask = askFor(game, p);
  const money = o.salaries[0]! / ask.salary;
  const winning = (teamStrength(game.league, o.teamId) - 52) / 130;
  const yearsFit = 1 - Math.abs(o.salaries.length - ask.years) * 0.03;
  return money * yearsFit + winning;
}

/** Exigencia del jugador: al principio del mercado quiere lo que pide; con los días baja. */
function threshold(game: GameState): number {
  if (game.phase === "regular" || game.phase === "playin" || game.phase === "playoffs") return 0.55;
  const days = Math.max(0, daysBetween(keyDates(game.league.season - 1).freeAgency, game.date));
  return clamp(1 - days * 0.012, 0.55, 1);
}

/** Un día de agencia libre: la IA ofrece y los jugadores deciden. */
export function freeAgencyDay(game: GameState, rng: Rng): void {
  aiOffers(game, rng);
  const cap = capFor(game);
  const byPlayer = new Map<number, ContractOffer[]>();
  for (const o of game.faOffers) {
    if (!byPlayer.has(o.playerId)) byPlayer.set(o.playerId, []);
    byPlayer.get(o.playerId)!.push(o);
  }
  const limit = threshold(game);
  for (const [pid, offers] of byPlayer) {
    const p = game.league.players.find((x) => x.id === pid)!;
    // Espera al menos un día para juntar ofertas.
    const ready = offers.filter((o) => o.date < game.date);
    if (!ready.length) continue;
    ready.sort((a, b) => offerScore(game, p, b) - offerScore(game, p, a));
    const best = ready[0]!;
    if (offerScore(game, p, best) < limit) continue;
    const method = signingMethod(game, best.teamId, p, best.salaries[0]!, best.salaries.length);
    if (!method) {
      game.faOffers = game.faOffers.filter((o) => o !== best);
      continue;
    }
    sign(game, p, best.teamId, best.salaries, method);
    const deal = `${best.salaries.length} año(s) por ${millions(best.salaries.reduce((a, b) => a + b, 0))}`;
    if (best.teamId === game.userTeamId) {
      sendMessage(game, "signing", `${p.name} acepta tu oferta`, `${p.name} firma con tu equipo: ${deal} (${method}).`);
    } else {
      const lost = offers.some((o) => o.fromUser);
      if (lost) sendMessage(game, "signing", `${p.name} eligió otro equipo`, `${p.name} firmó con ${teamName(game, best.teamId)}: ${deal}.`);
      else if (playerOvr(p) >= 60) sendMessage(game, "signing", `Fichaje: ${p.name}`, `${p.name} firmó con ${teamName(game, best.teamId)}: ${deal}.`);
    }
  }
  // Las ofertas que llevan más de 10 días sin respuesta se retiran.
  game.faOffers = game.faOffers.filter((o) => daysBetween(o.date, game.date) <= 10);
  void cap;
}

/** Cada equipo de la IA hace como mucho una oferta por día. */
function aiOffers(game: GameState, rng: Rng): void {
  const pool = freeAgents(game).sort((a, b) => playerOvr(b) - playerOvr(a)).slice(0, 80);
  if (!pool.length) return;
  for (const t of game.league.teams) {
    if (t.id === game.userTeamId) continue;
    const pr = teamPayroll(game, t.id);
    if (pr.standardCount >= ROSTER_MAX) continue;
    const pending = game.faOffers.filter((o) => o.teamId === t.id).length;
    if (pending >= 2) continue;
    const needs = pr.standardCount < ROSTER_MIN;
    // Bajo la nómina mínima hay que gastar: ofrece todos los días y paga de más.
    const cap = capFor(game);
    const short = Math.max(0, cap.minPayroll - pr.total);
    if (!needs && !short && !rng.chance(0.35)) continue;
    const strategy = teamStrategy(game.league, t.id);
    const roster = game.league.players.filter((p) => p.teamId === t.id && !p.retired);
    const ninth = roster.map(playerOvr).sort((a, b) => b - a)[8] ?? 40;
    for (const p of pool) {
      if (game.faOffers.some((o) => o.playerId === p.id && o.teamId === t.id)) continue;
      // Solo interesa si mejora la rotación (o si falta gente).
      if (!needs && playerOvr(p) < ninth) continue;
      const ask = askFor(game, p, rng);
      const years = strategy === "rebuilding" && game.league.season - p.born > 29 ? 1 : ask.years;
      const premium = short > 0 ? 1.1 + 0.25 * Math.min(1, short / (cap.cap * 0.3)) : 1;
      const offerSalary = Math.min(maxSalaryFor(cap, p.exp), Math.round((ask.salary * premium * rng.uniform(0.85, 1.05)) / 10_000) * 10_000);
      const method = signingMethod(game, t.id, p, offerSalary, years);
      let salary = offerSalary;
      if (!method) {
        // Probar con la excepción o el mínimo.
        const fallback = [cap.mleNonTax, cap.mleTax, minSalaryFor(cap, p.exp)].find((s) => s <= offerSalary && signingMethod(game, t.id, p, s, Math.min(years, 2)));
        if (!fallback) continue;
        salary = fallback;
      }
      if (playerValue(p, game.league.season, strategy) < 1.2 && !needs) continue;
      makeOffer(game, t.id, p.id, salary, method ? years : Math.min(years, 2));
      break;
    }
  }
}

/** Antes de empezar la temporada: completar plantillas de la IA a 13 y recortar a 15. */
export function fixAiRosters(game: GameState, rng: Rng): void {
  const cap = capFor(game);
  for (const t of game.league.teams) {
    if (t.id === game.userTeamId) continue;
    let pr = teamPayroll(game, t.id);
    // Recortar sobrantes: el de menor valor.
    while (pr.standardCount > ROSTER_MAX) {
      const worst = game.league.players
        .filter((p) => p.teamId === t.id && !p.retired && !p.contract?.twoWay)
        .sort((a, b) => playerValue(a, game.league.season) - playerValue(b, game.league.season))[0]!;
      releasePlayer(game, worst.id);
      pr = teamPayroll(game, t.id);
    }
    // Completar con mínimos.
    while (pr.standardCount < ROSTER_MIN) {
      const best = freeAgents(game).sort((a, b) => playerOvr(b) - playerOvr(a))[0];
      if (!best) break;
      const min = minSalaryFor(cap, best.exp);
      sign(game, best, t.id, [min], "mínimo");
      pr = teamPayroll(game, t.id);
    }
  }
  reachMinimumPayroll(game);
  void rng;
}

/**
 * Regla del 90% del tope: el equipo que no llega a la nómina mínima paga la diferencia a sus jugadores.
 * Se suma al salario de esta temporada, repartida en proporción.
 */
function reachMinimumPayroll(game: GameState): void {
  if (game.phase !== "preseason") return;
  const cap = capFor(game);
  const season = game.league.season;
  for (const t of game.league.teams) {
    if (t.id === game.userTeamId) continue;
    const total = teamPayroll(game, t.id).total;
    const short = cap.minPayroll - total;
    if (short <= 0) continue;
    const roster = game.league.players.filter((p) => p.teamId === t.id && !p.retired && p.contract && !p.contract.twoWay);
    const base = roster.reduce((a, p) => a + salaryIn(p, season), 0);
    if (base <= 0) continue;
    for (const p of roster) {
      const i = season - p.contract!.startSeason;
      p.contract!.salaries[i] = Math.ceil(p.contract!.salaries[i]! + (short * salaryIn(p, season)) / base);
    }
  }
}

/** Cortar a un jugador: lo que le queda de contrato pasa a dinero muerto. */
export function releasePlayer(game: GameState, playerId: number): void {
  const p = game.league.players.find((x) => x.id === playerId);
  if (!p || p.teamId === null) return;
  const teamId = p.teamId;
  if (p.contract && !p.contract.twoWay) {
    for (let s = game.league.season; s <= contractEnd(p); s++) {
      const amount = salaryIn(p, s);
      if (amount > 0) game.dead.push({ teamId, season: s, amount, playerName: p.name });
    }
  }
  p.teamId = null;
  p.contract = null;
  p.lastTeamId = undefined;
  if (game.league.teams.find((t) => t.id === teamId)?.rotation) {
    const team = game.league.teams.find((t) => t.id === teamId)!;
    team.rotation = team.rotation!.filter((id) => id !== playerId);
  }
}

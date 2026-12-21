import { addDays, addMonth, daysBetween, keyDates } from "./calendar.js";
import { CAP_2027, contractEnd, growCap, minSalaryFor, ROSTER_MAX, ROSTER_MIN, salaryIn } from "./cap.js";
import { bestAvailable, buildDraftOrder, generateDraftClass, initialPicks, prospects, signDraftee } from "./draft.js";
import { askFor, fixAiRosters, freeAgencyDay, freeAgents, releasePlayer, sign } from "./freeAgency.js";
import { addNews, evaluateOwner, finalsAwards, inductHallOfFame, newOwner, ownerGoalFor, regularSeasonAwards, trackStreaks, updatePeaks } from "./legacy.js";
import { balanceTalent, endOfSeason, talentCurve } from "./progression.js";
import { clamp } from "./random.js";
import { playerOvr } from "./ratings.js";
import { newSeason, simDay, standings } from "./season.js";
import { capFor, millions, rngFor, sendMessage, teamName, teamPayroll, type GameState } from "./state.js";
import { maybeAiAiTrade, maybeAiOfferToUser, tradesOpen } from "./trade.js";
import type { League, Player } from "./types.js";
import { buildSalaries, marketSalary, playerValue, teamStrategy } from "./value.js";

export type StopReason =
  | "draft-pick" // te toca elegir en el draft
  | "resign-window" // tienes contratos por renovar
  | "trade-offer" // llegó una oferta de intercambio
  | "season-end" // terminó la temporada regular
  | "champion" // terminaron los playoffs
  | "free-agency" // abrió el mercado
  | "season-start" // empezó una nueva temporada
  | "fired"; // el dueño te despidió

export function newGame(league: League, userTeamId: number, seed: number): GameState {
  const game: GameState = {
    version: 1,
    seed,
    tick: 0,
    userTeamId,
    date: keyDates(league.season).seasonStart,
    phase: "regular",
    league,
    season: newSeason(league, seed),
    caps: { [CAP_2027.season]: CAP_2027 },
    dead: [],
    picks: initialPicks(league, league.season),
    faOffers: [],
    asks: {},
    tradeOffers: [],
    inbox: [],
    nextId: 1,
    mleUsed: {},
    hardCapped: {},
    declinedTeamOptions: [],
    history: [],
    settings: { autoDraft: false },
    news: [],
    streaks: {},
    awards: [],
    talent: talentCurve(league),
  };
  if (!game.caps[league.season]) game.caps[league.season] = capFor(game, league.season);
  generateDraftClass(league, league.season, rngFor(game));
  // Las plantillas reales pueden traer más de 15 contratos: la IA ajusta las suyas; la tuya la decides tú.
  fixAiRosters(game, rngFor(game));
  game.owner = newOwner(game);
  sendMessage(game, "info", "¡Bienvenido!", `Eres el nuevo gerente general de ${teamName(game, userTeamId)}. La temporada empieza hoy. Objetivo del dueño: ${game.owner.goal.text}.`);
  const count = teamPayroll(game, userTeamId).standardCount;
  if (count > ROSTER_MAX) sendMessage(game, "contract", "Plantilla sobre el máximo", `Tienes ${count} contratos estándar y el máximo es ${ROSTER_MAX}. Corta o intercambia jugadores: si no, antes de la próxima temporada se cortará automáticamente al de menor valor.`);
  return game;
}

/** Avanza un día. Devuelve un motivo si hay que detenerse para que decidas algo. */
export function advanceDay(game: GameState): StopReason | null {
  switch (game.phase) {
    case "regular":
    case "playin":
    case "playoffs":
      return seasonDay(game);
    case "offseason":
      game.date = addDays(game.date, 1);
      if (game.date >= keyDates(game.league.season).draft) return startDraft(game);
      return null;
    case "draft":
      return draftStep(game);
    case "resign":
      game.date = addDays(game.date, 1);
      if (game.date >= keyDates(game.league.season).freeAgency) return startLeagueYear(game);
      return null;
    case "freeAgency":
    case "preseason":
      return offseasonMarketDay(game);
  }
}

function seasonDay(game: GameState): StopReason | null {
  const rng = rngFor(game);
  const before = game.phase;
  const injuredBefore = new Set(game.league.players.filter((p) => p.injuryGames > 0).map((p) => p.id));
  const gamesBefore = game.season.games.length;
  simDay(game.league, game.season, rng);
  trackStreaks(game, gamesBefore);
  for (const p of game.league.players) {
    if (p.teamId === null || p.injuryGames < 8 || injuredBefore.has(p.id) || playerOvr(p) < 57) continue;
    addNews(game, "injury", `${p.name} (${teamName(game, p.teamId)}) se lesiona: fuera unos ${p.injuryGames} partidos.`, [p.teamId]);
  }
  game.date = addDays(keyDates(game.league.season).seasonStart, game.season.day);

  for (const p of userRoster(game)) {
    if (p.injuryGames > 0 && !injuredBefore.has(p.id)) {
      sendMessage(game, "injury", `Lesión: ${p.name}`, `${p.name} estará fuera unos ${p.injuryGames} partidos.`);
    }
  }

  let stop: StopReason | null = null;
  if (game.season.phase === "regular" || before === "regular") {
    if (teamsBelowMinimum(game)) fixAiRosters(game, rng);
    freeAgencyDay(game, rng);
    // La actividad sube en las últimas dos semanas antes de la fecha límite.
    const rush = daysBetween(game.date, keyDates(game.league.season).tradeDeadline) <= 14;
    stop = marketActivity(game, rng, 0.035, rush ? 0.9 : 0.12);
  }
  expireOffers(game);

  if (game.season.phase === "playin" && before === "regular") {
    game.phase = "playin";
    const rec = game.season.records[game.userTeamId]!;
    const awards = regularSeasonAwards(game);
    const name = (id?: number) => game.league.players.find((p) => p.id === id)?.name ?? "desierto";
    sendMessage(game, "result", "Fin de la temporada regular", `Tu equipo terminó ${rec.w}-${rec.l}. MVP: ${name(awards.mvp)}. Defensor del Año: ${name(awards.dpoy)}. Novato del Año: ${name(awards.roy)}.`);
    return "season-end";
  }
  if (game.season.phase === "playoffs") game.phase = "playoffs";
  if (game.season.phase === "done") return finishSeason(game);
  return stop;
}

function marketActivity(game: GameState, rng: ReturnType<typeof rngFor>, userOfferChance: number, aiAiChance: number): StopReason | null {
  if (!tradesOpen(game)) return null;
  if (rng.chance(aiAiChance)) maybeAiAiTrade(game, rng);
  if (rng.chance(userOfferChance) && maybeAiOfferToUser(game, rng)) return "trade-offer";
  return null;
}

function expireOffers(game: GameState): void {
  for (const o of game.tradeOffers) {
    if (o.status === "pending" && (o.expires < game.date || !tradesOpen(game))) o.status = "expired";
  }
}

function teamsBelowMinimum(game: GameState): boolean {
  return game.league.teams.some((t) => t.id !== game.userTeamId && teamPayroll(game, t.id).standardCount < ROSTER_MIN);
}

const userRoster = (game: GameState) => game.league.players.filter((p) => p.teamId === game.userTeamId && !p.retired);

function roundReached(game: GameState, teamId: number): string {
  const s = game.season;
  if (s.champion === teamId) return "Campeón";
  const rounds = s.series.filter((x) => x.high === teamId || x.low === teamId).map((x) => x.round);
  if (!rounds.length) {
    const inPlayIn = s.playIn?.some((g) => g.home === teamId || g.away === teamId);
    return inPlayIn ? "Eliminado en el play-in" : "No clasificó";
  }
  const best = Math.max(...rounds);
  return ["Primera ronda", "Semifinal de conferencia", "Final de conferencia", "Subcampeón"][best]!;
}

function finishSeason(game: GameState): StopReason {
  const s = game.season;
  const champion = s.champion!;
  const finals = s.series.find((x) => x.round === 3)!;
  const runnerUp = finals.high === champion ? finals.low : finals.high;
  const rec = s.records[game.userTeamId]!;
  const userResult = roundReached(game, game.userTeamId);
  game.history.push({ season: game.league.season, champion, runnerUp, userWins: rec.w, userLosses: rec.l, userResult });
  sendMessage(game, "result", `${teamName(game, champion)}, campeón`, `${teamName(game, champion)} gana las finales a ${teamName(game, runnerUp)}. Tu equipo: ${userResult}.`);
  finalsAwards(game, champion);
  updatePeaks(game);
  const verdict = evaluateOwner(game, userResult);
  sendMessage(game, "info", verdict.fired ? "Estás despedido" : "Evaluación del dueño", verdict.message);

  // Orden del draft: del peor al mejor récord, lotería para los 14 sin playoffs.
  const rng = rngFor(game);
  const byRecord = game.league.teams
    .map((t) => ({ id: t.id, pct: s.records[t.id]!.w / 82, r: rng.next() }))
    .sort((a, b) => a.pct - b.pct || a.r - b.r)
    .map((x) => x.id);
  const playoffTeams = new Set(s.series.filter((x) => x.round === 0).flatMap((x) => [x.high, x.low]));
  const nonPlayoff = new Set(byRecord.filter((id) => !playoffTeams.has(id)));
  game.draft = buildDraftOrder(game.league.season, byRecord, nonPlayoff, game.picks, rng);
  const lottery = game.draft.lotteryWinners.map((w) => `${teamName(game, w.teamId)} sube del ${w.from} al ${w.to}`).join("; ");
  const userPicks = game.draft.slots.filter((x) => x.ownerId === game.userTeamId).map((x) => `n.º ${x.pick}`);
  sendMessage(game, "draft", "Lotería del draft", `${lottery || "Sin sorpresas en la lotería."} Tus selecciones: ${userPicks.join(", ") || "ninguna"}.`);

  game.phase = "offseason";
  return "champion";
}

function startDraft(game: GameState): StopReason | null {
  game.phase = "draft";
  return draftStep(game);
}

/** Elige por la IA hasta que le toque al usuario (o termine el draft). */
function draftStep(game: GameState): StopReason | null {
  const d = game.draft!;
  const cap = capFor(game, game.league.season + 1);
  for (const slot of d.slots) {
    if (slot.playerId !== undefined) continue;
    if (slot.ownerId === game.userTeamId && !game.settings.autoDraft) return "draft-pick";
    const p = bestAvailable(game.league, d.season);
    if (!p) break;
    slot.playerId = p.id;
    signDraftee(p, slot, cap, d.season, teamPayroll(game, slot.ownerId, d.season + 1).standardCount);
    if (slot.ownerId === game.userTeamId) sendMessage(game, "draft", `Elegiste a ${p.name}`, `Selección n.º ${slot.pick} (elegida automáticamente).`);
  }
  return finishDraft(game);
}

/** El usuario elige a un prospecto cuando le toca. */
export function userDraftPick(game: GameState, playerId: number): string | null {
  if (game.phase !== "draft" || !game.draft) return "No es momento del draft.";
  const slot = game.draft.slots.find((s) => s.playerId === undefined);
  if (!slot || slot.ownerId !== game.userTeamId) return "No es tu turno.";
  const p = prospects(game.league, game.draft.season).find((x) => x.id === playerId);
  if (!p) return "Ese jugador ya no está disponible.";
  slot.playerId = p.id;
  signDraftee(p, slot, capFor(game, game.league.season + 1), game.draft.season, teamPayroll(game, game.userTeamId, game.draft.season + 1).standardCount);
  sendMessage(game, "draft", `Elegiste a ${p.name}`, `Selección n.º ${slot.pick}.`);
  return null;
}

function finishDraft(game: GameState): StopReason | null {
  const season = game.draft!.season;
  const first = game.draft!.slots[0];
  const firstPlayer = game.league.players.find((p) => p.id === first?.playerId);
  if (first && firstPlayer) addNews(game, "draft", `${teamName(game, first.ownerId)} elige a ${firstPlayer.name} con la primera selección del draft ${season}.`, [first.ownerId]);
  for (const p of prospects(game.league, season)) {
    p.prospect = undefined; // los no elegidos quedan como agentes libres
    p.exp = 0;
  }
  game.phase = "resign";
  game.date = addDays(keyDates(season).draft, 1);
  aiResign(game);
  return expiring(game, game.userTeamId).length > 0 ? "resign-window" : null;
}

/** Jugadores cuyo contrato termina esta temporada. */
export function expiring(game: GameState, teamId: number): Player[] {
  return game.league.players.filter((p) => p.teamId === teamId && !p.retired && p.contract && contractEnd(p) <= game.league.season);
}

/** Lo que pide un jugador propio para renovar (con derechos Bird, algo de cariño por el club). */
export function resignAsk(game: GameState, p: Player): { salary: number; years: number } {
  const cap = capFor(game, game.league.season + 1);
  const salary = Math.round((marketSalary(p, cap, game.league.season + 1) * 0.97) / 10_000) * 10_000;
  const years = clamp(game.league.season + 1 - p.born <= 29 ? 4 : game.league.season + 1 - p.born <= 32 ? 2 : 1, 1, 5);
  return { salary: Math.max(salary, minSalaryFor(cap, p.exp + 1)), years };
}

/** Oferta de renovación del usuario: respuesta inmediata. */
export function offerResign(game: GameState, playerId: number, firstYear: number, years: number): { ok: boolean; message: string } {
  if (game.phase !== "resign" && game.phase !== "regular" && game.phase !== "offseason") {
    return { ok: false, message: "Solo puedes renovar antes del 1 de julio." };
  }
  const p = game.league.players.find((x) => x.id === playerId && x.teamId === game.userTeamId);
  if (!p || !p.contract || contractEnd(p) > game.league.season) return { ok: false, message: "Ese jugador no termina contrato esta temporada." };
  const ask = resignAsk(game, p);
  years = clamp(Math.round(years), 1, 5);
  const yearsPenalty = Math.abs(years - ask.years) * 0.03;
  if (firstYear < ask.salary * (0.92 + yearsPenalty)) {
    return { ok: false, message: `${p.name} rechaza. Pide unos ${millions(ask.salary)} por ${ask.years} año(s).` };
  }
  p.contract = { salaries: [...p.contract.salaries, ...buildSalaries(firstYear, years, true)], startSeason: p.contract.startSeason };
  sendMessage(game, "contract", `${p.name} renueva`, `${p.name} firma ${years} año(s) más por ${millions(firstYear)} el primer año.`);
  return { ok: true, message: `¡${p.name} acepta!` };
}

/** Marca una opción de equipo para no ejercerla (el jugador quedará libre el 1 de julio). */
export function declineTeamOption(game: GameState, playerId: number, decline = true): void {
  game.declinedTeamOptions = game.declinedTeamOptions.filter((id) => id !== playerId);
  if (decline) game.declinedTeamOptions.push(playerId);
}

function aiResign(game: GameState): void {
  const rng = rngFor(game);
  const next = game.league.season + 1;
  const cap = capFor(game, next);
  for (const t of game.league.teams) {
    if (t.id === game.userTeamId) continue;
    const strategy = teamStrategy(game.league, t.id);
    const roster = game.league.players.filter((p) => p.teamId === t.id && !p.retired);
    const tenth = roster.map(playerOvr).sort((a, b) => b - a)[9] ?? 40;
    for (const p of expiring(game, t.id)) {
      if (p.contract?.twoWay) continue;
      const ask = resignAsk(game, p);
      const payrollNext = teamPayroll(game, t.id, next).total;
      const limit = strategy === "contender" ? cap.apron1 : cap.tax;
      const wanted = playerOvr(p) >= tenth || playerValue(p, game.league.season, strategy) > 4;
      if (wanted && payrollNext + ask.salary <= limit && rng.chance(0.8)) {
        p.contract = { salaries: [...p.contract!.salaries, ...buildSalaries(ask.salary, ask.years, true)], startSeason: p.contract!.startSeason };
      }
    }
  }
}

/** 1 de julio: opciones, contratos vencidos, progresión, nuevo tope y apertura del mercado. */
function startLeagueYear(game: GameState): StopReason {
  const rng = rngFor(game);
  const next = game.league.season + 1;
  const nextCap = capFor(game, next);

  // Opciones de jugador y de equipo sobre el último año del contrato.
  for (const p of game.league.players) {
    if (p.retired || p.teamId === null || !p.contract?.option) continue;
    if (contractEnd(p) !== next) continue;
    const last = salaryIn(p, next);
    const market = marketSalary(p, nextCap, next);
    let drop = false;
    if (p.contract.option === "player") drop = market > last * 1.1;
    else if (p.teamId === game.userTeamId) drop = game.declinedTeamOptions.includes(p.id);
    else drop = !p.contract.rookie && last > market * 1.25;
    if (drop) {
      p.contract.salaries = p.contract.salaries.slice(0, -1);
      if (p.teamId === game.userTeamId) {
        const who = p.contract.option === "player" ? `${p.name} no ejerce su opción y` : `No ejerciste la opción de ${p.name}:`;
        sendMessage(game, "contract", `Opción de ${p.name}`, `${who} queda libre.`);
      }
    }
    delete p.contract.option;
  }

  // Contratos vencidos: agentes libres (con derechos Bird para su último equipo).
  const leaving: string[] = [];
  for (const p of game.league.players) {
    if (p.retired || p.teamId === null || !p.contract) continue;
    if (contractEnd(p) <= game.league.season) {
      if (p.teamId === game.userTeamId) leaving.push(p.name);
      p.lastTeamId = p.teamId;
      p.teamId = null;
      p.contract = null;
    }
  }
  if (leaving.length) sendMessage(game, "contract", "Contratos vencidos", `Quedan libres: ${leaving.join(", ")}. Aún puedes ofrecerles contrato con derechos Bird.`);

  // Progresión, retiros y nuevo año.
  game.talent ??= talentCurve(game.league);
  const notable = game.league.players.filter((p) => !p.retired && playerOvr(p) >= 60).map((p) => p.id);
  const { retired } = endOfSeason(game.league, rng);
  if (game.talent) balanceTalent(game.league, game.talent);
  const famous = retired.filter((p) => notable.includes(p.id)).map((p) => p.name);
  if (famous.length) {
    sendMessage(game, "info", "Retiros", `Se retiran: ${famous.join(", ")}.`);
    addNews(game, "retire", `Se retiran: ${famous.join(", ")}.`);
  }
  const hof = inductHallOfFame(game, retired);
  if (hof.length) sendMessage(game, "info", "Salón de la fama", `Nuevos miembros: ${hof.map((p) => p.name).join(", ")}.`);
  for (const p of game.league.players) if (p.teamId !== null && !p.retired) p.exp++;

  const prev = capFor(game, game.league.season - 1);
  game.caps[game.league.season] = growCap(prev, rng.uniform(0.05, 0.1));
  game.mleUsed = {};
  game.hardCapped = {};
  game.asks = {};
  game.faOffers = [];
  game.declinedTeamOptions = [];
  game.dead = game.dead.filter((d) => d.season >= game.league.season);
  for (const p of freeAgents(game)) askFor(game, p, rng);

  generateDraftClass(game.league, game.league.season, rng);
  const lastPickSeason = Math.max(...game.picks.map((p) => p.season));
  for (const t of game.league.teams) {
    game.picks.push({ season: lastPickSeason + 1, round: 1, originalTeamId: t.id, ownerId: t.id });
    game.picks.push({ season: lastPickSeason + 1, round: 2, originalTeamId: t.id, ownerId: t.id });
  }
  game.picks = game.picks.filter((p) => p.season >= game.league.season);
  game.draft = undefined;

  const cap = capFor(game);
  const pr = teamPayroll(game, game.userTeamId);
  sendMessage(game, "info", "Abre la agencia libre", `El tope salarial ${game.league.season - 1}-${String(game.league.season).slice(2)} es ${millions(cap.cap)}. Tu nómina: ${millions(pr.total)} con ${pr.standardCount} jugadores.`);
  game.phase = "freeAgency";
  game.date = keyDates(game.league.season - 1).freeAgency;
  return "free-agency";
}

function offseasonMarketDay(game: GameState): StopReason | null {
  const rng = rngFor(game);
  game.date = addDays(game.date, 1);
  freeAgencyDay(game, rng);
  const stop = marketActivity(game, rng, 0.02, 0.2);
  expireOffers(game);
  const dates = keyDates(game.league.season);
  if (game.phase === "freeAgency" && game.date >= dates.trainingCamp) {
    game.phase = "preseason";
    fixAiRosters(game, rng);
  }
  if (game.phase === "preseason" && game.date >= dates.seasonStart) return startSeason(game);
  return stop;
}

function startSeason(game: GameState): StopReason {
  const rng = rngFor(game);
  fixAiRosters(game, rng);
  fixUserRoster(game);
  game.season = newSeason(game.league, game.seed + game.league.season);
  game.phase = "regular";
  game.date = keyDates(game.league.season).seasonStart;
  game.streaks = {};
  game.owner ??= newOwner(game);
  game.owner.goal = ownerGoalFor(game);
  sendMessage(game, "info", `Empieza la temporada ${game.league.season - 1}-${String(game.league.season).slice(2)}`, `¡A jugar! Objetivo del dueño: ${game.owner.goal.text}.`);
  return "season-start";
}

/** La NBA exige entre 13 y 15 jugadores: se completa con mínimos o se corta al de menor valor. */
function fixUserRoster(game: GameState): void {
  const cap = capFor(game);
  let pr = teamPayroll(game, game.userTeamId);
  while (pr.standardCount < ROSTER_MIN) {
    const best = freeAgents(game).sort((a, b) => playerOvr(b) - playerOvr(a))[0];
    if (!best) break;
    sign(game, best, game.userTeamId, [minSalaryFor(cap, best.exp)], "mínimo");
    sendMessage(game, "signing", `Firmaste a ${best.name}`, "La plantilla necesitaba 13 jugadores: se le ofreció el mínimo.");
    pr = teamPayroll(game, game.userTeamId);
  }
  while (pr.standardCount > ROSTER_MAX) {
    const worst = userRoster(game)
      .filter((p) => !p.contract?.twoWay)
      .sort((a, b) => playerValue(a, game.league.season) - playerValue(b, game.league.season))[0]!;
    releasePlayer(game, worst.id);
    sendMessage(game, "contract", `Cortaste a ${worst.name}`, "La plantilla tenía más de 15 jugadores.");
    pr = teamPayroll(game, game.userTeamId);
  }
}

// --- Controles de simulación ---

export type SimTarget = "day" | "week" | "month" | "tradeDeadline" | "regularEnd" | "playoffsEnd" | "draft" | "freeAgency" | "nextSeason";

export interface SimResult {
  days: number;
  stop: StopReason | null;
}

/**
 * Simula hasta el objetivo o hasta que haya algo que decidir.
 * `stopOn` dice qué motivos interrumpen (por defecto: tu turno en el draft y las renovaciones).
 */
export function simulate(game: GameState, target: SimTarget, stopOn: StopReason[] = DEFAULT_STOPS): SimResult {
  const steps = simulateSteps(game, target, stopOn);
  let r = steps.next();
  while (!r.done) r = steps.next();
  return r.value;
}

export const DEFAULT_STOPS: StopReason[] = ["draft-pick", "resign-window", "trade-offer"];

/** Igual que simulate, pero entrega el control después de cada día (para no congelar la pantalla). */
export function* simulateSteps(game: GameState, target: SimTarget, stopOn: StopReason[] = DEFAULT_STOPS): Generator<number, SimResult> {
  const start = game.date;
  const startSeasonState = game.season;
  const monthEnd = addMonth(start);
  const done = (): boolean => {
    switch (target) {
      case "day":
        return game.date > start;
      case "week":
        return game.date >= addDays(start, 7);
      case "month":
        return game.date >= monthEnd;
      case "tradeDeadline":
        return game.phase !== "regular" || game.date >= keyDates(game.league.season).tradeDeadline;
      case "regularEnd":
        return game.phase !== "regular";
      case "playoffsEnd":
        return game.phase !== "regular" && game.phase !== "playin" && game.phase !== "playoffs";
      case "draft":
        // Hasta terminar el draft (se detiene antes si te toca elegir).
        return game.phase === "resign" || game.phase === "freeAgency";
      case "freeAgency":
        return game.phase === "freeAgency";
      case "nextSeason":
        return game.phase === "regular" && game.season !== startSeasonState;
    }
  };
  let days = 0;
  for (let guard = 0; guard < 800 && !done(); guard++) {
    if (game.owner?.fired) return { days, stop: "fired" };
    const before = game.date;
    const stop = advanceDay(game);
    if (game.owner?.fired) return { days, stop: "fired" };
    if (game.date !== before) days++;
    if (stop === "draft-pick") return { days, stop };
    if (stop && stopOn.includes(stop)) return { days, stop };
    yield days;
  }
  return { days, stop: null };
}

/** Resumen rápido de la tabla para la interfaz. */
export const conferenceTable = (game: GameState, conf: "East" | "West") => standings(game.league, game.season, conf);

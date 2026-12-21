import { addDays, keyDates } from "./calendar.js";
import { salaryIn } from "./cap.js";
import { pickId, pickValue, type DraftPick } from "./draft.js";
import { addNews } from "./legacy.js";
import { Rng } from "./random.js";
import { show } from "./display.js";
import { playerOvr } from "./ratings.js";
import { capFor, millions, sendMessage, teamName, teamPayroll, type GameState, type Trade, type TradeOffer, type TradeSide } from "./state.js";
import type { Player } from "./types.js";
import { contractSurplus, playerValue, strengthRanks, teamStrategy, type Strategy } from "./value.js";

/** ¿Se puede hacer intercambios en esta fecha? */
export function tradesOpen(game: GameState): boolean {
  if (game.phase === "regular") return game.date <= keyDates(game.league.season).tradeDeadline;
  return game.phase === "offseason" || game.phase === "resign" || game.phase === "freeAgency" || game.phase === "preseason";
}

const playerById = (game: GameState, id: number) => game.league.players.find((p) => p.id === id);
const pickById = (game: GameState, id: string) => game.picks.find((p) => pickId(p) === id);

/** Salario de esta temporada que cuenta para el tope (los two-way no cuentan). */
const capHit = (game: GameState, p: Player) => (p.contract?.twoWay ? 0 : salaryIn(p, game.league.season));

/** Revisa las reglas del intercambio. Devuelve la lista de problemas (vacía = válido). */
export function validateTrade(game: GameState, trade: Trade): string[] {
  const errors: string[] = [];
  if (!tradesOpen(game)) errors.push("Los intercambios están cerrados en esta fecha.");
  const cap = capFor(game);
  const [a, b] = trade.sides;
  if (a.teamId === b.teamId) errors.push("Un intercambio necesita dos equipos distintos.");
  if (a.playerIds.length + a.pickIds.length + b.playerIds.length + b.pickIds.length === 0) errors.push("El intercambio está vacío.");

  for (const side of trade.sides) {
    for (const pid of side.playerIds) {
      const p = playerById(game, pid);
      if (!p || p.teamId !== side.teamId) errors.push(`Un jugador no pertenece a ${teamName(game, side.teamId)}.`);
    }
    for (const id of side.pickIds) {
      const pick = pickById(game, id);
      if (!pick || pick.ownerId !== side.teamId) errors.push(`Una selección no pertenece a ${teamName(game, side.teamId)}.`);
    }
  }
  if (errors.length) return errors;

  for (const [mine, other] of [[a, b], [b, a]] as const) {
    const outgoing = mine.playerIds.map((id) => playerById(game, id)!);
    const incoming = other.playerIds.map((id) => playerById(game, id)!);
    const outSal = outgoing.reduce((s, p) => s + capHit(game, p), 0);
    const inSal = incoming.reduce((s, p) => s + capHit(game, p), 0);
    const pr = teamPayroll(game, mine.teamId);
    const after = pr.total - outSal + inSal;
    const name = teamName(game, mine.teamId);

    const standardAfter = pr.standardCount - outgoing.filter((p) => !p.contract?.twoWay).length + incoming.filter((p) => !p.contract?.twoWay).length;
    const twoWayAfter = pr.twoWayCount - outgoing.filter((p) => p.contract?.twoWay).length + incoming.filter((p) => p.contract?.twoWay).length;
    if (standardAfter > Math.max(15, pr.standardCount)) errors.push(`${name} quedaría con ${standardAfter} jugadores (máximo 15).`);
    if (twoWayAfter > 3) errors.push(`${name} quedaría con más de 3 contratos two-way.`);

    if (after <= cap.cap || inSal <= 0) continue;
    if (game.hardCapped[mine.teamId] && after > cap.apron1) {
      errors.push(`${name} tiene tope duro y no puede pasar el primer apron (${millions(cap.apron1)}).`);
      continue;
    }
    if (after > cap.apron2 && outgoing.length > 1 && inSal > Math.max(...outgoing.map((p) => capHit(game, p)))) {
      errors.push(`${name} está sobre el segundo apron: no puede juntar salarios para recibir a un jugador más caro.`);
      continue;
    }
    if (after > cap.apron1) {
      if (inSal > outSal) errors.push(`${name} quedaría sobre el primer apron: no puede recibir más salario del que envía (${millions(inSal)} contra ${millions(outSal)}).`);
      continue;
    }
    const allowed = outSal * 1.25 + 250_000;
    if (inSal > allowed) errors.push(`${name} está sobre el tope: puede recibir como máximo ${millions(allowed)} por ${millions(outSal)} enviados.`);
  }
  return errors;
}

/** Valor de una selección para un equipo con ese plan, según dónde se espera que caiga. */
function pickWorth(game: GameState, pick: DraftPick, strategy: Strategy, ranks: Map<number, number>): number {
  const slot = game.league.teams.length - (ranks.get(pick.originalTeamId) ?? 0); // 1 = peor equipo
  const factor = strategy === "rebuilding" ? 1.4 : strategy === "contender" ? 0.7 : 1;
  return pickValue(pick, game.league.season, slot) * factor;
}

function assetValue(game: GameState, teamId: number, strategy: Strategy, side: TradeSide): number {
  const cap = capFor(game);
  const season = game.league.season;
  let v = 0;
  for (const id of side.playerIds) {
    const p = playerById(game, id)!;
    // Lo que aporta por sobre un jugador de reemplazo, más su contrato (barato = mejor).
    const moneyWeight = strategy === "contender" ? 0.6 : strategy === "rebuilding" ? 1.3 : 1;
    v += Math.max(0, playerValue(p, season, strategy) - 1.5) + (contractSurplus(p, cap, season) / (cap.cap * 0.06)) * moneyWeight;
  }
  if (side.pickIds.length) {
    const ranks = strengthRanks(game.league);
    for (const id of side.pickIds) v += pickWorth(game, pickById(game, id)!, strategy, ranks);
  }
  return v;
}

/** Ganancia neta del intercambio para un equipo (positiva = le conviene). */
export function tradeGain(game: GameState, teamId: number, trade: Trade): number {
  const mine = trade.sides.find((s) => s.teamId === teamId)!;
  const other = trade.sides.find((s) => s.teamId !== teamId)!;
  const strategy = teamStrategy(game.league, teamId);
  return assetValue(game, teamId, strategy, other) - assetValue(game, teamId, strategy, mine);
}

/** ¿La IA de `teamId` acepta? Pide ganar un poco para no regalar jugadores. */
export function aiAccepts(game: GameState, teamId: number, trade: Trade): boolean {
  return tradeGain(game, teamId, trade) > acceptThreshold(game, teamId, trade);
}

function acceptThreshold(game: GameState, teamId: number, trade: Trade): number {
  const mine = trade.sides.find((s) => s.teamId === teamId)!;
  return Math.max(0.5, assetValue(game, teamId, teamStrategy(game.league, teamId), mine) * 0.05);
}

export function executeTrade(game: GameState, trade: Trade): void {
  const [a, b] = trade.sides;
  for (const [from, to] of [[a, b], [b, a]] as const) {
    for (const id of from.playerIds) {
      const p = playerById(game, id)!;
      p.teamId = to.teamId;
    }
    for (const id of from.pickIds) pickById(game, id)!.ownerId = to.teamId;
  }
  for (const t of game.league.teams) if (t.rotation) t.rotation = t.rotation.filter((id) => playerById(game, id)?.teamId === t.id);
  const moved = [...a.playerIds, ...b.playerIds].map((id) => playerById(game, id)!);
  if (moved.some((p) => playerOvr(p) >= 44)) {
    addNews(game, "trade", `Cambio: ${teamName(game, a.teamId)} recibe ${describeSide(game, b) || "alivio salarial"}; ${teamName(game, b.teamId)} recibe ${describeSide(game, a) || "alivio salarial"}.`, [a.teamId, b.teamId]);
  }
}

export function describeSide(game: GameState, side: TradeSide): string {
  const parts = side.playerIds.map((id) => {
    const p = playerById(game, id)!;
    return `${p.name} (${show(playerOvr(p))}, ${millions(capHit(game, p))})`;
  });
  for (const id of side.pickIds) {
    const pick = pickById(game, id)!;
    const orig = game.league.teams.find((t) => t.id === pick.originalTeamId)!.abbrev;
    parts.push(`${pick.round === 1 ? "1.ª" : "2.ª"} ronda ${pick.season} (${orig})`);
  }
  return parts.length ? parts.join(", ") : "nada";
}

/** El usuario propone un intercambio: la IA responde al instante. */
export function proposeTrade(game: GameState, trade: Trade): { ok: boolean; message: string } {
  const errors = validateTrade(game, trade);
  if (errors.length) return { ok: false, message: errors.join(" ") };
  const other = trade.sides.find((s) => s.teamId !== game.userTeamId)!;
  if (!aiAccepts(game, other.teamId, trade)) {
    return { ok: false, message: `${teamName(game, other.teamId)} rechaza la oferta: no le conviene.` };
  }
  executeTrade(game, trade);
  const mine = trade.sides.find((s) => s.teamId === game.userTeamId)!;
  sendMessage(game, "trade", "Intercambio aceptado", `Recibes ${describeSide(game, other)} y envías ${describeSide(game, mine)} a ${teamName(game, other.teamId)}.`);
  return { ok: true, message: "¡Intercambio aceptado!" };
}

/** Activos de un equipo que se pueden ofrecer. */
function tradeableAssets(game: GameState, teamId: number) {
  const players = game.league.players.filter((p) => p.teamId === teamId && !p.retired && !p.contract?.twoWay);
  const picks = game.picks.filter((p) => p.ownerId === teamId && p.season > game.league.season - (game.phase === "regular" || game.phase === "playin" || game.phase === "playoffs" ? 1 : 0));
  return { players, picks };
}

/** Tope de selecciones que la IA pone en una oferta, y cuántas pueden ser de primera ronda. */
const MAX_PICKS_OFFERED = 3;
const MAX_FIRSTS_OFFERED = 2;

/** Agrega selecciones del lado 0 hasta que `receiver` acepte, gastando lo menos posible. */
function sweeten(game: GameState, trade: Trade, receiver: number, picks: DraftPick[], maxPicks: number): void {
  const strategy = teamStrategy(game.league, receiver);
  if (aiAccepts(game, receiver, trade)) return;
  const ranks = strengthRanks(game.league);
  const left = picks.map((pick) => ({ pick, v: pickWorth(game, pick, strategy, ranks) })).sort((x, y) => x.v - y.v);
  let firsts = 0;
  while (trade.sides[0].pickIds.length < maxPicks && !aiAccepts(game, receiver, trade)) {
    const missing = acceptThreshold(game, receiver, trade) - tradeGain(game, receiver, trade);
    const usable = left.filter((x) => x.pick.round === 2 || firsts < MAX_FIRSTS_OFFERED);
    const chosen = usable.find((x) => x.v > missing) ?? usable[usable.length - 1];
    if (!chosen) return;
    left.splice(left.indexOf(chosen), 1);
    if (chosen.pick.round === 1) firsts++;
    trade.sides[0].pickIds.push(pickId(chosen.pick));
  }
}

/**
 * Arma una oferta del equipo `buyer` por el jugador `target` del equipo `seller`:
 * agrega jugadores y selecciones hasta que al vendedor le convenga, sin que el comprador pierda.
 */
export function buildOffer(game: GameState, buyer: number, seller: number, target: Player, rng: Rng): Trade | null {
  const { players, picks } = tradeableAssets(game, buyer);
  const buyerStrategy = teamStrategy(game.league, buyer);
  const season = game.league.season;
  // Primero, jugadores que le sobran al comprador (no sus mejores), para cuadrar salarios.
  const candidates = players
    .filter((p) => playerOvr(p) < playerOvr(target) + 3)
    .sort((x, y) => playerValue(x, season, buyerStrategy) - playerValue(y, season, buyerStrategy));

  const trade: Trade = {
    sides: [
      { teamId: buyer, playerIds: [], pickIds: [] },
      { teamId: seller, playerIds: [target.id], pickIds: [] },
    ],
  };
  const targetSalary = capHit(game, target);
  // Cuadrar salarios con jugadores de sueldo parecido.
  let outSal = 0;
  const pool = [...candidates];
  while (outSal * 1.25 + 250_000 < targetSalary && pool.length > 0) {
    pool.sort((x, y) => Math.abs(capHit(game, x) - (targetSalary - outSal)) - Math.abs(capHit(game, y) - (targetSalary - outSal)));
    const p = pool.shift()!;
    trade.sides[0].playerIds.push(p.id);
    outSal += capHit(game, p);
    if (trade.sides[0].playerIds.length >= 4) break;
  }
  // Endulzar con lo justo: la selección más barata que cierre el trato, o la mejor si ninguna alcanza.
  sweeten(game, trade, seller, picks, MAX_PICKS_OFFERED);
  while (!aiAccepts(game, seller, trade) && pool.length > 0 && trade.sides[0].playerIds.length < 4) trade.sides[0].playerIds.push(pool.pop()!.id);
  if (!aiAccepts(game, seller, trade)) return null;
  if (tradeGain(game, buyer, trade) < -0.5) return null;
  if (validateTrade(game, trade).length > 0) return null;
  return trade;
}

/** Una oferta de la IA al usuario por uno de sus jugadores. */
export function maybeAiOfferToUser(game: GameState, rng: Rng): TradeOffer | null {
  if (!tradesOpen(game)) return null;
  if (game.tradeOffers.some((o) => o.status === "pending")) return null;
  const userPlayers = game.league.players.filter((p) => p.teamId === game.userTeamId && !p.retired && !p.contract?.twoWay);
  if (userPlayers.length === 0) return null;
  const others = game.league.teams.filter((t) => t.id !== game.userTeamId);
  for (let attempt = 0; attempt < 4; attempt++) {
    const buyer = rng.pick(others).id;
    const target = rng.pick(userPlayers);
    const trade = buildOffer(game, buyer, game.userTeamId, target, rng);
    if (!trade) continue;
    const offer: TradeOffer = {
      id: game.nextId++,
      trade,
      fromTeamId: buyer,
      date: game.date,
      expires: addDays(game.date, 5),
      status: "pending",
    };
    game.tradeOffers.push(offer);
    const theirs = trade.sides.find((s) => s.teamId === buyer)!;
    sendMessage(
      game,
      "trade",
      `Oferta de ${teamName(game, buyer)}`,
      `${teamName(game, buyer)} ofrece ${describeSide(game, theirs)} por ${target.name}. Vence el ${offer.expires}.`,
      { tradeOfferId: offer.id },
    );
    return offer;
  }
  return null;
}

export function respondToOffer(game: GameState, offerId: number, accept: boolean): { ok: boolean; message: string } {
  const offer = game.tradeOffers.find((o) => o.id === offerId);
  if (!offer || offer.status !== "pending") return { ok: false, message: "La oferta ya no está disponible." };
  if (!accept) {
    offer.status = "rejected";
    return { ok: true, message: "Oferta rechazada." };
  }
  const errors = validateTrade(game, offer.trade);
  if (errors.length) {
    offer.status = "expired";
    return { ok: false, message: `La oferta ya no es válida: ${errors.join(" ")}` };
  }
  executeTrade(game, offer.trade);
  offer.status = "accepted";
  return { ok: true, message: "¡Intercambio realizado!" };
}

/** Busca un intercambio entre equipos de la IA: refuerzos, cambios de rotación o alivio de nómina. */
export function maybeAiAiTrade(game: GameState, rng: Rng): boolean {
  if (!tradesOpen(game)) return false;
  for (let attempt = 0; attempt < 16; attempt++) {
    const done = rng.chance(0.3) ? salaryDump(game, rng) : reinforcement(game, rng);
    if (done) return true;
  }
  return false;
}

const aiTeams = (game: GameState) => game.league.teams.filter((t) => t.id !== game.userTeamId).map((t) => t.id);

/** Un equipo que no está en reconstrucción compra un jugador de rotación o una figura. */
function reinforcement(game: GameState, rng: Rng): boolean {
  const ai = aiTeams(game);
  const buyers = ai.filter((id) => teamStrategy(game.league, id) !== "rebuilding");
  const sellers = ai.filter((id) => teamStrategy(game.league, id) !== "contender");
  if (!buyers.length || !sellers.length) return false;
  // Compran sobre todo los del medio: si los mejores se reforzaran siempre, la liga se partiría en dos.
  const middle = buyers.filter((id) => teamStrategy(game.league, id) === "middle");
  const buyer = rng.pick(middle.length && rng.chance(0.7) ? middle : buyers);
  const seller = rng.pick(sellers);
  if (buyer === seller) return false;
  const season = game.league.season;
  const targets = game.league.players
    .filter((p) => p.teamId === seller && !p.retired && !p.contract?.twoWay && season - p.born >= 25 && playerOvr(p) >= 44)
    .sort((x, y) => playerOvr(y) - playerOvr(x))
    .slice(0, 8);
  if (!targets.length) return false;
  const target = rng.pick(targets);
  const trade = buildOffer(game, buyer, seller, target, rng);
  if (!trade || tradeGain(game, buyer, trade) <= 0) return false;
  executeTrade(game, trade);
  if (playerOvr(target) >= 58) {
    const theirs = trade.sides.find((s) => s.teamId === buyer)!;
    sendMessage(game, "trade", `${target.name} cambia de equipo`, `${teamName(game, seller)} envía a ${target.name} a ${teamName(game, buyer)} por ${describeSide(game, theirs)}.`);
  }
  return true;
}

/** Un equipo sobre el impuesto suelta un contrato caro, con selecciones, a uno con espacio salarial. */
function salaryDump(game: GameState, rng: Rng): boolean {
  const cap = capFor(game);
  const payrolls = aiTeams(game).map((id) => ({ id, total: teamPayroll(game, id).total }));
  const over = payrolls.filter((t) => t.total > cap.tax);
  if (!over.length) return false;
  const from = rng.pick(over).id;
  const season = game.league.season;
  const { players, picks } = tradeableAssets(game, from);
  const bad = players.filter((p) => capHit(game, p) > cap.cap * 0.03 && contractSurplus(p, cap, season) < 0);
  if (!bad.length) return false;
  const target = rng.pick(bad);
  const takers = payrolls.filter((t) => t.id !== from && t.total + capHit(game, target) <= cap.cap);
  if (!takers.length) return false;
  const to = takers.sort((a, b) => a.total - b.total)[0]!.id;
  const trade: Trade = { sides: [{ teamId: from, playerIds: [target.id], pickIds: [] }, { teamId: to, playerIds: [], pickIds: [] }] };
  sweeten(game, trade, to, picks, 2);
  // El alivio de impuesto vale algo: se tolera perder un poco de valor.
  if (!aiAccepts(game, to, trade) || tradeGain(game, from, trade) < -2 || validateTrade(game, trade).length > 0) return false;
  executeTrade(game, trade);
  return true;
}

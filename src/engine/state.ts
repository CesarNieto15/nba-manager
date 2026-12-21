import { CAP_2027, growCap, payroll, type CapSettings, type DeadMoney } from "./cap.js";
import type { DraftPick, DraftState } from "./draft.js";
import type { NewsItem, OwnerState, SeasonAwards } from "./legacy.js";
import { Rng } from "./random.js";
import type { SeasonState } from "./season.js";
import type { League } from "./types.js";

export type GamePhase =
  | "regular" // temporada regular
  | "playin"
  | "playoffs"
  | "offseason" // entre la final y el draft
  | "draft"
  | "resign" // renovaciones y opciones, hasta el 30 de junio
  | "freeAgency" // desde el 1 de julio
  | "preseason"; // desde el 1 de octubre

export type MessageKind = "info" | "trade" | "signing" | "draft" | "injury" | "result" | "contract";

export interface InboxMessage {
  id: number;
  date: string;
  kind: MessageKind;
  title: string;
  body: string;
  read: boolean;
  /** Si es una oferta de intercambio, su id. */
  tradeOfferId?: number;
}

export interface TradeSide {
  teamId: number;
  playerIds: number[];
  pickIds: string[];
}

export interface Trade {
  sides: [TradeSide, TradeSide];
}

export interface TradeOffer {
  id: number;
  trade: Trade;
  fromTeamId: number;
  date: string;
  expires: string;
  status: "pending" | "accepted" | "rejected" | "expired";
}

export interface ContractOffer {
  playerId: number;
  teamId: number;
  salaries: number[];
  date: string;
  fromUser: boolean;
}

export interface SeasonSummary {
  season: number;
  champion: number;
  runnerUp: number;
  userWins: number;
  userLosses: number;
  userResult: string;
}

export interface GameState {
  version: 1;
  seed: number;
  tick: number;
  userTeamId: number;
  date: string;
  phase: GamePhase;
  league: League;
  season: SeasonState;
  caps: Record<number, CapSettings>;
  dead: DeadMoney[];
  picks: DraftPick[];
  draft?: DraftState;
  /** Ofertas de contrato pendientes en agencia libre. */
  faOffers: ContractOffer[];
  /** Lo que pide cada agente libre (salario del primer año y años). */
  asks: Record<number, { salary: number; years: number }>;
  tradeOffers: TradeOffer[];
  inbox: InboxMessage[];
  nextId: number;
  /** Excepción mid-level usada esta temporada por equipo. */
  mleUsed: Record<number, "nonTax" | "tax" | "room">;
  /** Equipos con tope duro en el primer apron esta temporada. */
  hardCapped: Record<number, boolean>;
  /** Opciones de equipo que el usuario decidió no ejercer. */
  declinedTeamOptions: number[];
  history: SeasonSummary[];
  settings: { autoDraft: boolean };
  /** Noticias de la liga (las más recientes al final). */
  news?: NewsItem[];
  /** Racha actual de cada equipo (+ victorias, - derrotas). */
  streaks?: Record<number, number>;
  awards?: SeasonAwards[];
  owner?: OwnerState;
  /** OVR de los mejores jugadores al empezar la partida: referencia para que las medias no se inflen. */
  talent?: number[];
}

/** RNG reproducible: cada llamada usa una semilla distinta derivada del estado. */
export function rngFor(game: GameState): Rng {
  game.tick++;
  return new Rng((game.seed * 2654435761 + game.tick * 40503) >>> 0);
}

export function capFor(game: GameState, season = game.league.season): CapSettings {
  if (game.caps[season]) return game.caps[season]!;
  const seasons = Object.keys(game.caps).map(Number).sort((a, b) => a - b);
  let last = game.caps[seasons[seasons.length - 1]!] ?? CAP_2027;
  while (last.season < season) last = growCap(last, 0.07);
  return last;
}

export const teamPayroll = (game: GameState, teamId: number, season = game.league.season) =>
  payroll(game.league, game.dead, teamId, season);

export function sendMessage(game: GameState, kind: MessageKind, title: string, body: string, extra: Partial<InboxMessage> = {}): InboxMessage {
  const msg: InboxMessage = { id: game.nextId++, date: game.date, kind, title, body, read: false, ...extra };
  game.inbox.push(msg);
  return msg;
}

export const teamName = (game: GameState, id: number) => {
  const t = game.league.teams.find((x) => x.id === id);
  return t ? `${t.city} ${t.name}` : "Agente libre";
};

export const millions = (usd: number) => `${(usd / 1e6).toFixed(1).replace(".", ",")} M`;

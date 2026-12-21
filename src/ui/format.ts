import { contractEnd, salaryIn } from "../engine/cap.js";
import { formatDate } from "../engine/calendar.js";
import { show } from "../engine/display.js";
import { playerOvr } from "../engine/ratings.js";
import type { GameState } from "../engine/state.js";
import type { Player, StatLine } from "../engine/types.js";

export const money = (usd: number) => {
  if (Math.abs(usd) >= 1e6) return `$${(usd / 1e6).toFixed(1)}M`;
  if (Math.abs(usd) >= 1e3) return `$${Math.round(usd / 1e3)}K`;
  return `$${usd}`;
};

export const date = formatDate;

export const seasonLabel = (season: number) => `${season - 1}-${String(season).slice(2)}`;

export const team = (game: GameState, id: number | null) => game.league.teams.find((t) => t.id === id);

export const abbrev = (game: GameState, id: number | null) => team(game, id)?.abbrev ?? "AL";

export const age = (game: GameState, p: Player) => game.league.season - p.born;

export const ovrOf = playerOvr;

export function contractText(game: GameState, p: Player): string {
  if (!p.contract) return "Sin contrato";
  if (p.contract.twoWay) return "Two-way";
  const now = salaryIn(p, game.league.season) || p.contract.salaries[0]!;
  const end = contractEnd(p);
  const opt = p.contract.option === "player" ? " (op. jugador)" : p.contract.option === "team" ? " (op. equipo)" : "";
  return `${money(now)} hasta ${seasonLabel(end)}${opt}`;
}

export const perGame = (s: StatLine | undefined, key: keyof StatLine) => (s && s.gp > 0 ? (s[key] / s.gp).toFixed(1) : "-");

export const pct = (made: number, att: number) => (att > 0 ? `${((100 * made) / att).toFixed(1)}%` : "-");

export const PHASE_LABEL: Record<GameState["phase"], string> = {
  regular: "Temporada regular",
  playin: "Play-in",
  playoffs: "Playoffs",
  offseason: "Fin de temporada",
  draft: "Draft",
  resign: "Renovaciones",
  freeAgency: "Agencia libre",
  preseason: "Pretemporada",
};

/** Clase de color según la media (recibe la escala interna, decide con la tipo 2K). */
export const ovrClass = (internal: number) => {
  const v = show(internal);
  return v >= 90 ? "ovr ovr-star" : v >= 82 ? "ovr ovr-good" : v >= 74 ? "ovr ovr-ok" : "ovr ovr-low";
};

/** Media tipo 2K de un jugador. */
export const ovr2k = (p: Player) => show(playerOvr(p));
export const pot2k = (p: Player) => show(p.hidden.pot);

/** "Luka Dončić" -> "L. Dončić", para camisetas y filas angostas. */
export const shortName = (name: string) => {
  const [first, ...rest] = name.split(" ");
  return rest.length ? `${first![0]}. ${rest.join(" ")}` : name;
};

/** Color principal del equipo del jugador como variable CSS para teñir su fila. */
export const rowTint = (game: GameState, teamId: number | null) => ({ ["--row" as string]: team(game, teamId)?.colors[0] ?? "#3a4660" });

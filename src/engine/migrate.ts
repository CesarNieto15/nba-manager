import { newOwner } from "./legacy.js";
import { playerOvr } from "./ratings.js";
import type { GameState } from "./state.js";

/** Completa partidas guardadas con versiones anteriores del juego. */
export function migrateGame(game: GameState): GameState {
  game.news ??= [];
  game.streaks ??= {};
  game.awards ??= [];
  game.owner ??= newOwner(game);
  for (const p of game.league.players) if (p.peak === undefined) p.peak = playerOvr(p);
  return game;
}

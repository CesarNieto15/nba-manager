import { Capacitor } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { del, get, set } from "idb-keyval";
import { migrateGame } from "../engine/migrate.js";
import type { GameState } from "../engine/state.js";

/** Partidas guardadas en el teléfono (IndexedDB). */
export interface SaveMeta {
  id: string;
  teamId: number;
  teamName: string;
  date: string;
  season: number;
  updatedAt: number;
}

const LIST_KEY = "nba-manager:saves";
const gameKey = (id: string) => `nba-manager:save:${id}`;

export async function listSaves(): Promise<SaveMeta[]> {
  return ((await get<SaveMeta[]>(LIST_KEY)) ?? []).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveGame(id: string, game: GameState): Promise<void> {
  const team = game.league.teams.find((t) => t.id === game.userTeamId)!;
  const meta: SaveMeta = {
    id,
    teamId: team.id,
    teamName: `${team.city} ${team.name}`,
    date: game.date,
    season: game.league.season,
    updatedAt: Date.now(),
  };
  await set(gameKey(id), game);
  const list = (await listSaves()).filter((s) => s.id !== id);
  await set(LIST_KEY, [meta, ...list]);
}

export async function loadGame(id: string): Promise<GameState | undefined> {
  const game = await get<GameState>(gameKey(id));
  return game ? migrateGame(game) : undefined;
}

export async function deleteSave(id: string): Promise<void> {
  await del(gameKey(id));
  await set(LIST_KEY, (await listSaves()).filter((s) => s.id !== id));
}

/**
 * Exporta la partida a un archivo JSON. En el teléfono abre el menú de
 * compartir (Drive, WhatsApp, Archivos…); en el navegador lo descarga.
 */
export async function exportGame(game: GameState): Promise<void> {
  const name = `nba-manager-${game.league.season}-${game.date}.json`;
  const json = JSON.stringify(game);
  if (Capacitor.isNativePlatform()) {
    const { uri } = await Filesystem.writeFile({
      path: name,
      data: json,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({ title: "Partida de NBA Manager", files: [uri], dialogTitle: "Guardar o enviar la partida" });
    return;
  }
  const blob = new Blob([json], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

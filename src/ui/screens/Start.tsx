import { show } from "../../engine/display.js";
import { useEffect, useState } from "react";
import leagueData from "../../data/league-2027.json";
import { newGame } from "../../engine/game.js";
import { migrateGame } from "../../engine/migrate.js";
import type { GameState } from "../../engine/state.js";
import type { League } from "../../engine/types.js";
import { teamStrength } from "../../engine/value.js";
import { date, seasonLabel } from "../format.js";
import { Logo } from "../Logo.js";
import { deleteSave, listSaves, loadGame, saveGame, type SaveMeta } from "../store.js";

export function Start({ onOpen }: { onOpen: (id: string, game: GameState) => void }) {
  const [saves, setSaves] = useState<SaveMeta[] | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const league = leagueData as unknown as League;

  useEffect(() => {
    void listSaves().then(setSaves);
  }, []);

  const start = async (teamId: number) => {
    setBusy(true);
    const fresh = structuredClone(league);
    const game = newGame(fresh, teamId, Math.floor(Math.random() * 1e9));
    const id = `${Date.now()}`;
    await saveGame(id, game);
    onOpen(id, game);
  };

  const open = async (id: string) => {
    setBusy(true);
    const game = await loadGame(id);
    if (game) onOpen(id, game);
    else setBusy(false);
  };

  const importFile = async (file: File) => {
    let game: GameState;
    try {
      game = JSON.parse(await file.text()) as GameState;
      if (!game?.league?.teams || game.userTeamId == null) throw new Error("formato");
      migrateGame(game);
    } catch {
      alert("Ese archivo no es una partida de NBA Manager.");
      return;
    }
    const id = `${Date.now()}`;
    await saveGame(id, game);
    onOpen(id, game);
  };

  if (busy) return <div className="start"><p className="muted">Cargando…</p></div>;

  if (choosing) {
    const ranked = league.teams.map((t) => ({ t, s: teamStrength(league, t.id) }));
    return (
      <div className="start">
        <button className="link" onClick={() => setChoosing(false)}>‹ Volver</button>
        <h1>Elige tu equipo</h1>
        <p className="muted">Temporada 2026-27 con plantillas y contratos reales. La media es la de sus 8 mejores jugadores.</p>
        {(["East", "West"] as const).map((conf) => (
          <section key={conf}>
            <h2>{conf === "East" ? "Conferencia Este" : "Conferencia Oeste"}</h2>
            <div className="team-grid">
              {ranked
                .filter((x) => x.t.conf === conf)
                .sort((a, b) => b.s - a.s)
                .map(({ t, s }) => (
                  <button key={t.id} className="team-card" style={{ borderColor: t.colors[0] }} onClick={() => void start(t.id)}>
                    <Logo abbrev={t.abbrev} size={40} />
                    <span>
                      <strong>{t.name}</strong>
                      <small>{t.city} · media {show(s)}</small>
                    </span>
                  </button>
                ))}
            </div>
          </section>
        ))}
      </div>
    );
  }

  return (
    <div className="start">
      <div className="hero">
        <h1>🏀 NBA Manager</h1>
        <p>Dirige una franquicia: fichajes, intercambios, draft y límite salarial. Los partidos se simulan.</p>
      </div>
      <button className="btn primary big" onClick={() => setChoosing(true)}>Nueva partida</button>
      <h2>Partidas guardadas</h2>
      {saves === null ? (
        <p className="muted">Cargando…</p>
      ) : saves.length === 0 ? (
        <p className="muted">Todavía no tienes partidas.</p>
      ) : (
        <ul className="list">
          {saves.map((s) => (
            <li key={s.id} className="list-row">
              <button className="list-main" onClick={() => void open(s.id)}>
                <strong>{s.teamName}</strong>
                <small>{seasonLabel(s.season)} · {date(s.date)}</small>
              </button>
              <button
                className="icon-btn"
                aria-label="Borrar"
                onClick={() => {
                  if (confirm(`¿Borrar la partida de ${s.teamName}?`)) void deleteSave(s.id).then(() => listSaves().then(setSaves));
                }}
              >
                🗑
              </button>
            </li>
          ))}
        </ul>
      )}
      <label className="btn ghost">
        Importar partida (.json)
        <input type="file" accept=".json,application/json,text/plain,application/octet-stream" hidden onChange={(e) => e.target.files?.[0] && void importFile(e.target.files[0])} />
      </label>
    </div>
  );
}

import { show } from "../../engine/display.js";
import { useEffect, useMemo, useRef, useState } from "react";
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
  const teamOf = (id: number) => league.teams.find((t) => t.id === id);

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

  if (choosing) return <TeamPicker league={league} onBack={() => setChoosing(false)} onStart={(id) => void start(id)} />;

  return (
    <div className="start">
      <div className="hero">
        <h1>NBA <em>Manager</em></h1>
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
            <li key={s.id} className="list-row" style={{ ["--row" as string]: teamOf(s.teamId)?.colors[0] }}>
              <Logo abbrev={teamOf(s.teamId)?.abbrev ?? ""} size={36} />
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

/** Elección de equipo: carrusel con flechas, sorteo con rodillos y la lista completa. */
function TeamPicker({ league, onBack, onStart }: { league: League; onBack: () => void; onStart: (teamId: number) => void }) {
  const ranked = useMemo(() => league.teams.map((t) => ({ t, s: teamStrength(league, t.id) })).sort((a, b) => b.s - a.s), [league]);
  const [index, setIndex] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const { t, s } = ranked[index]!;
  const move = (d: number) => setIndex((i) => (i + d + ranked.length) % ranked.length);
  const spin = () => {
    setSpinning(true);
    let left = 16;
    const tick = () => {
      setIndex((i) => (i + 1 + Math.floor(Math.random() * (ranked.length - 1))) % ranked.length);
      if (--left > 0) timer.current = window.setTimeout(tick, 50 + (16 - left) * 9);
      else setSpinning(false);
    };
    tick();
  };

  return (
    <div className="start">
      <button className="btn ghost" style={{ alignSelf: "flex-start" }} onClick={onBack}>‹ Volver</button>
      <h1>Elige tu equipo</h1>
      <div className="reels">
        <div className={`reel${spinning ? " spinning" : ""}`}>Equipo<b>{t.abbrev}</b></div>
        <div className={`reel violet${spinning ? " spinning" : ""}`}>Media<b>{show(s)}</b></div>
      </div>
      <div className="picker" style={{ ["--row" as string]: t.colors[0] }}>
        <button className="arrow" aria-label="Equipo anterior" disabled={spinning} onClick={() => move(-1)}>‹</button>
        <div>
          <Logo abbrev={t.abbrev} size={150} />
          <h2>{t.city}<br />{t.name}</h2>
          <p className="muted">{t.conf === "East" ? "Este" : "Oeste"} · plantilla n.º {index + 1} de {ranked.length}</p>
        </div>
        <button className="arrow" aria-label="Equipo siguiente" disabled={spinning} onClick={() => move(1)}>›</button>
      </div>
      <div className="play-row">
        <button className="btn primary big" disabled={spinning} onClick={() => onStart(t.id)}>Jugar</button>
        <button className="btn" disabled={spinning} onClick={spin}>Al azar</button>
      </div>
      <p className="muted small">Temporada 2026-27 con plantillas y contratos reales. La media es la de sus 8 mejores jugadores.</p>
      {(["East", "West"] as const).map((conf) => (
        <section key={conf}>
          <h2>{conf === "East" ? "Conferencia Este" : "Conferencia Oeste"}</h2>
          <div className="team-grid">
            {ranked.map((x, i) =>
              x.t.conf === conf ? (
                <button
                  key={x.t.id}
                  className={`team-card${i === index ? " selected" : ""}`}
                  style={{ borderColor: x.t.colors[0], ["--row" as string]: x.t.colors[0] }}
                  disabled={spinning}
                  onClick={() => {
                    setIndex(i);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  <Logo abbrev={x.t.abbrev} size={40} />
                  <span>
                    <strong>{x.t.name}</strong>
                    <small>{x.t.city} · media {show(x.s)}</small>
                  </span>
                </button>
              ) : null,
            )}
          </div>
        </section>
      ))}
    </div>
  );
}

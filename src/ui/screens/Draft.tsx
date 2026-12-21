import { show } from "../../engine/display.js";
import { draftScore, prospects } from "../../engine/draft.js";
import { userDraftPick } from "../../engine/game.js";
import { playerOvr } from "../../engine/ratings.js";
import { useGame } from "../App.js";
import { Logo } from "../Logo.js";
import { abbrev, ovrClass } from "../format.js";

export function DraftScreen() {
  const { game, update, toast, go } = useGame();
  const d = game.draft;
  const season = d?.season ?? game.league.season;
  const available = prospects(game.league, season).sort((a, b) => draftScore(b) - draftScore(a));
  const current = d?.slots.find((s) => s.playerId === undefined);
  const myTurn = game.phase === "draft" && current?.ownerId === game.userTeamId;
  const myPicks = game.picks.filter((p) => p.ownerId === game.userTeamId && p.season === season);

  return (
    <div className="stack">
      <section className="card">
        <h2>Draft {season}</h2>
        {myTurn ? (
          <p className="cta-text">Te toca: selección n.º {current!.pick}. Elige un jugador de la lista.</p>
        ) : d ? (
          <p className="muted">{game.phase === "draft" ? `En el reloj: n.º ${current?.pick} (${abbrev(game, current?.ownerId ?? null)})` : "Orden definido por la lotería."}</p>
        ) : (
          <p className="muted">El orden se define con la lotería al terminar los playoffs. Tus selecciones este año: {myPicks.map((p) => `${p.round === 1 ? "1.ª" : "2.ª"} ronda${p.originalTeamId !== game.userTeamId ? ` (de ${abbrev(game, p.originalTeamId)})` : ""}`).join(", ") || "ninguna"}.</p>
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={game.settings.autoDraft}
            onChange={(e) => {
              game.settings.autoDraft = e.target.checked;
              update();
            }}
          />
          Elegir automáticamente por mí
        </label>
      </section>

      {d && (
        <section className="card">
          <h3>Orden</h3>
          <ul className="mini-list draft-board">
            {d.slots.slice(0, 60).map((s) => {
              const p = s.playerId !== undefined ? game.league.players.find((x) => x.id === s.playerId) : undefined;
              return (
                <li key={s.pick} className={s.ownerId === game.userTeamId ? "me" : ""}>
                  <span>{s.pick}.</span>
                  <span className="team-cell"><Logo abbrev={abbrev(game, s.ownerId)} size={18} /> {abbrev(game, s.ownerId)}{s.ownerId !== s.originalTeamId ? ` (vía ${abbrev(game, s.originalTeamId)})` : ""}</span>
                  <span>{p ? `${p.name} (${show(playerOvr(p))})` : s === current ? "en el reloj" : ""}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="card">
        <h3>Prospectos disponibles ({available.length})</h3>
        <ul className="list">
          {available.slice(0, 60).map((p, i) => (
            <li key={p.id} className="player-row with-pos">
              <span className="pos-block">{p.pos}</span>
              <span className={ovrClass(playerOvr(p))}>{show(playerOvr(p))}</span>
              <span className="player-main" onClick={() => go({ name: "player", id: p.id })}>
                <strong>{i + 1}. {p.name}</strong>
                <small>{season - p.born} años · {p.heightCm} cm · POT {show(p.hidden.pot)}</small>
              </span>
              {myTurn && (
                <button
                  className="btn primary"
                  onClick={() => {
                    const err = userDraftPick(game, p.id);
                    toast(err ?? `Elegiste a ${p.name}. Sigue simulando para continuar el draft.`);
                    update();
                  }}
                >
                  Elegir
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

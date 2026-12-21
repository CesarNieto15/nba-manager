import { show } from "../../engine/display.js";
import { useState } from "react";
import { rotationOrder } from "../../engine/gameSim.js";
import { expiring, offerResign, resignAsk, declineTeamOption } from "../../engine/game.js";
import { contractEnd, salaryIn } from "../../engine/cap.js";
import { playerOvr } from "../../engine/ratings.js";
import type { GameState } from "../../engine/state.js";
import type { Player } from "../../engine/types.js";
import { Tabs, useGame } from "../App.js";
import { Court } from "../Court.js";
import { Finances } from "./Finances.js";
import { age, contractText, money, ovrClass, perGame, rowTint, seasonLabel } from "../format.js";

export type TeamTab = "plantilla" | "rotacion" | "renovar" | "finanzas";

export function Roster({ tab, setTab }: { tab: TeamTab; setTab: (t: TeamTab) => void }) {
  const { game } = useGame();
  const exp = expiring(game, game.userTeamId);
  const options = game.league.players.filter(
    (p) => p.teamId === game.userTeamId && p.contract?.option === "team" && contractEnd(p) === game.league.season + 1,
  );
  return (
    <div className="stack">
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          ["plantilla", "Plantilla"],
          ["rotacion", "Rotación"],
          ["renovar", `Contratos${exp.length + options.length ? ` (${exp.length + options.length})` : ""}`],
          ["finanzas", "Finanzas"],
        ]}
      />
      {tab === "finanzas" && <Finances />}
      {tab === "plantilla" && <RosterTable />}
      {tab === "rotacion" && <Rotation />}
      {tab === "renovar" && <Renewals expiringPlayers={exp} options={options} />}
    </div>
  );
}

export function PlayerRow({ p, extra }: { p: Player; extra?: React.ReactNode }) {
  const { game, go } = useGame();
  const ovr = playerOvr(p);
  return (
    <li className="player-row with-pos" style={rowTint(game, p.teamId)} onClick={() => go({ name: "player", id: p.id })}>
      <span className="pos-block">{p.pos}</span>
      <span className={ovrClass(ovr)}>{show(ovr)}</span>
      <span className="player-main">
        <strong>
          {p.name}
          {p.injuryGames > 0 ? <span className="tag danger">🩹 {p.injuryGames}</span> : null}
          {p.contract?.twoWay ? <span className="tag">2W</span> : null}
        </strong>
        <small>
          {age(game, p)} años · POT {show(p.hidden.pot)} · {contractText(game, p)}
        </small>
      </span>
      <span className="player-side">{extra ?? <Trio p={p} />}</span>
    </li>
  );
}

/** Última temporada con partidos jugados: la actual o, si aún no juega, la anterior. */
export function lastStats(game: GameState, p: Player) {
  const season = [game.league.season, game.league.season - 1].find((y) => (p.stats[y]?.gp ?? 0) > 0);
  return season === undefined ? undefined : { season, s: p.stats[season]! };
}

/** Puntos, rebotes y asistencias por partido. */
export function Trio({ p }: { p: Player }) {
  const { game } = useGame();
  const last = lastStats(game, p);
  if (!last) return null;
  const { s } = last;
  return (
    <span className="trio">
      <span>{perGame(s, "pts")}<small>PTS</small></span>
      <span>{((s.orb + s.drb) / s.gp).toFixed(1)}<small>REB</small></span>
      <span>{perGame(s, "ast")}<small>AST</small></span>
    </span>
  );
}

function RosterTable() {
  const { game } = useGame();
  const [sort, setSort] = useState<"ovr" | "salario" | "edad">("ovr");
  const roster = game.league.players.filter((p) => p.teamId === game.userTeamId && !p.retired);
  const key = (p: Player) => (sort === "ovr" ? -playerOvr(p) : sort === "salario" ? -salaryIn(p, game.league.season) : game.league.season - p.born);
  roster.sort((a, b) => key(a) - key(b));
  const preseason = !roster.some((p) => (p.stats[game.league.season]?.gp ?? 0) > 0);
  return (
    <>
      <div className="chips">
        {(["ovr", "salario", "edad"] as const).map((k) => (
          <button key={k} className={`chip${sort === k ? " active" : ""}`} onClick={() => setSort(k)}>
            {k === "ovr" ? "Por nivel" : k === "salario" ? "Por salario" : "Por edad"}
          </button>
        ))}
      </div>
      {preseason && <p className="muted small">Promedios de {seasonLabel(game.league.season - 1)}: esta temporada todavía no se juega.</p>}
      <ul className="list">
        {roster.map((p) => (
          <PlayerRow key={p.id} p={p} />
        ))}
      </ul>
    </>
  );
}

function Rotation() {
  const { game, update } = useGame();
  const team = game.league.teams.find((t) => t.id === game.userTeamId)!;
  const roster = game.league.players.filter((p) => p.teamId === team.id && !p.retired);
  const order = team.rotation
    ? [...team.rotation.map((id) => roster.find((p) => p.id === id)).filter((p): p is Player => !!p), ...roster.filter((p) => !team.rotation!.includes(p.id))]
    : rotationOrder(team, roster).concat(roster.filter((p) => p.injuryGames > 0));
  const move = (i: number, d: number) => {
    const ids = order.map((p) => p.id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    team.rotation = ids;
    update();
  };
  const [picked, setPicked] = useState<number | null>(null);
  /** Primer toque elige, segundo toque intercambia los puestos. */
  const tap = (id: number) => {
    if (picked === null || picked === id) {
      setPicked(picked === id ? null : id);
      return;
    }
    const ids = order.map((p) => p.id);
    const i = ids.indexOf(picked);
    const j = ids.indexOf(id);
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    team.rotation = ids;
    setPicked(null);
    update();
  };
  const minutes = [34, 33, 32, 31, 30, 22, 20, 17, 12, 8, 1];
  return (
    <>
      <Court game={game} teamId={team.id} selected={picked} onPick={(p) => tap(p.id)} />
      <p className={picked === null ? "muted small" : "cta-text small"}>
        {picked === null ? "Toca a un jugador y después a otro para cambiarlos de lugar." : `Toca a quién cambiar por ${order.find((p) => p.id === picked)?.name}.`}
      </p>
      <p className="muted small">Los 5 primeros son titulares. Los minutos son aproximados; los lesionados se saltan automáticamente.</p>
      <ul className="list">
        {order.map((p, i) => (
          <li key={p.id} className={`player-row with-pos selectable${picked === p.id ? " selected" : ""}${i === 5 ? " divider" : ""}`} onClick={() => tap(p.id)}>
            <span className="pos-block">{p.pos}</span>
            <span className={ovrClass(playerOvr(p))}>{show(playerOvr(p))}</span>
            <span className="player-main">
              <strong>{p.name}{p.injuryGames > 0 ? <span className="tag danger">🩹</span> : null}</strong>
              <small>{i < 5 ? "Titular" : `${i + 1}.º hombre`} · ~{minutes[i] ?? 0} min</small>
            </span>
            <span className="row-actions" onClick={(e) => e.stopPropagation()}>
              <button className="icon-btn" aria-label={`Subir a ${p.name}`} onClick={() => move(i, -1)}>↑</button>
              <button className="icon-btn" aria-label={`Bajar a ${p.name}`} onClick={() => move(i, 1)}>↓</button>
            </span>
          </li>
        ))}
      </ul>
      <button
        className="btn ghost"
        onClick={() => {
          team.rotation = undefined;
          update();
        }}
      >
        Ordenar automáticamente por nivel
      </button>
    </>
  );
}

function Renewals({ expiringPlayers, options }: { expiringPlayers: Player[]; options: Player[] }) {
  const { game, update, toast } = useGame();
  const canResign = game.phase === "regular" || game.phase === "offseason" || game.phase === "resign";
  if (!expiringPlayers.length && !options.length) return <p className="muted">No tienes contratos que venzan esta temporada.</p>;
  return (
    <div className="stack">
      {expiringPlayers.length > 0 && (
        <section className="card">
          <h3>Terminan contrato en {seasonLabel(game.league.season)}</h3>
          {!canResign && <p className="muted small">Ya pasó el plazo: ahora están en la agencia libre.</p>}
          <ul className="list">
            {expiringPlayers.map((p) => (
              <ResignRow key={p.id} p={p} disabled={!canResign} onDone={(msg) => { toast(msg); update(); }} />
            ))}
          </ul>
        </section>
      )}
      {options.length > 0 && (
        <section className="card">
          <h3>Opciones de equipo para {seasonLabel(game.league.season + 1)}</h3>
          <p className="muted small">Se ejercen el 1 de julio salvo que las rechaces.</p>
          <ul className="list">
            {options.map((p) => {
              const declined = game.declinedTeamOptions.includes(p.id);
              return (
                <li key={p.id} className="player-row">
                  <span className={ovrClass(playerOvr(p))}>{show(playerOvr(p))}</span>
                  <span className="player-main">
                    <strong>{p.name}</strong>
                    <small>{money(salaryIn(p, game.league.season + 1))} en {seasonLabel(game.league.season + 1)}</small>
                  </span>
                  <button
                    className={`btn ${declined ? "danger" : ""}`}
                    onClick={() => {
                      declineTeamOption(game, p.id, !declined);
                      update();
                    }}
                  >
                    {declined ? "Rechazada" : "Se ejerce"}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function ResignRow({ p, disabled, onDone }: { p: Player; disabled: boolean; onDone: (msg: string) => void }) {
  const { game } = useGame();
  const ask = resignAsk(game, p);
  const [salary, setSalary] = useState(Math.round(ask.salary / 1e5) / 10);
  const [years, setYears] = useState(ask.years);
  return (
    <li className="player-card">
      <PlayerRow p={p} extra={<small>pide {money(ask.salary)} × {ask.years}</small>} />
      {!disabled && !p.contract?.twoWay && (
        <div className="offer-form">
          <label>
            Salario (M)
            <input type="number" step="0.1" value={salary} onChange={(e) => setSalary(Number(e.target.value))} />
          </label>
          <label>
            Años
            <select value={years} onChange={(e) => setYears(Number(e.target.value))}>
              {[1, 2, 3, 4, 5].map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>
          <button className="btn primary" onClick={() => onDone(offerResign(game, p.id, Math.round(salary * 1e6), years).message)}>Ofrecer</button>
        </div>
      )}
    </li>
  );
}

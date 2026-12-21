import { useState } from "react";
import { rotationOrder } from "../../engine/gameSim.js";
import { expiring, offerResign, resignAsk, declineTeamOption } from "../../engine/game.js";
import { contractEnd, salaryIn } from "../../engine/cap.js";
import { playerOvr } from "../../engine/ratings.js";
import type { Player } from "../../engine/types.js";
import { useGame } from "../App.js";
import { age, contractText, money, ovrClass, perGame, seasonLabel } from "../format.js";

type Tab = "plantilla" | "rotacion" | "renovar";

export function Roster({ initialTab }: { initialTab?: Tab }) {
  const { game } = useGame();
  const [tab, setTab] = useState<Tab>(initialTab ?? "plantilla");
  const exp = expiring(game, game.userTeamId);
  const options = game.league.players.filter(
    (p) => p.teamId === game.userTeamId && p.contract?.option === "team" && contractEnd(p) === game.league.season + 1,
  );
  return (
    <div className="stack">
      <div className="tabs">
        <button className={tab === "plantilla" ? "active" : ""} onClick={() => setTab("plantilla")}>Plantilla</button>
        <button className={tab === "rotacion" ? "active" : ""} onClick={() => setTab("rotacion")}>Rotación</button>
        <button className={tab === "renovar" ? "active" : ""} onClick={() => setTab("renovar")}>
          Renovar{exp.length + options.length ? ` (${exp.length + options.length})` : ""}
        </button>
      </div>
      {tab === "plantilla" && <RosterTable />}
      {tab === "rotacion" && <Rotation />}
      {tab === "renovar" && <Renewals expiringPlayers={exp} options={options} />}
    </div>
  );
}

export function PlayerRow({ p, extra }: { p: Player; extra?: React.ReactNode }) {
  const { game, go } = useGame();
  const s = p.stats[game.league.season];
  const ovr = playerOvr(p);
  return (
    <li className="player-row" onClick={() => go({ name: "player", id: p.id })}>
      <span className={ovrClass(ovr)}>{ovr}</span>
      <span className="player-main">
        <strong>
          {p.name}
          {p.injuryGames > 0 ? <span className="tag danger">🩹 {p.injuryGames}</span> : null}
          {p.contract?.twoWay ? <span className="tag">2W</span> : null}
        </strong>
        <small>
          {p.pos} · {age(game, p)} años · POT {p.hidden.pot} · {contractText(game, p)}
        </small>
      </span>
      <span className="player-side">{extra ?? (s ? `${perGame(s, "pts")} pts` : "")}</span>
    </li>
  );
}

function RosterTable() {
  const { game } = useGame();
  const [sort, setSort] = useState<"ovr" | "salario" | "edad">("ovr");
  const roster = game.league.players.filter((p) => p.teamId === game.userTeamId && !p.retired);
  const key = (p: Player) => (sort === "ovr" ? -playerOvr(p) : sort === "salario" ? -salaryIn(p, game.league.season) : game.league.season - p.born);
  roster.sort((a, b) => key(a) - key(b));
  return (
    <>
      <div className="chips">
        {(["ovr", "salario", "edad"] as const).map((k) => (
          <button key={k} className={`chip${sort === k ? " active" : ""}`} onClick={() => setSort(k)}>
            {k === "ovr" ? "Por nivel" : k === "salario" ? "Por salario" : "Por edad"}
          </button>
        ))}
      </div>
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
  const minutes = [34, 33, 32, 31, 30, 22, 20, 17, 12, 8, 1];
  return (
    <>
      <p className="muted small">Los 5 primeros son titulares. Los minutos son aproximados; los lesionados se saltan automáticamente.</p>
      <ul className="list">
        {order.map((p, i) => (
          <li key={p.id} className={`player-row${i === 5 ? " divider" : ""}`}>
            <span className="rot-num">{i < 5 ? "T" : i + 1}</span>
            <span className={ovrClass(playerOvr(p))}>{playerOvr(p)}</span>
            <span className="player-main">
              <strong>{p.name}{p.injuryGames > 0 ? <span className="tag danger">🩹</span> : null}</strong>
              <small>{p.pos} · ~{minutes[i] ?? 0} min</small>
            </span>
            <span className="row-actions">
              <button className="icon-btn" onClick={() => move(i, -1)}>↑</button>
              <button className="icon-btn" onClick={() => move(i, 1)}>↓</button>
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
                  <span className={ovrClass(playerOvr(p))}>{playerOvr(p)}</span>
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

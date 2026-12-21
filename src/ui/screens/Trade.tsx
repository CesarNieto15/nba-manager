import { show } from "../../engine/display.js";
import { useMemo, useState } from "react";
import { salaryIn } from "../../engine/cap.js";
import { pickId } from "../../engine/draft.js";
import { playerOvr } from "../../engine/ratings.js";
import type { Trade } from "../../engine/state.js";
import { aiAccepts, proposeTrade, tradeGain, tradesOpen, validateTrade } from "../../engine/trade.js";
import { teamStrategy } from "../../engine/value.js";
import { useGame } from "../App.js";
import { Logo } from "../Logo.js";
import { abbrev, age, money, ovrClass, rowTint } from "../format.js";

const STRATEGY = { contender: "quiere ganar ya", middle: "en la pelea", rebuilding: "en reconstrucción" };

export function TradeBuilder(props: { partner?: number; give?: number[]; get?: number[] }) {
  const { game, update, toast } = useGame();
  const others = game.league.teams.filter((t) => t.id !== game.userTeamId).sort((a, b) => a.name.localeCompare(b.name));
  const [partner, setPartner] = useState<number>(props.partner ?? others[0]!.id);
  const [give, setGive] = useState<number[]>(props.give ?? []);
  const [get, setGet] = useState<number[]>(props.get ?? []);
  const [givePicks, setGivePicks] = useState<string[]>([]);
  const [getPicks, setGetPicks] = useState<string[]>([]);

  const trade: Trade = {
    sides: [
      { teamId: game.userTeamId, playerIds: give, pickIds: givePicks },
      { teamId: partner, playerIds: get, pickIds: getPicks },
    ],
  };
  const empty = give.length + get.length + givePicks.length + getPicks.length === 0;
  const errors = useMemo(() => (empty ? [] : validateTrade(game, trade)), [game, partner, give, get, givePicks, getPicks]); // eslint-disable-line react-hooks/exhaustive-deps
  const interested = !empty && errors.length === 0 && aiAccepts(game, partner, trade);
  const gain = !empty ? tradeGain(game, partner, trade) : 0;

  const toggle = (list: number[], set: (v: number[]) => void, id: number) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const togglePick = (list: string[], set: (v: string[]) => void, id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  if (!tradesOpen(game)) return <p className="muted">Los intercambios están cerrados (después de la fecha límite y hasta el fin de los playoffs, y durante el draft).</p>;

  const side = (teamId: number, selected: number[], setSel: (v: number[]) => void, picks: string[], setPicks: (v: string[]) => void) => {
    const players = game.league.players.filter((p) => p.teamId === teamId && !p.retired && !p.contract?.twoWay).sort((a, b) => playerOvr(b) - playerOvr(a));
    const ownPicks = game.picks.filter((p) => p.ownerId === teamId).sort((a, b) => a.season - b.season || a.round - b.round);
    const total = players.filter((p) => selected.includes(p.id)).reduce((a, p) => a + salaryIn(p, game.league.season), 0);
    return (
      <section className="card">
        <div className="row-between">
          <h3 className="team-cell"><Logo abbrev={abbrev(game, teamId)} size={22} /> {teamId === game.userTeamId ? "Entregas" : `Recibes de ${abbrev(game, teamId)}`}</h3>
          <small>{money(total)}</small>
        </div>
        <ul className="list compact">
          {players.map((p) => (
            <li key={p.id} style={rowTint(game, teamId)} className={`player-row with-pos selectable${selected.includes(p.id) ? " selected" : ""}`} onClick={() => toggle(selected, setSel, p.id)}>
              <span className="pos-block">{p.pos}</span>
              <span className={ovrClass(playerOvr(p))}>{show(playerOvr(p))}</span>
              <span className="player-main">
                <strong>{p.name}</strong>
                <small>{age(game, p)} años · {money(salaryIn(p, game.league.season))}</small>
              </span>
              <span>{selected.includes(p.id) ? "✔" : ""}</span>
            </li>
          ))}
        </ul>
        <div className="chips wrap">
          {ownPicks.map((pk) => {
            const id = pickId(pk);
            return (
              <button key={id} className={`chip${picks.includes(id) ? " active" : ""}`} onClick={() => togglePick(picks, setPicks, id)}>
                {pk.season} {pk.round === 1 ? "1.ª" : "2.ª"}{pk.originalTeamId !== teamId ? ` (${abbrev(game, pk.originalTeamId)})` : ""}
              </button>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div className="stack">
      <label className="field">
        Equipo
        <select
          value={partner}
          onChange={(e) => {
            setPartner(Number(e.target.value));
            setGet([]);
            setGetPicks([]);
          }}
        >
          {others.map((t) => <option key={t.id} value={t.id}>{t.city} {t.name}</option>)}
        </select>
      </label>
      <p className="muted small">{abbrev(game, partner)} {STRATEGY[teamStrategy(game.league, partner)]}: {teamStrategy(game.league, partner) === "rebuilding" ? "valora juventud y selecciones" : teamStrategy(game.league, partner) === "contender" ? "valora el nivel actual" : "busca equilibrio"}.</p>

      <div className={`verdict ${empty ? "" : errors.length ? "bad" : interested ? "good" : gain > -3 ? "close" : "bad"}`}>
        {empty
          ? "Elige jugadores o selecciones de ambos lados."
          : errors.length
            ? errors.join(" ")
            : interested
              ? `${abbrev(game, partner)} aceptaría este cambio.`
              : gain > -3
                ? `${abbrev(game, partner)} lo está pensando: le falta un poco.`
                : `${abbrev(game, partner)} no tiene interés.`}
      </div>
      <button
        className="btn primary"
        disabled={empty || errors.length > 0}
        onClick={() => {
          const res = proposeTrade(game, trade);
          toast(res.message);
          if (res.ok) {
            setGive([]);
            setGet([]);
            setGivePicks([]);
            setGetPicks([]);
          }
          update();
        }}
      >
        Proponer
      </button>

      {side(partner, get, setGet, getPicks, setGetPicks)}
      {side(game.userTeamId, give, setGive, givePicks, setGivePicks)}
    </div>
  );
}

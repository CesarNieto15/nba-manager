import { useState } from "react";
import { askFor, freeAgents } from "../../engine/freeAgency.js";
import { playerOvr } from "../../engine/ratings.js";
import { describeSide, respondToOffer } from "../../engine/trade.js";
import type { Position } from "../../engine/types.js";
import { Tabs, useGame } from "../App.js";
import { TradeBuilder } from "./Trade.js";
import { date, money, team } from "../format.js";
import { Logo } from "../Logo.js";
import { PlayerRow } from "./Roster.js";

export type MarketTab = "libres" | "cambio" | "ofertas";

export function Market(props: { tab: MarketTab; setTab: (t: MarketTab) => void; partner?: number; give?: number[]; get?: number[] }) {
  const { game } = useGame();
  const pending = game.tradeOffers.filter((o) => o.status === "pending").length;
  return (
    <div className="stack">
      <Tabs
        value={props.tab}
        onChange={props.setTab}
        items={[["libres", "Agentes libres"], ["cambio", "Proponer cambio"], ["ofertas", `Ofertas${pending ? ` (${pending})` : ""}`]]}
      />
      {props.tab === "libres" && <FreeAgents />}
      {props.tab === "cambio" && <TradeBuilder key={`${props.partner}-${props.give?.join()}-${props.get?.join()}`} partner={props.partner} give={props.give} get={props.get} />}
      {props.tab === "ofertas" && <Offers />}
    </div>
  );
}

function FreeAgents() {
  const { game } = useGame();
  const [pos, setPos] = useState<Position | "all">("all");
  const list = freeAgents(game)
    .filter((p) => pos === "all" || p.pos === pos)
    .sort((a, b) => playerOvr(b) - playerOvr(a))
    .slice(0, 60);
  const myOffers = game.faOffers.filter((o) => o.teamId === game.userTeamId);
  return (
    <>
      <div className="chips">
        {(["all", "PG", "SG", "SF", "PF", "C"] as const).map((k) => (
          <button key={k} className={`chip${pos === k ? " active" : ""}`} onClick={() => setPos(k)}>{k === "all" ? "Todos" : k}</button>
        ))}
      </div>
      {myOffers.length > 0 && (
        <p className="muted small">Tienes {myOffers.length} oferta(s) pendiente(s). Los jugadores responden al simular días.</p>
      )}
      <p className="muted small">Toca un jugador para ver su ficha y hacerle una oferta.</p>
      <ul className="list">
        {list.map((p) => {
          const ask = askFor(game, p);
          const offered = myOffers.some((o) => o.playerId === p.id);
          return <PlayerRow key={p.id} p={p} extra={<small>{offered ? "✔ ofertado" : `pide ${money(ask.salary)}`}</small>} />;
        })}
      </ul>
    </>
  );
}

function Offers() {
  const { game, update, toast } = useGame();
  const offers = [...game.tradeOffers].reverse();
  if (!offers.length) return <p className="muted">Todavía no te han llegado ofertas. Los otros equipos te escriben de vez en cuando mientras el mercado de cambios está abierto.</p>;
  const statusText = { pending: "Pendiente", accepted: "Aceptada", rejected: "Rechazada", expired: "Vencida" };
  return (
    <ul className="list">
      {offers.map((o) => {
        const theirs = o.trade.sides.find((s) => s.teamId === o.fromTeamId)!;
        const mine = o.trade.sides.find((s) => s.teamId === game.userTeamId)!;
        const t = team(game, o.fromTeamId)!;
        return (
          <li key={o.id} className="card offer">
            <div className="row-between">
              <strong className="team-cell"><Logo abbrev={t.abbrev} size={24} /> {t.city} {t.name}</strong>
              <small className="muted">{date(o.date)} · {statusText[o.status]}</small>
            </div>
            <p><span className="muted">Recibes:</span> {describeSide(game, theirs)}</p>
            <p><span className="muted">Entregas:</span> {describeSide(game, mine)}</p>
            {o.status === "pending" && (
              <div className="button-grid">
                <button className="btn primary" onClick={() => { toast(respondToOffer(game, o.id, true).message); update(); }}>Aceptar</button>
                <button className="btn" onClick={() => { toast(respondToOffer(game, o.id, false).message); update(); }}>Rechazar</button>
              </div>
            )}
            {o.status === "pending" && <small className="muted">Vence el {date(o.expires)}.</small>}
          </li>
        );
      })}
    </ul>
  );
}

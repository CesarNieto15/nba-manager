import { addDays, keyDates } from "../../engine/calendar.js";
import { luxuryTax } from "../../engine/cap.js";
import { expiring } from "../../engine/game.js";
import { standings } from "../../engine/season.js";
import { capFor, teamPayroll } from "../../engine/state.js";
import { useGame } from "../App.js";
import { Logo } from "../Logo.js";
import { abbrev, date, money, seasonLabel } from "../format.js";

export function Dashboard() {
  const { game, go } = useGame();
  const me = game.userTeamId;
  const team = game.league.teams.find((t) => t.id === me)!;
  const rec = game.season.records[me]!;
  const table = standings(game.league, game.season, team.conf);
  const rank = table.findIndex((r) => r.teamId === me) + 1;
  const inSeason = game.phase === "regular" || game.phase === "playin" || game.phase === "playoffs";
  const start = keyDates(game.league.season).seasonStart;

  const upcoming = inSeason
    ? game.season.schedule.filter((g) => g.day >= game.season.day && (g.home === me || g.away === me)).slice(0, 5)
    : [];
  const recent = game.season.games.filter((g) => g.home === me || g.away === me).slice(-5).reverse();

  const cta: { text: string; action: () => void }[] = [];
  const draftTurn = game.phase === "draft" && game.draft?.slots.find((s) => s.playerId === undefined)?.ownerId === me;
  if (draftTurn) cta.push({ text: "Te toca elegir en el draft", action: () => go({ name: "draft" }) });
  if (game.phase === "resign" && expiring(game, me).length) cta.push({ text: `Tienes ${expiring(game, me).length} contratos por renovar`, action: () => go({ name: "roster", tab: "renovar" }) });
  if (game.phase === "freeAgency" || game.phase === "preseason") cta.push({ text: "El mercado de agentes libres está abierto", action: () => go({ name: "market", tab: "libres" }) });
  const pendingOffers = game.tradeOffers.filter((o) => o.status === "pending").length;
  if (pendingOffers) cta.push({ text: `Tienes ${pendingOffers} oferta(s) de intercambio`, action: () => go({ name: "market", tab: "ofertas" }) });

  return (
    <div className="stack">
      {cta.map((c) => (
        <button key={c.text} className="cta" onClick={c.action}>{c.text} ›</button>
      ))}

      <section className="card team-hero">
        <Logo abbrev={team.abbrev} size={64} />
        <div className="grow">
          <h2>{seasonLabel(game.league.season)}</h2>
          <p className="big-number">{rec.w}-{rec.l}</p>
          <p className="muted">{rank}.º en el {team.conf === "East" ? "Este" : "Oeste"} · dif. {((rec.pf - rec.pa) / Math.max(1, rec.w + rec.l)).toFixed(1)} por partido</p>
        </div>
        <button className="btn" onClick={() => go({ name: "league" })}>Ver tabla</button>
      </section>

      {upcoming.length > 0 && (
        <section className="card">
          <h3>Próximos partidos</h3>
          <ul className="mini-list">
            {upcoming.map((g, i) => (
              <li key={i}>
                <span>{date(addDays(start, g.day))}</span>
                <span className="team-cell">{g.home === me ? "vs" : "en"} <Logo abbrev={abbrev(game, g.home === me ? g.away : g.home)} size={20} /> {abbrev(game, g.home === me ? g.away : g.home)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {recent.length > 0 && (
        <section className="card">
          <h3>Últimos resultados</h3>
          <ul className="mini-list">
            {recent.map((g, i) => {
              const home = g.home === me;
              const mine = home ? g.homePts : g.awayPts;
              const theirs = home ? g.awayPts : g.homePts;
              return (
                <li key={i}>
                  <span className={mine > theirs ? "win" : "loss"}>{mine > theirs ? "G" : "P"}</span>
                  <span className="team-cell">{home ? "vs" : "en"} <Logo abbrev={abbrev(game, home ? g.away : g.home)} size={20} /> {abbrev(game, home ? g.away : g.home)}</span>
                  <span>{mine}-{theirs}{g.overtimes ? ` (${g.overtimes}OT)` : ""}{g.playoffs ? " · PO" : ""}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <PayrollCard />

      <section className="card">
        <div className="row-between">
          <h3>Mensajes</h3>
          <button className="link" onClick={() => go({ name: "inbox" })}>Ver todos ›</button>
        </div>
        <ul className="mini-list">
          {[...game.inbox].reverse().slice(0, 3).map((m) => (
            <li key={m.id} className={m.read ? "" : "unread"}>
              <span>{m.title}</span>
              <small className="muted">{date(m.date)}</small>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h3>Accesos</h3>
        <div className="button-grid">
          <button className="btn" onClick={() => go({ name: "draft" })}>Draft</button>
          <button className="btn" onClick={() => go({ name: "finances" })}>Finanzas</button>
          <button className="btn" onClick={() => go({ name: "trade" })}>Proponer cambio</button>
          <button className="btn" onClick={() => go({ name: "league", tab: "historial" })}>Historial</button>
        </div>
      </section>
    </div>
  );
}

export function PayrollCard() {
  const { game, go } = useGame();
  const cap = capFor(game);
  const pr = teamPayroll(game, game.userTeamId);
  const max = cap.apron2 * 1.12;
  const pos = (x: number) => `${Math.min(100, (x / max) * 100)}%`;
  const tax = luxuryTax(cap, pr.total);
  return (
    <section className="card" onClick={() => go({ name: "finances" })}>
      <div className="row-between">
        <h3>Nómina</h3>
        <strong>{money(pr.total)}</strong>
      </div>
      <div className="cap-bar">
        <div className="cap-fill" style={{ width: pos(pr.total) }} />
        {[
          { v: cap.cap, l: "Tope" },
          { v: cap.tax, l: "Imp." },
          { v: cap.apron1, l: "A1" },
          { v: cap.apron2, l: "A2" },
        ].map((m) => (
          <div key={m.l} className="cap-mark" style={{ left: pos(m.v) }}>
            <span>{m.l}</span>
          </div>
        ))}
      </div>
      <p className="muted small">
        {pr.standardCount} jugadores + {pr.twoWayCount} two-way · tope {money(cap.cap)}
        {pr.total < cap.cap ? ` · espacio ${money(cap.cap - pr.total)}` : ""}
        {tax > 0 ? ` · impuesto estimado ${money(tax)}` : ""}
      </p>
    </section>
  );
}

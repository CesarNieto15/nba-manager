import { addDays, keyDates } from "../../engine/calendar.js";
import { luxuryTax } from "../../engine/cap.js";
import { expiring } from "../../engine/game.js";
import { standings } from "../../engine/season.js";
import { capFor, teamPayroll } from "../../engine/state.js";
import { useGame } from "../App.js";
import { Court } from "../Court.js";
import { BigRecord, Grade } from "../Record.js";
import { Logo } from "../Logo.js";
import { NewsList, OwnerCard } from "./Legacy.js";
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
  if (draftTurn) cta.push({ text: "Te toca elegir en el draft", action: () => go({ name: "league", tab: "draft" }) });
  if (game.phase === "resign" && expiring(game, me).length) cta.push({ text: `Tienes ${expiring(game, me).length} contratos por renovar`, action: () => go({ name: "team", tab: "renovar" }) });
  if (game.phase === "freeAgency" || game.phase === "preseason") cta.push({ text: "El mercado de agentes libres está abierto", action: () => go({ name: "market", tab: "libres" }) });
  const pendingOffers = game.tradeOffers.filter((o) => o.status === "pending").length;
  if (pendingOffers) cta.push({ text: `Tienes ${pendingOffers} oferta(s) de intercambio`, action: () => go({ name: "market", tab: "ofertas" }) });

  return (
    <div className="stack">
      {cta.map((c) => (
        <button key={c.text} className="cta" onClick={c.action}>{c.text} ›</button>
      ))}

      <section className="card scoreboard" onClick={() => go({ name: "league", tab: "tabla" })}>
        <Logo abbrev={team.abbrev} size={44} />
        <h2>Temporada {seasonLabel(game.league.season)}</h2>
        <BigRecord w={rec.w} l={rec.l} />
        <div className="scoreboard-foot">
          <Grade w={rec.w} l={rec.l} />
          <span className="muted">
            {rank}.º en el {team.conf === "East" ? "Este" : "Oeste"} · dif. {((rec.pf - rec.pa) / Math.max(1, rec.w + rec.l)).toFixed(1)}
          </span>
        </div>
      </section>

      <SeasonGuide />

      <Court game={game} teamId={me} onPick={(p) => go({ name: "player", id: p.id })} />

      <OwnerCard />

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
          <h3>Noticias de la liga</h3>
          <button className="link" onClick={() => go({ name: "league", tab: "noticias" })}>Ver todas ›</button>
        </div>
        <NewsList limit={4} />
      </section>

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
    <section className="card" onClick={() => go({ name: "team", tab: "finanzas" })}>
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

const STEPS = [
  { label: "Temporada regular", when: "20 oct" },
  { label: "Fecha límite de cambios", when: "5 feb" },
  { label: "Play-in y playoffs", when: "abr-jun" },
  { label: "Draft", when: "25 jun" },
  { label: "Renovaciones", when: "hasta 30 jun" },
  { label: "Agencia libre", when: "1 jul" },
  { label: "Pretemporada", when: "1 oct" },
];

/** Guía del año: en qué parte vas y qué conviene hacer ahora. */
function SeasonGuide() {
  const { game, go } = useGame();
  const beforeDeadline = game.date < keyDates(game.league.season).tradeDeadline;
  let step = 0;
  let tip = "";
  let actions: { label: string; run: () => void }[] = [];
  switch (game.phase) {
    case "regular":
      step = beforeDeadline ? 0 : 1;
      tip = beforeDeadline
        ? "Ajusta la rotación, revisa las ofertas y busca cambios antes de la fecha límite."
        : "Ya no se puede hacer cambios. Puedes fichar agentes libres y renovar a quienes terminan contrato.";
      actions = beforeDeadline
        ? [{ label: "Rotación", run: () => go({ name: "team", tab: "rotacion" }) }, { label: "Proponer cambio", run: () => go({ name: "market", tab: "cambio" }) }]
        : [{ label: "Contratos", run: () => go({ name: "team", tab: "renovar" }) }, { label: "Agentes libres", run: () => go({ name: "market", tab: "libres" }) }];
      break;
    case "playin":
    case "playoffs":
      step = 2;
      tip = "Ahora solo se simula. Sigue la llave de playoffs.";
      actions = [{ label: "Ver playoffs", run: () => go({ name: "league", tab: "playoffs" }) }];
      break;
    case "offseason":
    case "draft":
      step = 3;
      tip = game.phase === "draft" ? "Elige a tu jugador cuando sea tu turno." : "Revisa los prospectos y el orden del draft. Ya se puede hacer cambios.";
      actions = [{ label: "Ir al draft", run: () => go({ name: "league", tab: "draft" }) }];
      break;
    case "resign":
      step = 4;
      tip = "Renueva a los jugadores que quieras conservar y decide las opciones de equipo antes del 1 de julio.";
      actions = [{ label: "Contratos", run: () => go({ name: "team", tab: "renovar" }) }];
      break;
    case "freeAgency":
      step = 5;
      tip = "Haz ofertas a los agentes libres: responden a medida que simulas días.";
      actions = [{ label: "Agentes libres", run: () => go({ name: "market", tab: "libres" }) }, { label: "Finanzas", run: () => go({ name: "team", tab: "finanzas" }) }];
      break;
    case "preseason":
      step = 6;
      tip = "Deja la plantilla entre 13 y 15 jugadores y ordena la rotación.";
      actions = [{ label: "Plantilla", run: () => go({ name: "team", tab: "plantilla" }) }, { label: "Rotación", run: () => go({ name: "team", tab: "rotacion" }) }];
      break;
  }
  return (
    <section className="card guide">
      <div className="row-between">
        <h3>Qué hacer ahora</h3>
        <small className="muted">Etapa {step + 1} de {STEPS.length}</small>
      </div>
      <div className="steps" role="img" aria-label={`Etapa ${step + 1} de ${STEPS.length}: ${STEPS[step]!.label}`}>
        {STEPS.map((x, i) => (
          <span key={x.label} className={i === step ? "now" : i < step ? "done" : ""} />
        ))}
      </div>
      <p className="muted small">
        {STEPS[step]!.label} · después: {STEPS[(step + 1) % STEPS.length]!.label} ({STEPS[(step + 1) % STEPS.length]!.when})
      </p>
      <p>{tip}</p>
      <div className="button-grid">
        {actions.map((a) => (
          <button key={a.label} className="btn" onClick={a.run}>{a.label}</button>
        ))}
      </div>
    </section>
  );
}

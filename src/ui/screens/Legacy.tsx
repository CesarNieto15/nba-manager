import { useState } from "react";
import { AWARD_NAMES, careerTotals, legacyScore, HOF_THRESHOLD, takeJob, type NewsItem } from "../../engine/legacy.js";
import { teamStrength } from "../../engine/value.js";
import type { AwardKind, Player } from "../../engine/types.js";
import { useGame } from "../App.js";
import { Logo } from "../Logo.js";
import { abbrev, date, seasonLabel, team } from "../format.js";

const NEWS_ICON: Record<NewsItem["kind"], string> = {
  trade: "🔁", signing: "✍", injury: "🩹", streak: "🔥", award: "🏅", retire: "👋", champion: "🏆", draft: "🎓", owner: "💼", record: "📈",
};

export function NewsList({ limit, onlyMine = false }: { limit?: number; onlyMine?: boolean }) {
  const { game } = useGame();
  let items = [...(game.news ?? [])].reverse();
  if (onlyMine) items = items.filter((n) => n.teamIds.includes(game.userTeamId));
  if (limit) items = items.slice(0, limit);
  if (!items.length) return <p className="muted small">Todavía no hay noticias.</p>;
  return (
    <ul className="news">
      {items.map((n) => (
        <li key={n.id}>
          <span className="news-icon">{NEWS_ICON[n.kind]}</span>
          <div>
            <p>{n.text}</p>
            <small className="muted">{date(n.date)}</small>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function NewsScreen() {
  const [mine, setMine] = useState(false);
  return (
    <section className="card">
      <label className="check">
        <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Solo mi equipo
      </label>
      <NewsList onlyMine={mine} />
    </section>
  );
}

function PlayerLink({ id }: { id?: number }) {
  const { game, go } = useGame();
  const p = game.league.players.find((x) => x.id === id);
  if (!p) return <span className="muted">—</span>;
  return (
    <button className="link" onClick={() => go({ name: "player", id: p.id })}>
      {p.name} <small className="muted">{p.retired ? "retirado" : p.teamId === null ? "libre" : abbrev(game, p.teamId)}</small>
    </button>
  );
}

export function AwardsScreen() {
  const { game } = useGame();
  const list = [...(game.awards ?? [])].sort((a, b) => b.season - a.season);
  if (!list.length) return <p className="muted">Los premios se entregan al terminar la temporada regular.</p>;
  return (
    <>
      {list.map((a) => (
        <section key={a.season} className="card">
          <h3>{seasonLabel(a.season)}</h3>
          <table className="table awards">
            <tbody>
              <tr><td>MVP</td><td><PlayerLink id={a.mvp} /></td></tr>
              {a.finalsMvp !== undefined && <tr><td>MVP Finales</td><td><PlayerLink id={a.finalsMvp} /></td></tr>}
              <tr><td>Defensor</td><td><PlayerLink id={a.dpoy} /></td></tr>
              <tr><td>Novato</td><td><PlayerLink id={a.roy} /></td></tr>
              <tr><td>Sexto hombre</td><td><PlayerLink id={a.sixth} /></td></tr>
              <tr><td>Progreso</td><td><PlayerLink id={a.mip} /></td></tr>
            </tbody>
          </table>
          {a.allNba.map((ids, i) => (
            <details key={i} open={i === 0}>
              <summary>{i + 1}.{i === 0 ? "er" : i === 1 ? "º" : "er"} equipo All-NBA</summary>
              <ul className="plain">{ids.map((id) => <li key={id}><PlayerLink id={id} /></li>)}</ul>
            </details>
          ))}
        </section>
      ))}
    </>
  );
}

type RecordRow = { p: Player; v: number; season?: number };

export function LegendsScreen() {
  const { game, go } = useGame();
  const players = game.league.players;
  const hof = players.filter((p) => p.hof !== undefined).sort((a, b) => b.hof! - a.hof! || legacyScore(b) - legacyScore(a));
  const active = players.filter((p) => !p.retired && p.hof === undefined && p.prospect === undefined);
  const candidates = active.map((p) => ({ p, v: legacyScore(p) })).sort((a, b) => b.v - a.v).slice(0, 5);

  const career = (key: "pts" | "reb" | "ast" | "titles"): RecordRow[] =>
    players
      .map((p) => {
        const c = careerTotals(p);
        const v = key === "reb" ? c.orb + c.drb : key === "titles" ? (p.awards ?? []).filter((a) => a.kind === "champion").length : c[key];
        return { p, v };
      })
      .sort((a, b) => b.v - a.v)
      .slice(0, 5);

  const single = (f: (s: Player["stats"][number]) => number): RecordRow[] => {
    const rows: RecordRow[] = [];
    for (const p of players) for (const [season, s] of Object.entries(p.stats)) if (s.gp >= 58) rows.push({ p, v: f(s) / s.gp, season: Number(season) });
    return rows.sort((a, b) => b.v - a.v).slice(0, 5);
  };

  const Table = ({ title, rows, fmt }: { title: string; rows: RecordRow[]; fmt: (v: number) => string }) => (
    <section className="card">
      <h3>{title}</h3>
      <ul className="mini-list">
        {rows.map((r) => (
          <li key={`${r.p.id}-${r.season ?? ""}`}>
            <button className="link" onClick={() => go({ name: "player", id: r.p.id })}>{r.p.name}</button>
            <small className="muted">{r.season ? seasonLabel(r.season) : r.p.retired ? "retirado" : abbrev(game, r.p.teamId)}</small>
            <strong>{fmt(r.v)}</strong>
          </li>
        ))}
      </ul>
    </section>
  );
  const int = (v: number) => Math.round(v).toLocaleString("es-CL");
  const dec = (v: number) => v.toFixed(1);

  return (
    <>
      <section className="card">
        <h3>Salón de la fama</h3>
        {hof.length === 0 ? (
          <p className="muted small">Entran los jugadores que se retiran con una gran carrera (estadísticas, premios y títulos).</p>
        ) : (
          <ul className="plain">
            {hof.map((p) => (
              <li key={p.id}>
                <button className="link" onClick={() => go({ name: "player", id: p.id })}>🏛 {p.name}</button> <small className="muted">clase {p.hof}</small>
              </li>
            ))}
          </ul>
        )}
        <p className="muted small">Camino al salón (activos): {candidates.map((c) => `${c.p.name} ${Math.min(100, Math.round((c.v / HOF_THRESHOLD) * 100))}%`).join(" · ")}</p>
      </section>
      <p className="muted small">Récords desde 2003-04, con los jugadores de esta partida.</p>
      <Table title="Puntos en la carrera" rows={career("pts")} fmt={int} />
      <Table title="Rebotes en la carrera" rows={career("reb")} fmt={int} />
      <Table title="Asistencias en la carrera" rows={career("ast")} fmt={int} />
      <Table title="Más títulos (en la partida)" rows={career("titles")} fmt={int} />
      <Table title="Puntos por partido en una temporada" rows={single((s) => s.pts)} fmt={dec} />
      <Table title="Rebotes por partido en una temporada" rows={single((s) => s.orb + s.drb)} fmt={dec} />
      <Table title="Asistencias por partido en una temporada" rows={single((s) => s.ast)} fmt={dec} />
    </>
  );
}

const BADGE_ORDER: AwardKind[] = ["champion", "mvp", "finalsMvp", "dpoy", "roy", "sixth", "mip", "allNba1", "allNba2", "allNba3"];

export function AwardBadges({ p }: { p: Player }) {
  const counts = new Map<AwardKind, number[]>();
  for (const a of p.awards ?? []) counts.set(a.kind, [...(counts.get(a.kind) ?? []), a.season]);
  if (!counts.size && p.hof === undefined) return null;
  return (
    <div className="badges">
      {p.hof !== undefined && <span className="badge gold">🏛 Salón de la fama {p.hof}</span>}
      {BADGE_ORDER.filter((k) => counts.has(k)).map((k) => (
        <span key={k} className={`badge${k === "champion" || k === "mvp" ? " gold" : ""}`} title={counts.get(k)!.map(seasonLabel).join(", ")}>
          {counts.get(k)!.length > 1 ? `${counts.get(k)!.length}× ` : ""}{AWARD_NAMES[k]}
        </span>
      ))}
    </div>
  );
}

export function OwnerCard() {
  const { game } = useGame();
  const o = game.owner;
  if (!o) return null;
  const color = o.patience >= 60 ? "var(--good, #2e7d32)" : o.patience >= 30 ? "#e0a400" : "#c62828";
  const last = o.log[o.log.length - 1];
  return (
    <section className="card">
      <h3>El dueño</h3>
      <p><strong>Objetivo {seasonLabel(o.goal.season)}:</strong> {o.goal.text}</p>
      <div className="meter"><div style={{ width: `${o.patience}%`, background: color }} /></div>
      <p className="muted small">
        Paciencia {o.patience}/100. Si llega a 0, te despide.
        {last ? ` Última temporada: ${last.met ? "cumpliste" : "no cumpliste"} (${last.change > 0 ? "+" : ""}${last.change}).` : ""}
      </p>
    </section>
  );
}

export function FiredScreen() {
  const { game, update, quit, go } = useGame();
  const offers = game.owner?.fired?.offers ?? [];
  const ranking = game.league.teams.map((t) => ({ id: t.id, s: teamStrength(game.league, t.id) })).sort((a, b) => b.s - a.s).map((x) => x.id);
  return (
    <div className="stack">
      <section className="card">
        <h2>Estás despedido</h2>
        <p>El dueño de {team(game, game.userTeamId)?.city} {team(game, game.userTeamId)?.name} perdió la paciencia. Estos equipos te ofrecen trabajo:</p>
      </section>
      {offers.map((id) => {
        const t = team(game, id)!;
        return (
          <button
            key={id}
            className="card team-offer"
            onClick={() => {
              takeJob(game, id);
              update();
              go({ name: "panel" });
            }}
          >
            <Logo abbrev={t.abbrev} size={48} />
            <div>
              <strong>{t.city} {t.name}</strong>
              <small className="muted">Plantilla n.º {ranking.indexOf(id) + 1} de 30</small>
            </div>
          </button>
        );
      })}
      <button className="btn" onClick={quit}>Terminar y volver al menú</button>
    </div>
  );
}

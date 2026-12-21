import { useState } from "react";
import { addDays, keyDates } from "../../engine/calendar.js";
import { standings } from "../../engine/season.js";
import type { StatLine } from "../../engine/types.js";
import { Tabs, useGame } from "../App.js";
import { DraftScreen } from "./Draft.js";
import { AwardsScreen, LegendsScreen, NewsScreen } from "./Legacy.js";
import { Logo } from "../Logo.js";
import { abbrev, date, seasonLabel, shortName, team } from "../format.js";

export type LeagueTab = "tabla" | "playoffs" | "resultados" | "lideres" | "noticias" | "premios" | "leyendas" | "draft" | "historial";

export function LeagueScreen({ tab, setTab }: { tab: LeagueTab; setTab: (t: LeagueTab) => void }) {
  const { game } = useGame();
  return (
    <div className="stack">
      <Tabs
        value={tab}
        onChange={setTab}
        items={[["tabla", "Tabla"], ["playoffs", "Playoffs"], ["resultados", "Resultados"], ["lideres", "Líderes"], ["noticias", "Noticias"], ["premios", "Premios"], ["leyendas", "Leyendas"], ["draft", game.phase === "draft" ? "Draft •" : "Draft"], ["historial", "Historial"]]}
      />
      {tab === "draft" && <DraftScreen />}
      {tab === "tabla" && <Standings />}
      {tab === "playoffs" && <Playoffs />}
      {tab === "resultados" && <Results />}
      {tab === "lideres" && <Leaders />}
      {tab === "historial" && <History />}
      {tab === "noticias" && <NewsScreen />}
      {tab === "premios" && <AwardsScreen />}
      {tab === "leyendas" && <LegendsScreen />}
    </div>
  );
}

function Standings() {
  const { game } = useGame();
  return (
    <>
      {(["East", "West"] as const).map((conf) => {
        const rows = standings(game.league, game.season, conf);
        const leader = rows[0]!;
        return (
          <section key={conf} className="card">
            <h3>{conf === "East" ? "Conferencia Este" : "Conferencia Oeste"}</h3>
            <table className="table standings">
              <thead>
                <tr><th>#</th><th>Equipo</th><th>G</th><th>P</th><th>%</th><th>DIF</th><th>Local</th></tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const gb = (leader.w - r.w + (r.l - leader.l)) / 2;
                  return (
                    <tr key={r.teamId} className={`${r.teamId === game.userTeamId ? "me" : ""} ${i === 5 || i === 9 ? "cut" : ""}`}>
                      <td>{i + 1}</td>
                      <td><span className="team-cell"><Logo abbrev={abbrev(game, r.teamId)} size={20} /> {team(game, r.teamId)!.name}</span></td>
                      <td>{r.w}</td>
                      <td>{r.l}</td>
                      <td>{r.w + r.l ? (r.l === 0 ? "1.000" : (r.w / (r.w + r.l)).toFixed(3).slice(1)) : "-"}</td>
                      <td>{gb === 0 ? "-" : gb.toFixed(1)}</td>
                      <td>{r.homeW}-{r.homeL}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="muted small">1-6 a playoffs directo · 7-10 al play-in.</p>
          </section>
        );
      })}
    </>
  );
}

function Playoffs() {
  const { game } = useGame();
  const s = game.season;
  if (!s.playIn && !s.series.length) return <p className="muted">Los playoffs empiezan al terminar la temporada regular.</p>;
  const roundNames = ["Primera ronda", "Semifinales de conferencia", "Finales de conferencia", "Finales NBA"];
  return (
    <>
      {s.playIn && (
        <section className="card">
          <h3>Play-in</h3>
          <ul className="mini-list">
            {s.playIn.map((g, i) => (
              <li key={i}>
                <span>{g.kind === "7v8" ? "7.º vs 8.º" : g.kind === "9v10" ? "9.º vs 10.º" : "Por el 8.º"}</span>
                <span>{abbrev(game, g.home)} vs {abbrev(game, g.away)}</span>
                <span>{g.winner ? `gana ${abbrev(game, g.winner)}` : "pendiente"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {[0, 1, 2, 3].map((round) => {
        const series = s.series.filter((x) => x.round === round);
        if (!series.length) return null;
        return (
          <section key={round} className="card">
            <h3>{roundNames[round]}</h3>
            <ul className="mini-list">
              {series.map((x, i) => (
                <li key={i} className={x.high === game.userTeamId || x.low === game.userTeamId ? "me" : ""}>
                  <span>{x.conf === "Finals" ? "" : x.conf === "East" ? "Este" : "Oeste"}</span>
                  <span className="team-cell"><Logo abbrev={abbrev(game, x.high)} size={20} /> {abbrev(game, x.high)} {x.highWins} - {x.lowWins} {abbrev(game, x.low)} <Logo abbrev={abbrev(game, x.low)} size={20} /></span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {s.champion && <p className="champion"><Logo abbrev={abbrev(game, s.champion)} size={48} /><br />🏆 Campeón: {team(game, s.champion)!.city} {team(game, s.champion)!.name}</p>}
    </>
  );
}

function Results() {
  const { game } = useGame();
  const [onlyMine, setOnlyMine] = useState(true);
  const start = keyDates(game.league.season).seasonStart;
  const games = game.season.games.filter((g) => !onlyMine || g.home === game.userTeamId || g.away === game.userTeamId).slice(-60).reverse();
  return (
    <section className="card">
      <div className="chips">
        <button className={`chip${onlyMine ? " active" : ""}`} onClick={() => setOnlyMine(true)}>Mi equipo</button>
        <button className={`chip${!onlyMine ? " active" : ""}`} onClick={() => setOnlyMine(false)}>Toda la liga</button>
      </div>
      {games.length === 0 ? (
        <p className="muted">Todavía no hay partidos jugados.</p>
      ) : (
        <ul className="mini-list">
          {games.map((g, i) => (
            <li key={i}>
              <small className="muted">{date(addDays(start, g.day))}</small>
              <span>{abbrev(game, g.away)} {g.awayPts} @ {abbrev(game, g.home)} {g.homePts}{g.overtimes ? ` (${g.overtimes}OT)` : ""}</span>
              <small>{g.playoffs ? "Playoffs" : ""}</small>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const CATEGORIES: [string, (s: StatLine) => number][] = [
  ["Puntos", (s) => s.pts],
  ["Rebotes", (s) => s.orb + s.drb],
  ["Asistencias", (s) => s.ast],
  ["Robos", (s) => s.stl],
  ["Tapones", (s) => s.blk],
  ["Triples", (s) => s.tpm],
];

function Leaders() {
  const { game, go } = useGame();
  const [cat, setCat] = useState(0);
  const season = game.league.season;
  const maxGp = Math.max(1, ...game.league.players.map((p) => p.stats[season]?.gp ?? 0));
  const qualified = game.league.players.filter((p) => (p.stats[season]?.gp ?? 0) >= maxGp * 0.6);
  if (!qualified.length) return <p className="muted">Todavía no hay estadísticas esta temporada.</p>;
  const [label, f] = CATEGORIES[cat]!;
  const top = qualified
    .map((p) => ({ p, v: f(p.stats[season]!) / p.stats[season]!.gp }))
    .sort((a, b) => b.v - a.v)
    .slice(0, 15);
  return (
    <>
      <div className="chips">
        {CATEGORIES.map(([name], i) => (
          <button key={name} className={`chip${i === cat ? " active" : ""}`} onClick={() => setCat(i)}>{name}</button>
        ))}
      </div>
      <section className="card">
        <h3>{label} por partido</h3>
        <div className="podium">
          {[1, 0, 2].map((i) => {
            const row = top[i];
            if (!row) return <span key={i} />;
            return (
              <button key={i} className={`p${i + 1}`} onClick={() => go({ name: "player", id: row.p.id })}>
                <Logo abbrev={abbrev(game, row.p.teamId)} size={i === 0 ? 52 : 40} />
                <strong>{shortName(row.p.name)}</strong>
                <small>{i + 1}.º</small>
                <span className="step">{row.v.toFixed(1)}</span>
              </button>
            );
          })}
        </div>
        <ul className="mini-list">
          {top.slice(3).map(({ p, v }, i) => (
            <li key={p.id} onClick={() => go({ name: "player", id: p.id })} className={p.teamId === game.userTeamId ? "me" : ""}>
              <span className="grow">{i + 4}. {p.name}</span>
              <small className="muted">{abbrev(game, p.teamId)}</small>
              <strong>{v.toFixed(1)}</strong>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function History() {
  const { game } = useGame();
  if (!game.history.length) return <p className="muted">Aquí aparecerán los campeones y tus resultados de cada temporada.</p>;
  return (
    <section className="card">
      <table className="table">
        <thead>
          <tr><th>Temp.</th><th>Campeón</th><th>Tu equipo</th></tr>
        </thead>
        <tbody>
          {[...game.history].reverse().map((h) => (
            <tr key={h.season}>
              <td>{seasonLabel(h.season)}</td>
              <td>{team(game, h.champion)!.name}</td>
              <td>{h.userWins}-{h.userLosses} · {h.userResult}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

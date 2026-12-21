import { show, showAttr } from "../../engine/display.js";
import { useState } from "react";
import { contractEnd, salaryIn } from "../../engine/cap.js";
import { askFor, makeOffer, releasePlayer, signingMethod } from "../../engine/freeAgency.js";
import { playerOvr } from "../../engine/ratings.js";
import { capFor } from "../../engine/state.js";
import type { Ratings } from "../../engine/types.js";
import { Tabs, useGame } from "../App.js";
import { AwardBadges } from "./Legacy.js";
import { careerTotals } from "../../engine/legacy.js";
import type { Player, StatLine } from "../../engine/types.js";
import { Jersey } from "../Court.js";
import { Logo } from "../Logo.js";
import { lastStats, Trio } from "./Roster.js";
import { abbrev, age, money, pct, perGame, rowTint, seasonLabel, team } from "../format.js";

const LABELS: [keyof Ratings, string][] = [
  ["three", "Triple"], ["mid", "Media distancia"], ["ft", "Tiro libre"], ["inside", "Cerca del aro"],
  ["handle", "Manejo"], ["pass", "Pase"], ["iq", "Visión"], ["perD", "Defensa exterior"],
  ["intD", "Defensa interior"], ["stl", "Robos"], ["blk", "Tapones"], ["reb", "Rebote"],
  ["spd", "Velocidad"], ["jmp", "Salto"], ["str", "Fuerza"], ["endu", "Resistencia"],
];

export function PlayerView({ id }: { id: number }) {
  const { game, go, update, toast } = useGame();
  const p = game.league.players.find((x) => x.id === id);
  if (!p) return <p>Jugador no encontrado.</p>;
  const ovr = playerOvr(p);
  const last = lastStats(game, p);
  const mine = p.teamId === game.userTeamId;
  const isFa = p.teamId === null && !p.retired && p.prospect === undefined;
  const t = team(game, p.teamId);
  const feet = Math.floor(p.heightCm / 30.48);
  const inches = Math.round((p.heightCm / 2.54) % 12);

  return (
    <div className="stack">
      <section className="card player-hero" style={rowTint(game, p.teamId)}>
        <Jersey colors={(t?.colors as [string, string] | undefined) ?? ["#3a4660", "#93a1ba"]} text={show(ovr)} size={104} />
        <div>
          <h2>{p.name}</h2>
          <p className="muted">
            {p.pos} · {age(game, p)} años · {p.heightCm} cm ({feet}'{inches}") · {p.exp} años en la NBA
          </p>
          <p>
            {t && <><Logo abbrev={t.abbrev} size={22} />{" "}</>}
            {p.retired ? "Retirado" : p.prospect ? `Prospecto del draft ${p.prospect}` : t ? `${t.city} ${t.name}` : "Agente libre"}
            {p.injuryGames > 0 ? ` · 🩹 lesionado ${p.injuryGames} partidos` : ""}
          </p>
          <Trio p={p} />
          {last && <p className="muted small">Promedios {seasonLabel(last.season)}</p>}
          <p className="muted small">Potencial estimado: {show(p.hidden.pot)}{p.draft ? ` · Draft ${p.draft.season}, n.º ${p.draft.pick} (${abbrev(game, p.draft.teamId)})` : ""}</p>
        </div>
      </section>

      <AwardBadges p={p} />

      <section className="card">
        <h3>Atributos</h3>
        <div className="ratings">
          {LABELS.map(([k, label]) => (
            <div key={k} className="rating">
              <span>{label}</span>
              <div className="bar"><div style={{ width: `${showAttr(p.ratings[k])}%` }} /></div>
              <strong>{showAttr(p.ratings[k])}</strong>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <h3>Contrato</h3>
        {p.contract ? (
          <table className="table">
            <tbody>
              {p.contract.salaries.map((s, i) => {
                const season = p.contract!.startSeason + i;
                if (season < game.league.season) return null;
                const isLast = season === contractEnd(p);
                return (
                  <tr key={season}>
                    <td>{seasonLabel(season)}</td>
                    <td>{money(s)}{p.contract!.twoWay ? " (two-way)" : ""}{isLast && p.contract!.option ? ` · opción de ${p.contract!.option === "player" ? "jugador" : "equipo"}` : ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="muted">Sin contrato.</p>
        )}
        {mine && (
          <div className="button-grid">
            <button className="btn" onClick={() => go({ name: "market", tab: "cambio", give: [p.id] })}>Ofrecer en un cambio</button>
            <button
              className="btn danger"
              onClick={() => {
                const left = p.contract ? p.contract.salaries.slice(Math.max(0, game.league.season - p.contract.startSeason)).reduce((a, b) => a + b, 0) : 0;
                if (confirm(`¿Cortar a ${p.name}? Seguirás pagando ${money(left)} como dinero muerto.`)) {
                  releasePlayer(game, p.id);
                  update();
                  toast(`Cortaste a ${p.name}.`);
                }
              }}
            >
              Cortar
            </button>
          </div>
        )}
        {!mine && p.teamId !== null && !p.retired && (
          <button className="btn" onClick={() => go({ name: "market", tab: "cambio", partner: p.teamId!, get: [p.id] })}>Pedir en un cambio</button>
        )}
      </section>

      {isFa && <FreeAgentOffer playerId={p.id} />}

      <CareerStats p={p} />
    </div>
  );
}

export function FreeAgentOffer({ playerId }: { playerId: number }) {
  const { game, update, toast } = useGame();
  const p = game.league.players.find((x) => x.id === playerId)!;
  const ask = askFor(game, p);
  const [salary, setSalary] = useState(Math.round(ask.salary / 1e5) / 10);
  const [years, setYears] = useState(ask.years);
  const first = Math.round(salary * 1e6);
  const method = signingMethod(game, game.userTeamId, p, first, years);
  const pending = game.faOffers.find((o) => o.playerId === p.id && o.teamId === game.userTeamId);
  const others = game.faOffers.filter((o) => o.playerId === p.id && o.teamId !== game.userTeamId).length;
  const cap = capFor(game);
  return (
    <section className="card">
      <h3>Hacer una oferta</h3>
      <p className="muted small">
        Pide {money(ask.salary)} por {ask.years} año(s). {others ? `Tiene ${others} oferta(s) de otros equipos.` : "Nadie más le ha ofrecido."} Decide al día siguiente como mínimo.
      </p>
      <div className="offer-form">
        <label>
          Salario 1.er año (M)
          <input type="number" step="0.1" value={salary} onChange={(e) => setSalary(Number(e.target.value))} />
        </label>
        <label>
          Años
          <select value={years} onChange={(e) => setYears(Number(e.target.value))}>
            {[1, 2, 3, 4, 5].map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
      </div>
      <p className="small">{method ? `Se firmaría con: ${method}.` : `No te alcanza: no tienes espacio, excepción o cupo. Mínimo para él: ${money(cap.minSalary[Math.min(p.exp, 10)]!)}.`}</p>
      <button
        className="btn primary"
        disabled={!method}
        onClick={() => {
          const err = makeOffer(game, game.userTeamId, p.id, first, years);
          toast(err ?? `Oferta enviada a ${p.name}. Simula un día para ver su respuesta.`);
          update();
        }}
      >
        {pending ? "Actualizar oferta" : "Enviar oferta"}
      </button>
      {pending && <p className="muted small">Tu oferta actual: {money(pending.salaries[0]!)} × {pending.salaries.length} año(s).</p>}
    </section>
  );
}

function StatRow({ label, team, st }: { label: string; team?: string; st: StatLine }) {
  return (
    <tr>
      <td>{label}</td>
      <td>{team ?? ""}</td>
      <td>{st.gp}</td>
      <td>{perGame(st, "min")}</td>
      <td>{perGame(st, "pts")}</td>
      <td>{st.gp ? ((st.orb + st.drb) / st.gp).toFixed(1) : "-"}</td>
      <td>{perGame(st, "ast")}</td>
      <td>{perGame(st, "stl")}</td>
      <td>{perGame(st, "blk")}</td>
      <td>{pct(st.fgm, st.fga)}</td>
      <td>{pct(st.tpm, st.tpa)}</td>
      <td>{pct(st.ftm, st.fta)}</td>
    </tr>
  );
}

/** Carrera temporada a temporada (con el historial real desde 2003-04), totales y playoffs. */
function CareerStats({ p }: { p: Player }) {
  const [kind, setKind] = useState<"regular" | "playoffs">("regular");
  const src = kind === "regular" ? p.stats : p.playoffStats;
  const seasons = Object.keys(src).map(Number).filter((s) => src[s]!.gp > 0).sort((a, b) => b - a);
  const total = careerTotals(p, kind === "playoffs");
  return (
    <section className="card">
      <h3>Carrera</h3>
      <Tabs sticky={false} value={kind} onChange={setKind} items={[["regular", "Temporada regular"], ["playoffs", "Playoffs"]]} />
      {seasons.length === 0 ? (
        <p className="muted">{kind === "playoffs" ? "Sin partidos de playoffs en la partida." : "Todavía no juega en la NBA."}</p>
      ) : (
        <>
          <div className="table-wrap">
            <table className="table stats">
              <thead>
                <tr><th>Temp.</th><th>Eq.</th><th>PJ</th><th>MIN</th><th>PTS</th><th>REB</th><th>AST</th><th>ROB</th><th>TAP</th><th>TC%</th><th>3P%</th><th>TL%</th></tr>
              </thead>
              <tbody>
                {seasons.map((s) => <StatRow key={s} label={seasonLabel(s)} team={kind === "regular" ? p.teamsBy?.[s]?.join("/") : undefined} st={src[s]!} />)}
                <StatRow label="Carrera" team={`${total.seasons} t.`} st={total} />
              </tbody>
            </table>
          </div>
          <p className="muted small">
            Totales: {total.pts.toLocaleString("es-CL")} pts · {(total.orb + total.drb).toLocaleString("es-CL")} reb · {total.ast.toLocaleString("es-CL")} ast en {total.gp} partidos.
            {kind === "regular" ? " Incluye sus temporadas reales desde 2003-04." : ""}
          </p>
        </>
      )}
    </section>
  );
}

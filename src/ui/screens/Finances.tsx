import { show } from "../../engine/display.js";
import { capLevel, contractEnd, luxuryTax, salaryIn } from "../../engine/cap.js";
import { playerOvr } from "../../engine/ratings.js";
import { capFor, teamPayroll } from "../../engine/state.js";
import { useGame } from "../App.js";
import { money, seasonLabel } from "../format.js";
import { PayrollCard } from "./Dashboard.js";

export function Finances() {
  const { game, go } = useGame();
  const me = game.userTeamId;
  const season = game.league.season;
  const cap = capFor(game);
  const pr = teamPayroll(game, me);
  const seasons = [season, season + 1, season + 2, season + 3];
  const roster = game.league.players
    .filter((p) => p.teamId === me && !p.retired)
    .sort((a, b) => salaryIn(b, season) - salaryIn(a, season));
  const dead = game.dead.filter((d) => d.teamId === me && d.season >= season);
  const mle = game.mleUsed[me];

  return (
    <div className="stack">
      <PayrollCard />
      <section className="card">
        <h3>Situación {seasonLabel(season)}</h3>
        <table className="table">
          <tbody>
            <tr><td>Estado</td><td><strong>{capLevel(cap, pr.total)}</strong></td></tr>
            <tr><td>Tope salarial</td><td>{money(cap.cap)}</td></tr>
            <tr><td>Impuesto de lujo</td><td>{money(cap.tax)}</td></tr>
            <tr><td>Primer apron</td><td>{money(cap.apron1)}</td></tr>
            <tr><td>Segundo apron</td><td>{money(cap.apron2)}</td></tr>
            <tr><td>Nómina mínima</td><td>{money(cap.minPayroll)}</td></tr>
            <tr><td>Impuesto a pagar (estimado)</td><td>{money(luxuryTax(cap, pr.total))}</td></tr>
            <tr><td>Mid-level</td><td>{mle ? "ya usada esta temporada" : `${money(cap.mleNonTax)} (o ${money(cap.mleTax)} si pagas impuesto)`}</td></tr>
            <tr><td>Tope duro</td><td>{game.hardCapped[me] ? `sí, no puedes pasar ${money(cap.apron1)}` : "no"}</td></tr>
          </tbody>
        </table>
      </section>
      <section className="card">
        <h3>Contratos</h3>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Jugador</th>{seasons.map((s) => <th key={s}>{seasonLabel(s)}</th>)}</tr>
            </thead>
            <tbody>
              {roster.map((p) => (
                <tr key={p.id} onClick={() => go({ name: "player", id: p.id })}>
                  <td>{p.name} <small className="muted">{show(playerOvr(p))}</small></td>
                  {seasons.map((s) => {
                    const v = salaryIn(p, s);
                    const opt = p.contract?.option && contractEnd(p) === s ? (p.contract.option === "player" ? " J" : " E") : "";
                    return <td key={s}>{v ? `${money(v)}${opt}` : ""}{p.contract?.twoWay && s === season ? "2W" : ""}</td>;
                  })}
                </tr>
              ))}
              {dead.length > 0 && (
                <tr>
                  <td>Dinero muerto</td>
                  {seasons.map((s) => <td key={s}>{money(dead.filter((d) => d.season === s).reduce((a, d) => a + d.amount, 0))}</td>)}
                </tr>
              )}
              <tr className="total">
                <td>Total</td>
                {seasons.map((s) => <td key={s}>{money(teamPayroll(game, me, s).total)}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="muted small">J = opción de jugador, E = opción de equipo en ese año. Los two-way no cuentan para el tope.</p>
      </section>
    </div>
  );
}

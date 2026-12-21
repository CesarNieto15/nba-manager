import { useGame } from "../App.js";
import { exportGame } from "../store.js";

export function Settings() {
  const { game, update, quit } = useGame();
  return (
    <div className="stack">
      <section className="card">
        <h3>Partida</h3>
        <label className="check">
          <input
            type="checkbox"
            checked={game.settings.autoDraft}
            onChange={(e) => {
              game.settings.autoDraft = e.target.checked;
              update();
            }}
          />
          Draft automático (la IA elige por ti)
        </label>
        <div className="button-grid">
          <button className="btn" onClick={() => exportGame(game)}>Exportar partida</button>
          <button className="btn primary" onClick={quit}>Guardar y salir al menú</button>
        </div>
        <p className="muted small">La partida se guarda sola en el teléfono después de cada acción. Exportar sirve para pasarla a otro teléfono.</p>
      </section>
      <section className="card">
        <h3>Acerca de</h3>
        <p className="small">Simulador de mánager NBA de uso privado. Plantillas, estadísticas y contratos 2026-27 tomados de Basketball Reference; los atributos se calculan desde las estadísticas.</p>
      </section>
    </div>
  );
}

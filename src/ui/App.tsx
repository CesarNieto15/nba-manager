import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { keyDates } from "../engine/calendar.js";
import { simulateSteps, type SimTarget, type StopReason } from "../engine/game.js";
import type { GameState } from "../engine/state.js";
import { tradesOpen } from "../engine/trade.js";
import { abbrev, date, PHASE_LABEL } from "./format.js";
import { saveGame } from "./store.js";
import { Dashboard } from "./screens/Dashboard.js";
import { DraftScreen } from "./screens/Draft.js";
import { Finances } from "./screens/Finances.js";
import { Inbox } from "./screens/Inbox.js";
import { LeagueScreen } from "./screens/League.js";
import { Market } from "./screens/Market.js";
import { PlayerView } from "./screens/PlayerView.js";
import { Roster } from "./screens/Roster.js";
import { Settings } from "./screens/Settings.js";
import { Start } from "./screens/Start.js";
import { Logo } from "./Logo.js";
import { TradeBuilder } from "./screens/Trade.js";

export type Screen =
  | { name: "panel" }
  | { name: "roster"; tab?: "plantilla" | "rotacion" | "renovar" }
  | { name: "player"; id: number }
  | { name: "league"; tab?: string }
  | { name: "market"; tab?: "libres" | "ofertas" }
  | { name: "trade"; partner?: number; give?: number[]; get?: number[] }
  | { name: "draft" }
  | { name: "finances" }
  | { name: "inbox" }
  | { name: "settings" };

interface Ctx {
  game: GameState;
  rev: number;
  update: () => void;
  go: (s: Screen) => void;
  toast: (msg: string) => void;
  sim: (target: SimTarget) => void;
  quit: () => void;
}

const GameContext = createContext<Ctx | null>(null);

export function useGame(): Ctx {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error("useGame fuera de la partida");
  return ctx;
}

const STOP_TEXT: Record<StopReason, string> = {
  "draft-pick": "¡Te toca elegir en el draft!",
  "resign-window": "Tienes contratos por renovar antes del 1 de julio.",
  "trade-offer": "Te llegó una oferta de intercambio.",
  "season-end": "Terminó la temporada regular.",
  champion: "Terminaron los playoffs.",
  "free-agency": "Abrió la agencia libre.",
  "season-start": "¡Empezó la nueva temporada!",
};

export function App() {
  const [session, setSession] = useState<{ id: string; game: GameState } | null>(null);
  if (!session) return <Start onOpen={(id, game) => setSession({ id, game })} />;
  return <GameShell key={session.id} saveId={session.id} game={session.game} onQuit={() => setSession(null)} />;
}

function GameShell({ saveId, game, onQuit }: { saveId: string; game: GameState; onQuit: () => void }) {
  const [rev, setRev] = useState(0);
  const [stack, setStack] = useState<Screen[]>([{ name: "panel" }]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [running, setRunning] = useState<{ target: SimTarget; days: number } | null>(null);
  const stopRef = useRef(false);
  const saveTimer = useRef<number | undefined>(undefined);

  const update = useCallback(() => {
    setRev((r) => r + 1);
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void saveGame(saveId, game), 800);
  }, [game, saveId]);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((m) => (m === msg ? null : m)), 3500);
  }, []);

  const go = useCallback((s: Screen) => {
    setStack((st) => (s.name === "panel" || ["roster", "league", "market", "inbox"].includes(s.name) ? [s] : [...st, s]));
    window.scrollTo(0, 0);
  }, []);
  const back = () => setStack((st) => (st.length > 1 ? st.slice(0, -1) : st));

  const sim = useCallback(
    async (target: SimTarget) => {
      if (running) return;
      stopRef.current = false;
      setRunning({ target, days: 0 });
      const steps = simulateSteps(game, target);
      let result: IteratorResult<number, { days: number; stop: StopReason | null }>;
      for (;;) {
        const t0 = performance.now();
        do result = steps.next();
        while (!result.done && performance.now() - t0 < 40);
        if (result.done || stopRef.current) break;
        setRunning({ target, days: result.value });
        await new Promise((r) => setTimeout(r, 0));
      }
      setRunning(null);
      update();
      const stop = result.done ? result.value.stop : null;
      if (stop) toast(STOP_TEXT[stop]);
      if (stop === "draft-pick") go({ name: "draft" });
      else if (stop === "resign-window") go({ name: "roster", tab: "renovar" });
      else if (stop === "trade-offer") go({ name: "market", tab: "ofertas" });
    },
    [game, go, running, toast, update],
  );

  useEffect(() => () => window.clearTimeout(saveTimer.current), []);

  const quit = () => {
    void saveGame(saveId, game).then(onQuit);
  };

  const screen = stack[stack.length - 1]!;
  const ctx: Ctx = { game, rev, update, go, toast, sim: (t) => void sim(t), quit };
  const unread = game.inbox.filter((m) => !m.read).length;
  const rec = game.season.records[game.userTeamId];
  const userTeam = game.league.teams.find((t) => t.id === game.userTeamId)!;

  return (
    <GameContext.Provider value={ctx}>
      <div className="app" style={{ ["--team" as string]: userTeam.colors[0], ["--team2" as string]: userTeam.colors[1] }}>
        <header className="topbar">
          {stack.length > 1 ? (
            <button className="icon-btn" onClick={back} aria-label="Volver">‹</button>
          ) : (
            <Logo abbrev={abbrev(game, game.userTeamId)} size={38} />
          )}
          <div className="topbar-info">
            <strong>{userTeam.city} {userTeam.name}</strong>
            <span>
              {date(game.date)} · {PHASE_LABEL[game.phase]}
              {rec && (game.phase === "regular" || game.phase === "playin" || game.phase === "playoffs") ? ` · ${rec.w}-${rec.l}` : ""}
            </span>
          </div>
          <button className="icon-btn" onClick={() => go({ name: "settings" })} aria-label="Ajustes">⚙</button>
        </header>

        <main className="content">{renderScreen(screen)}</main>

        <SimBar running={running} onStop={() => (stopRef.current = true)} />

        <nav className="bottomnav">
          <NavButton label="Inicio" icon="🏠" active={screen.name === "panel"} onClick={() => go({ name: "panel" })} />
          <NavButton label="Plantilla" icon="👥" active={screen.name === "roster"} onClick={() => go({ name: "roster" })} />
          <NavButton label="Liga" icon="🏆" active={screen.name === "league"} onClick={() => go({ name: "league" })} />
          <NavButton label="Mercado" icon="💼" active={screen.name === "market" || screen.name === "trade"} onClick={() => go({ name: "market" })} />
          <NavButton label="Mensajes" icon="✉" badge={unread} active={screen.name === "inbox"} onClick={() => go({ name: "inbox" })} />
        </nav>
        {toastMsg && <div className="toast">{toastMsg}</div>}
      </div>
    </GameContext.Provider>
  );
}

function renderScreen(s: Screen): ReactNode {
  switch (s.name) {
    case "panel":
      return <Dashboard />;
    case "roster":
      return <Roster initialTab={s.tab} />;
    case "player":
      return <PlayerView id={s.id} />;
    case "league":
      return <LeagueScreen initialTab={s.tab} />;
    case "market":
      return <Market initialTab={s.tab} />;
    case "trade":
      return <TradeBuilder partner={s.partner} give={s.give} get={s.get} />;
    case "draft":
      return <DraftScreen />;
    case "finances":
      return <Finances />;
    case "inbox":
      return <Inbox />;
    case "settings":
      return <Settings />;
  }
}

function NavButton(props: { label: string; icon: string; active: boolean; badge?: number; onClick: () => void }) {
  return (
    <button className={`nav-btn${props.active ? " active" : ""}`} onClick={props.onClick}>
      <span className="nav-icon">{props.icon}</span>
      <span>{props.label}</span>
      {props.badge ? <span className="nav-badge">{props.badge}</span> : null}
    </button>
  );
}

/** Opciones de "simular hasta" según el momento del año. */
function milestones(game: GameState): { target: SimTarget; label: string }[] {
  const out: { target: SimTarget; label: string }[] = [];
  switch (game.phase) {
    case "regular":
      if (tradesOpen(game) && game.date < keyDates(game.league.season).tradeDeadline) out.push({ target: "tradeDeadline", label: "Hasta la fecha límite de cambios" });
      out.push({ target: "regularEnd", label: "Hasta el fin de la temporada regular" });
      out.push({ target: "playoffsEnd", label: "Hasta el fin de los playoffs" });
      break;
    case "playin":
    case "playoffs":
      out.push({ target: "playoffsEnd", label: "Hasta el fin de los playoffs" });
      break;
    case "offseason":
    case "draft":
      out.push({ target: "draft", label: "Hasta terminar el draft" });
      out.push({ target: "freeAgency", label: "Hasta la agencia libre" });
      break;
    case "resign":
      out.push({ target: "freeAgency", label: "Hasta la agencia libre (1 de julio)" });
      break;
    default:
      break;
  }
  out.push({ target: "nextSeason", label: "Hasta el inicio de la próxima temporada" });
  return out;
}

function SimBar({ running, onStop }: { running: { target: SimTarget; days: number } | null; onStop: () => void }) {
  const { game, sim } = useGame();
  const [open, setOpen] = useState(false);
  if (running) {
    return (
      <div className="simbar running">
        <span>Simulando… {date(game.date)} ({running.days} días)</span>
        <button className="btn danger" onClick={onStop}>Detener</button>
      </div>
    );
  }
  const draftBlocked = game.phase === "draft" && game.draft?.slots.find((s) => s.playerId === undefined)?.ownerId === game.userTeamId && !game.settings.autoDraft;
  return (
    <div className="simbar">
      {open && (
        <div className="sim-menu" onClick={() => setOpen(false)}>
          {milestones(game).map((m) => (
            <button key={m.target} className="sim-menu-item" onClick={() => sim(m.target)}>{m.label}</button>
          ))}
        </div>
      )}
      <span className="simbar-label">Simular</span>
      <button className="btn" disabled={draftBlocked} onClick={() => sim("day")}>Día</button>
      <button className="btn" disabled={draftBlocked} onClick={() => sim("week")}>Semana</button>
      <button className="btn" disabled={draftBlocked} onClick={() => sim("month")}>Mes</button>
      <button className="btn primary" disabled={draftBlocked} onClick={() => setOpen((o) => !o)}>Hasta… ▾</button>
    </div>
  );
}

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { keyDates } from "../engine/calendar.js";
import { simulateSteps, type SimTarget, type StopReason } from "../engine/game.js";
import type { GameState } from "../engine/state.js";
import { tradesOpen } from "../engine/trade.js";
import { abbrev, date, PHASE_LABEL } from "./format.js";
import { saveGame } from "./store.js";
import { Logo } from "./Logo.js";
import { Dashboard } from "./screens/Dashboard.js";
import { Inbox } from "./screens/Inbox.js";
import { FiredScreen } from "./screens/Legacy.js";
import { LeagueScreen, type LeagueTab } from "./screens/League.js";
import { Market, type MarketTab } from "./screens/Market.js";
import { PlayerView } from "./screens/PlayerView.js";
import { Roster, type TeamTab } from "./screens/Roster.js";
import { Settings } from "./screens/Settings.js";
import { Start } from "./screens/Start.js";

export type Screen =
  | { name: "panel" }
  | { name: "team"; tab: TeamTab }
  | { name: "league"; tab: LeagueTab }
  | { name: "market"; tab: MarketTab; partner?: number; give?: number[]; get?: number[] }
  | { name: "inbox" }
  | { name: "player"; id: number }
  | { name: "settings" };

const SECTIONS = ["panel", "team", "league", "market", "inbox"];
const TITLES: Record<Screen["name"], string> = {
  panel: "Inicio",
  team: "Mi equipo",
  league: "Liga",
  market: "Mercado",
  inbox: "Mensajes",
  player: "Jugador",
  settings: "Ajustes",
};

interface Ctx {
  game: GameState;
  rev: number;
  update: () => void;
  go: (s: Screen) => void;
  replace: (s: Screen) => void;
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
  fired: "El dueño te despidió.",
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
    setStack((st) => (SECTIONS.includes(s.name) ? [s] : [...st, s]));
    window.scrollTo(0, 0);
  }, []);
  /** Cambia de pestaña sin agregar un paso al botón "volver". */
  const replace = useCallback((s: Screen) => {
    setStack((st) => [...st.slice(0, -1), s]);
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
      if (stop === "draft-pick") go({ name: "league", tab: "draft" });
      else if (stop === "resign-window") go({ name: "team", tab: "renovar" });
      else if (stop === "trade-offer") go({ name: "market", tab: "ofertas" });
    },
    [game, go, running, toast, update],
  );

  useEffect(() => () => window.clearTimeout(saveTimer.current), []);

  const quit = () => {
    void saveGame(saveId, game).then(onQuit);
  };

  const screen = stack[stack.length - 1]!;
  const ctx: Ctx = { game, rev, update, go, replace, toast, sim: (t) => void sim(t), quit };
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
            <strong>{stack.length > 1 ? TITLES[screen.name] : `${userTeam.city} ${userTeam.name}`}</strong>
            <span>
              {date(game.date)} · {PHASE_LABEL[game.phase]}
              {rec && (game.phase === "regular" || game.phase === "playin" || game.phase === "playoffs") ? ` · ${rec.w}-${rec.l}` : ""}
            </span>
          </div>
          <button className="icon-btn" onClick={() => go({ name: "settings" })} aria-label="Ajustes">⚙</button>
        </header>

        <main className="content">{game.owner?.fired ? <FiredScreen /> : renderScreen(screen, replace)}</main>

        {!game.owner?.fired && <SimBar running={running} onStop={() => (stopRef.current = true)} />}

        <nav className="bottomnav">
          <NavButton label="Mi equipo" icon="team" active={screen.name === "team"} onClick={() => go({ name: "team", tab: "plantilla" })} />
          <NavButton label="Liga" icon="league" active={screen.name === "league"} onClick={() => go({ name: "league", tab: "tabla" })} />
          <NavButton center label="Inicio" icon="home" active={screen.name === "panel"} onClick={() => go({ name: "panel" })} />
          <NavButton label="Mercado" icon="market" badge={game.tradeOffers.filter((o) => o.status === "pending").length} active={screen.name === "market"} onClick={() => go({ name: "market", tab: "libres" })} />
          <NavButton label="Mensajes" icon="inbox" badge={unread} active={screen.name === "inbox"} onClick={() => go({ name: "inbox" })} />
        </nav>
        {toastMsg && <div className="toast">{toastMsg}</div>}
      </div>
    </GameContext.Provider>
  );
}

function renderScreen(s: Screen, replace: (s: Screen) => void): ReactNode {
  switch (s.name) {
    case "panel":
      return <Dashboard />;
    case "team":
      return <Roster tab={s.tab} setTab={(tab) => replace({ ...s, tab })} />;
    case "player":
      return <PlayerView id={s.id} />;
    case "league":
      return <LeagueScreen tab={s.tab} setTab={(tab) => replace({ ...s, tab })} />;
    case "market":
      return <Market tab={s.tab} partner={s.partner} give={s.give} get={s.get} setTab={(tab) => replace({ name: "market", tab })} />;
    case "inbox":
      return <Inbox />;
    case "settings":
      return <Settings />;
  }
}

/** Pestañas fijas bajo la barra superior. */
export function Tabs<T extends string>({ value, onChange, items, sticky = true }: { value: T; onChange: (v: T) => void; items: [T, string][]; sticky?: boolean }) {
  return (
    <div className={sticky ? "tabs sticky" : "tabs"}>
      {items.map(([k, label]) => (
        <button key={k} className={value === k ? "active" : ""} onClick={() => onChange(k)}>{label}</button>
      ))}
    </div>
  );
}

const ICONS = {
  team: "M8 3 L10 3 C10.5 6 13.5 6 14 3 L16 3 C16 7 17 9 20 10 L19 21 H5 L4 10 C7 9 8 7 8 3 Z",
  league: "M7 4 H17 V9 C17 13 15 15 12 15 C9 15 7 13 7 9 Z M7 6 H3 C3 10 5 11 7.5 11 M17 6 H21 C21 10 19 11 16.5 11 M12 15 V20 M8 20 H16",
  home: "M12 3 A9 9 0 1 0 12 21 A9 9 0 1 0 12 3 M12 3 V21 M3 12 H21 M5.8 5.8 C10 9 10 15 5.8 18.2 M18.2 5.8 C14 9 14 15 18.2 18.2",
  market: "M4 8 H19 M15 4 L19 8 L15 12 M20 16 H5 M9 12 L5 16 L9 20",
  inbox: "M3 5 H21 V19 H3 Z M3 6 L12 13 L21 6",
};

function NavButton(props: { label: string; icon: keyof typeof ICONS; center?: boolean; active: boolean; badge?: number; onClick: () => void }) {
  return (
    <button className={`nav-btn${props.center ? " center" : ""}${props.active ? " active" : ""}`} onClick={props.onClick}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
        <path d={ICONS[props.icon]} />
      </svg>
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

const NEXT_HINT: Record<GameState["phase"], string> = {
  regular: "Temporada regular",
  playin: "Play-in",
  playoffs: "Playoffs",
  offseason: "Próximo: draft (25 jun)",
  draft: "Draft en curso",
  resign: "Próximo: agencia libre (1 jul)",
  freeAgency: "Próximo: pretemporada (1 oct)",
  preseason: "Próximo: inicio de temporada (20 oct)",
};

function SimBar({ running, onStop }: { running: { target: SimTarget; days: number } | null; onStop: () => void }) {
  const { game, sim } = useGame();
  const [open, setOpen] = useState(false);
  if (running) {
    return (
      <div className="simbar running">
        <span>⏩ Simulando… {date(game.date)} ({running.days} días)</span>
        <button className="btn danger" onClick={onStop}>Detener</button>
      </div>
    );
  }
  const draftBlocked = game.phase === "draft" && game.draft?.slots.find((s) => s.playerId === undefined)?.ownerId === game.userTeamId && !game.settings.autoDraft;
  const run = (t: SimTarget) => {
    setOpen(false);
    sim(t);
  };
  return (
    <>
      {open && (
        <div className="sheet-backdrop" onClick={() => setOpen(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <strong>Simular</strong>
              <small className="muted">Hoy: {date(game.date)} · {PHASE_LABEL[game.phase]}</small>
            </div>
            <div className="sheet-quick">
              <button className="btn" onClick={() => run("day")}>1 día</button>
              <button className="btn" onClick={() => run("week")}>1 semana</button>
              <button className="btn" onClick={() => run("month")}>1 mes</button>
            </div>
            <p className="muted small">O avanzar hasta:</p>
            {milestones(game).map((m) => (
              <button key={m.target} className="sheet-item" onClick={() => run(m.target)}>{m.label} ›</button>
            ))}
            <p className="muted small">La simulación se detiene sola si te toca elegir en el draft, renovar contratos o te llega una oferta.</p>
          </div>
        </div>
      )}
      <div className="simbar">
        <div className="simbar-info">
          <small className="muted">{draftBlocked ? "Elige tu jugador para seguir" : NEXT_HINT[game.phase]}</small>
        </div>
        <button className="btn" disabled={draftBlocked} onClick={() => sim("day")}>+1 día</button>
        <button className="btn primary" disabled={draftBlocked} onClick={() => setOpen(true)}>Simular</button>
      </div>
    </>
  );
}

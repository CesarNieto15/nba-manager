import type { ReactNode } from "react";
import { show } from "../engine/display.js";
import { rotationOrder } from "../engine/gameSim.js";
import { playerOvr } from "../engine/ratings.js";
import type { GameState } from "../engine/state.js";
import type { Player, Position } from "../engine/types.js";
import { shortName, team as findTeam } from "./format.js";

const SPOTS: Position[] = ["C", "PF", "SF", "SG", "PG"];
const ORDER: Position[] = ["PG", "SG", "SF", "PF", "C"];

/** Los cinco titulares sanos, cada uno en el puesto de la cancha que mejor le calza. */
export function startersByPosition(game: GameState, teamId: number): Record<Position, Player | undefined> {
  const t = findTeam(game, teamId)!;
  const roster = game.league.players.filter((p) => p.teamId === teamId && !p.retired);
  const five = rotationOrder(t, roster).slice(0, 5);
  let best: Position[] = [];
  let bestCost = Infinity;
  const place = (taken: Position[], cost: number) => {
    if (cost >= bestCost) return;
    if (taken.length === five.length) {
      best = taken;
      bestCost = cost;
      return;
    }
    const natural = ORDER.indexOf(five[taken.length]!.pos);
    ORDER.forEach((spot, i) => {
      if (!taken.includes(spot)) place([...taken, spot], cost + (i - natural) ** 2);
    });
  };
  place([], 0);
  const out: Record<Position, Player | undefined> = { PG: undefined, SG: undefined, SF: undefined, PF: undefined, C: undefined };
  five.forEach((p, i) => (out[best[i]!] = p));
  return out;
}

const luminance = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};

/** Camiseta con los colores del equipo; el texto elige blanco o negro según el fondo. */
export function Jersey({ colors, text, size = 56 }: { colors: [string, string]; text: ReactNode; size?: number }) {
  const [main, second] = colors;
  const trim = Math.abs(luminance(main) - luminance(second)) < 0.15 ? "#ffffff" : second;
  const ink = luminance(main) > 0.6 ? "#10151f" : "#ffffff";
  return (
    <svg className="jersey" viewBox="0 0 64 72" width={size} height={(size * 72) / 64} aria-hidden="true">
      <path
        d="M17 3 C18 14 25 19 32 19 C39 19 46 14 47 3 L55 5 C54 17 56 25 62 30 L60 68 Q32 73 4 68 L2 30 C8 25 10 17 9 5 Z"
        fill={main}
        stroke={trim}
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path d="M32 19 C39 19 46 14 47 3 L55 5 C54 17 56 25 62 30 L60 68 Q46 70.5 32 70.5 Z" fill="#000" opacity=".16" />
      <text x="32" y="51" textAnchor="middle" fill={ink}>{text}</text>
    </svg>
  );
}

/** Media cancha con el quinteto titular. */
export function Court({ game, teamId, selected, onPick }: { game: GameState; teamId: number; selected?: number | null; onPick: (p: Player) => void }) {
  const five = startersByPosition(game, teamId);
  const colors = findTeam(game, teamId)!.colors as [string, string];
  return (
    <div className="court">
      <svg className="court-lines" viewBox="0 0 400 300" preserveAspectRatio="none" aria-hidden="true">
        <g fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M52 0 L-30 300 M348 0 L430 300" />
          <path d="M150 0 L128 128 H272 L250 0" />
          <path d="M128 128 C140 178 260 178 272 128" />
          <path d="M78 0 C40 210 130 236 200 236 C270 236 360 210 322 0" />
          <path d="M120 300 C130 268 270 268 280 300" />
        </g>
      </svg>
      <svg className="court-hoop" viewBox="0 0 80 58" aria-hidden="true">
        <rect x="4" y="3" width="72" height="38" rx="3" fill="#0b111dcc" stroke="#dfe7f5" strokeWidth="3" />
        <rect x="28" y="17" width="24" height="17" fill="none" stroke="#dfe7f5" strokeWidth="2" />
        <ellipse cx="40" cy="40" rx="13" ry="4" fill="none" stroke="#ff7a1a" strokeWidth="3" />
        <path d="M28 42 L33 56 H47 L52 42 M34 43 L40 56 L46 43" fill="none" stroke="#dfe7f5aa" strokeWidth="1.5" />
      </svg>
      {SPOTS.map((spot) => {
        const p = five[spot];
        return (
          <button key={spot} className={`spot spot-${spot}${p && selected === p.id ? " selected" : ""}`} disabled={!p} onClick={() => p && onPick(p)}>
            <Jersey colors={colors} text={p ? show(playerOvr(p)) : "?"} />
            <span className="spot-name">{p ? shortName(p.name) : "Vacío"}</span>
            <span className="spot-pos">{spot}</span>
          </button>
        );
      })}
    </div>
  );
}

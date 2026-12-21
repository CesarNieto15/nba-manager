export type Position = "PG" | "SG" | "SF" | "PF" | "C";
export type Conference = "East" | "West";

/** Atributos visibles, escala 0-100. */
export interface Ratings {
  three: number; // tiro de 3
  mid: number; // media distancia
  ft: number; // tiros libres
  inside: number; // finalización cerca del aro
  handle: number; // manejo
  pass: number; // pase
  iq: number; // visión / lectura de juego
  perD: number; // defensa perimetral
  intD: number; // defensa interior
  stl: number; // robos
  blk: number; // tapones
  spd: number; // velocidad
  jmp: number; // salto
  str: number; // fuerza
  endu: number; // resistencia
  reb: number; // rebote
}

export const RATING_KEYS: readonly (keyof Ratings)[] = [
  "three", "mid", "ft", "inside", "handle", "pass", "iq", "perD",
  "intD", "stl", "blk", "spd", "jmp", "str", "endu", "reb",
];

/** Atributos ocultos. */
export interface Hidden {
  pot: number; // techo estimado de OVR
  workEthic: number; // 0-100, acelera la progresión
  injuryProne: number; // 0-100
}

export interface Contract {
  /** Salario en USD por temporada, empezando en startSeason. */
  salaries: number[];
  startSeason: number;
  option?: "player" | "team";
  rookie?: boolean;
  /** Contrato two-way: no cuenta para el límite salarial. */
  twoWay?: boolean;
}

export interface StatLine {
  gp: number;
  gs: number;
  min: number;
  pts: number;
  fgm: number;
  fga: number;
  tpm: number;
  tpa: number;
  ftm: number;
  fta: number;
  orb: number;
  drb: number;
  ast: number;
  stl: number;
  blk: number;
  tov: number;
  pf: number;
  pm: number;
}

export interface Player {
  id: number;
  name: string;
  teamId: number | null; // null = agente libre
  pos: Position;
  born: number; // año de nacimiento
  /** Años de experiencia en la NBA (0 = novato). */
  exp: number;
  heightCm: number;
  ratings: Ratings;
  hidden: Hidden;
  contract: Contract | null;
  /** Estadísticas por temporada (clave = año en que termina la temporada, ej. 2027 para 2026-27). */
  stats: Record<number, StatLine>;
  playoffStats: Record<number, StatLine>;
  injuryGames: number;
  retired?: boolean;
  draft?: { season: number; round: number; pick: number; teamId: number };
  /** Año del draft al que se presenta (mientras es prospecto). */
  prospect?: number;
  /** Último equipo con el que tuvo contrato (para los derechos Bird al quedar libre). */
  lastTeamId?: number;
  /** Equipos (abreviaturas) con los que jugó cada temporada. */
  teamsBy?: Record<number, string[]>;
  /** Premios ganados. */
  awards?: { season: number; kind: AwardKind }[];
  /** Mejor OVR interno de su carrera (desde que empezó la partida). */
  peak?: number;
  /** Temporada en que entró al salón de la fama. */
  hof?: number;
}

export type AwardKind = "mvp" | "finalsMvp" | "dpoy" | "roy" | "sixth" | "mip" | "allNba1" | "allNba2" | "allNba3" | "champion";

export interface Team {
  id: number;
  abbrev: string;
  city: string;
  name: string;
  conf: Conference;
  div: string;
  colors: [string, string];
  /** Orden de rotación elegido por el mánager (ids). Si falta, se ordena por OVR. */
  rotation?: number[];
}

export interface League {
  season: number; // año en que termina la temporada en curso
  teams: Team[];
  players: Player[];
  nextPlayerId: number;
  /** Selecciones de draft que ya cambiaron de dueño en la vida real (abreviaturas). */
  tradedPicks?: { season: number; round: 1 | 2; original: string; owner: string }[];
}

export const emptyStatLine = (): StatLine => ({
  gp: 0, gs: 0, min: 0, pts: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0,
  orb: 0, drb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0, pm: 0,
});

export const addStatLine = (into: StatLine, from: StatLine): void => {
  for (const k of Object.keys(from) as (keyof StatLine)[]) into[k] += from[k];
};

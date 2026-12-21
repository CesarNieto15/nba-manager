/** Nota de la temporada según el porcentaje de victorias (en ritmo de 82 partidos). */
export function gradeOf(w: number, l: number): { letter: string; label: string; tone: string } | null {
  if (w + l === 0) return null;
  const pace = (82 * w) / (w + l);
  if (l === 0) return { letter: "S+", label: "Perfecto", tone: "gold" };
  if (pace >= 65) return { letter: "S", label: "Dinastía", tone: "purple" };
  if (pace >= 54) return { letter: "A", label: "Contendiente", tone: "green" };
  if (pace >= 45) return { letter: "B", label: "Playoffs", tone: "blue" };
  if (pace >= 35) return { letter: "C", label: "En la pelea", tone: "blue" };
  return { letter: "D", label: "Lotería", tone: "gray" };
}

export function Grade({ w, l }: { w: number; l: number }) {
  const g = gradeOf(w, l);
  if (!g) return null;
  return (
    <span className={`grade grade-${g.tone}`}>
      <b>{g.letter}</b> {g.label}
    </span>
  );
}

/** Balance gigante, estilo marcador. */
export function BigRecord({ w, l }: { w: number; l: number }) {
  return (
    <p className="big-record">
      {w}<i>-</i>{l}
    </p>
  );
}

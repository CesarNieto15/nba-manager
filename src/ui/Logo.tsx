/** Logo del equipo (archivos en public/logos, uno por abreviatura). */
export function Logo({ abbrev, size = 24 }: { abbrev: string; size?: number }) {
  return <img className="logo" src={`./logos/${abbrev}.svg`} alt={abbrev} width={size} height={size} loading="lazy" />;
}

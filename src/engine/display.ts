/**
 * Escala de presentación tipo 2K. Internamente el motor usa una escala más abierta
 * (un MVP ronda 75); en pantalla se muestran medias como las de los juegos de consola:
 * estrellas en los 90, titulares en los 80 y banca en los 70.
 */
const OVR_POINTS: [number, number][] = [
  [20, 45], [36, 64], [41, 70], [44, 73], [47, 75], [51, 78], [54, 80], [57, 83], [62, 87], [66, 91], [73, 95], [75, 97], [80, 99],
];
const ATTR_POINTS: [number, number][] = [
  [0, 25], [10, 30], [33, 50], [45, 68], [59, 82], [75, 92], [91, 99], [100, 99],
];

function interpolate(points: [number, number][], x: number): number {
  if (x <= points[0]![0]) return points[0]![1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i]!;
    const [x0, y0] = points[i - 1]!;
    if (x <= x1) return y0 + ((x - x0) * (y1 - y0)) / (x1 - x0);
  }
  return points[points.length - 1]![1];
}

/** Media general en escala tipo 2K (25-99). */
export const show = (internalOvr: number): number => Math.round(Math.min(99, interpolate(OVR_POINTS, internalOvr)));

/** Atributo individual en escala tipo 2K (25-99). */
export const showAttr = (internal: number): number => Math.round(Math.min(99, interpolate(ATTR_POINTS, internal)));

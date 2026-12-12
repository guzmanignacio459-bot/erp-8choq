import { sumarDias } from "./meta-8q";

const DIA = /^\d{4}-\d{2}-\d{2}$/;

export type RecorteComercial = "hoy" | "ayer" | "7d" | "mes";

/** El recorte sale del día comercial argentino. No usa la zona de una cuenta publicitaria. */
export function recorteComercial(preset: string, hoy: string): { from: string; to: string } | null {
  if (!DIA.test(hoy)) return null;
  if (preset === "hoy") return { from: hoy, to: hoy };
  if (preset === "ayer") {
    const ayer = sumarDias(hoy, -1);
    return { from: ayer, to: ayer };
  }
  if (preset === "7d") return { from: sumarDias(hoy, -6), to: hoy };
  if (preset === "mes") return { from: `${hoy.slice(0, 8)}01`, to: hoy };
  return null;
}

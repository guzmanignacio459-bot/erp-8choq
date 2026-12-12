import { cookies, headers } from "next/headers";

import { PilarFinanceUnavailable, PilarFinanceView, AccesoFinanzas } from "@/components/8q/pilar-finance-view";
import { accesoValido, secretoConfigurado } from "@/lib/8q/acceso";
import { diaCalendario } from "@/lib/8q/meta-8q";
import { ZONA_COMERCIAL } from "@/lib/8q/meta-8q-cron";
import { recorteComercial } from "@/lib/8q/periodos-8q";
import { loadPilarFinance } from "@/lib/8q/pilar-finance-read";
import { loadRegistroFinanciero } from "@/lib/8q/registro-financiero-read";

export const dynamic = "force-dynamic";

export default async function FinanzasPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; medio?: string; dueno?: string; acceso?: string; recorte?: string }>;
}) {
  const params = await searchParams;
  const hoy = diaCalendario(new Date(), ZONA_COMERCIAL);
  const pedido = params.recorte
    ? recorteComercial(params.recorte, hoy) ?? recorteComercial("hoy", hoy)
    : params.from || params.to
      ? null
      : recorteComercial("hoy", hoy);
  const recorte = pedido ? (params.recorte && recorteComercial(params.recorte, hoy) ? params.recorte : "hoy") : "rango";
  const publicado = Boolean(process.env.VERCEL);
  if (publicado && !secretoConfigurado(process.env.EIGHTQ_DASHBOARD_SECRET)) {
    return (
      <PilarFinanceUnavailable
        reason="El acceso del dashboard no está configurado."
        from={pedido?.from ?? params.from ?? ""}
        to={pedido?.to ?? params.to ?? ""}
        medio={params.medio ?? ""}
      />
    );
  }
  if (publicado) {
    const jar = await cookies();
    const sesion = jar.get("8q_sesion")?.value ?? null;
    const bearer = (await headers()).get("authorization")?.replace(/^Bearer\s+/i, "") ?? null;
    const clave = sesion ? decodeURIComponent(sesion) : bearer;
    const entra = accesoValido(clave, process.env.EIGHTQ_DASHBOARD_SECRET) || accesoValido(clave, process.env.META_8Q_CRON_SECRET);
    if (!entra) {
      return <AccesoFinanzas rechazado={params.acceso === "no"} />;
    }
  }
  const loaded = await loadPilarFinance({
    from: pedido?.from ?? params.from,
    to: pedido?.to ?? params.to,
    medio: params.medio,
    dueno: params.dueno,
    acceso: true,
  });

  if (!loaded.ok) {
    return (
      <PilarFinanceUnavailable
        reason={loaded.reason}
        from={loaded.from}
        to={loaded.to}
        medio={loaded.medio}
      />
    );
  }

  const registro = await loadRegistroFinanciero({
    acceso: true,
    from: loaded.data.from,
    to: loaded.data.to,
    medio: loaded.data.medio,
    dueno: loaded.data.dueno,
  });
  return <PilarFinanceView data={loaded.data} registro={registro} recorte={recorte} />;
}

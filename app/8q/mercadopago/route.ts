import { accesoValido } from "@/lib/8q/acceso";
import { getPrisma } from "@/lib/db/prisma";
import { leerPagoHistorico, leerPagosClasificados } from "@/lib/8q/mercadopago-8q";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ORDEN_HISTORICA = "2105058112";

function autorizado(request: Request): boolean {
  if (!process.env.VERCEL) return true;
  const cookie = request.headers.get("cookie") ?? "";
  const sesion = cookie.split(";").map((parte) => parte.trim()).find((parte) => parte.startsWith("8q_sesion="))?.slice("8q_sesion=".length) ?? null;
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null;
  const clave = sesion ? decodeURIComponent(sesion) : bearer;
  return accesoValido(clave, process.env.EIGHTQ_DASHBOARD_SECRET) || accesoValido(clave, process.env.META_8Q_CRON_SECRET);
}

function centavos(value: number): number {
  return Math.round(value * 100);
}

export async function POST(request: Request) {
  if (!autorizado(request)) return Response.json({ ok: false, clase: "no_autorizado" }, { status: 401 });
  const token = (process.env.MP_8Q_ACCESS_TOKEN ?? "").trim();
  if (!token) return Response.json({ ok: false, variable: "ausente", clase: "variable_ausente" });

  const historico = await leerPagoHistorico(token);
  const guardado = await getPrisma().$queryRaw<Record<string, string | null>[]>`
    SELECT mp_transaction_amount::text AS importe, mp_total_cost_real::text AS costo, mp_neto_real_orden::text AS neto, mp_status
    FROM pilar_remitos
    WHERE tn_order_id = ${ORDEN_HISTORICA} AND duplicado = false
    LIMIT 1
  `;
  const fila = guardado[0] ?? null;
  const vivo = historico.pago;
  const body = await request.json().catch(() => ({})) as { ordenes?: string[] };
  const pedidos = Array.isArray(body.ordenes) ? body.ordenes.map(String).slice(0, 80) : [];
  const comisiones: { tnOrderId: string; clase: string; pagos: number; importe: number; comision: number; detalle: { status: string; externalReference: string | null; transactionAmount: number; tax: number; financing: number; fee: number; platform: number; totalCost: number }[] }[] = [];
  let corte: string | null = null;
  for (const tnOrderId of pedidos) {
    if (corte) {
      comisiones.push({ tnOrderId, clase: corte, pagos: 0, importe: 0, comision: 0, detalle: [] });
      continue;
    }
    const leido = await leerPagosClasificados(tnOrderId, token);
    if (leido.clase === "autenticacion" || leido.clase === "permiso") corte = leido.clase;
    const aprobados = leido.pagos.filter((pago) => pago.status === "approved");
    comisiones.push({
      tnOrderId,
      clase: leido.clase,
      pagos: aprobados.length,
      importe: aprobados.reduce((acc, pago) => acc + pago.transactionAmount, 0),
      comision: aprobados.reduce((acc, pago) => acc + pago.totalCost, 0),
      detalle: aprobados.map((pago) => ({
        status: pago.status,
        externalReference: pago.externalReference,
        transactionAmount: pago.transactionAmount,
        tax: pago.tax,
        financing: pago.financing,
        fee: pago.fee,
        platform: pago.platform,
        totalCost: pago.totalCost,
      })),
    });
  }
  return Response.json({
    ok: historico.clase === "ok" && historico.referencia === ORDEN_HISTORICA,
    variable: "presente",
    clase: historico.clase,
    httpUsuario: historico.httpUsuario,
    httpPago: historico.httpPago,
    referencia: historico.referencia,
    referenciaCoincide: historico.referencia === ORDEN_HISTORICA,
    pago: vivo ? { id: vivo.id, status: vivo.status, importe: vivo.transactionAmount, comision: vivo.totalCost } : null,
    registro: fila ? { importe: fila.importe, costo: fila.costo, neto: fila.neto, status: fila.mp_status } : null,
    diferenciaImporteCentavos: vivo && fila?.importe != null ? centavos(vivo.transactionAmount) - centavos(Number(fila.importe)) : null,
    diferenciaCostoCentavos: vivo && fila?.costo != null ? centavos(vivo.totalCost) - centavos(Number(fila.costo)) : null,
    ordenes: comisiones,
    comisionAprobada: comisiones.reduce((acc, item) => acc + item.comision, 0),
  });
}

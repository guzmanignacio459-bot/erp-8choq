import { impuestoConciliable } from "@/lib/erp/mp-retenciones";

import type { PagoLeido } from "./registro-financiero";

const PAGO_HISTORICO = "188295659662";
const ORDEN_HISTORICA = "2105058112";

export type ClaseMp = "ok" | "autenticacion" | "permiso" | "no_encontrado" | "otro";

export function clasificarHttpMp(status: number): ClaseMp {
  if (status === 200) return "ok";
  if (status === 401) return "autenticacion";
  if (status === 403) return "permiso";
  if (status === 404) return "no_encontrado";
  return "otro";
}

export type EstadoCredencial = {
  presente: boolean;
  cuentaComercial: boolean | null;
  http: number | null;
};

function numero(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function sumarFee(feeDetails: unknown, type: string): number {
  if (!Array.isArray(feeDetails)) return 0;
  return feeDetails
    .filter((fee) => String((fee as { type?: string }).type ?? "") === type)
    .reduce((acc, fee) => acc + numero((fee as { amount?: number }).amount), 0);
}

export function resumirPago(raw: Record<string, unknown>): PagoLeido {
  const feeDetails = raw.fee_details;
  const fees = Array.isArray(feeDetails)
    ? feeDetails.reduce((acc, fee) => acc + numero((fee as { amount?: number }).amount), 0)
    : 0;
  const tax = impuestoConciliable(raw).taxTotal;
  return {
    id: String(raw.id ?? "").trim(),
    status: String(raw.status ?? "").trim(),
    externalReference: String(raw.external_reference ?? "").trim() || null,
    transactionAmount: numero(raw.transaction_amount),
    tax,
    financing: sumarFee(feeDetails, "financing_fee"),
    fee: sumarFee(feeDetails, "mercadopago_fee"),
    platform: sumarFee(feeDetails, "application_fee"),
    totalCost: tax + fees,
  };
}

async function mpGet(path: string, token: string): Promise<{ status: number; body: unknown }> {
  const response = await fetch(`https://api.mercadopago.com${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  });
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  return { status: response.status, body };
}

export async function validarCredencial8q(token: string): Promise<EstadoCredencial> {
  if (!token.trim()) return { presente: false, cuentaComercial: null, http: null };
  const me = await mpGet("/users/me", token);
  if (me.status !== 200) return { presente: true, cuentaComercial: false, http: me.status };
  const historico = await mpGet(`/v1/payments/${PAGO_HISTORICO}`, token);
  const referencia = String((historico.body as { external_reference?: string } | null)?.external_reference ?? "");
  return {
    presente: true,
    cuentaComercial: historico.status === 200 && referencia === ORDEN_HISTORICA,
    http: historico.status,
  };
}

export async function leerPagosDeOrden(tnOrderId: string, token: string): Promise<PagoLeido[]> {
  const leido = await leerPagosClasificados(tnOrderId, token);
  if (leido.clase === "autenticacion" || leido.clase === "permiso") {
    throw new Error(`mercadopago_http_${leido.http}`);
  }
  return leido.pagos;
}

export async function leerPagosClasificados(tnOrderId: string, token: string): Promise<{ http: number; clase: ClaseMp; pagos: PagoLeido[] }> {
  const query = new URLSearchParams({
    external_reference: tnOrderId,
    sort: "date_created",
    criteria: "desc",
    limit: "20",
  });
  const search = await mpGet(`/v1/payments/search?${query}`, token);
  const clase = clasificarHttpMp(search.status);
  if (clase !== "ok") return { http: search.status, clase, pagos: [] };
  const results = (search.body as { results?: Record<string, unknown>[] } | null)?.results ?? [];
  const pagos: PagoLeido[] = [];
  for (const item of results) {
    const completo = item.fee_details || item.charges_details ? item : (await mpGet(`/v1/payments/${String(item.id)}`, token)).body;
    if (completo && typeof completo === "object") pagos.push(resumirPago(completo as Record<string, unknown>));
  }
  return { http: search.status, clase, pagos };
}

export async function leerPagoHistorico(token: string): Promise<{
  httpUsuario: number;
  httpPago: number;
  clase: ClaseMp;
  referencia: string | null;
  pago: PagoLeido | null;
}> {
  const me = await mpGet("/users/me", token);
  if (me.status !== 200) {
    return { httpUsuario: me.status, httpPago: 0, clase: clasificarHttpMp(me.status), referencia: null, pago: null };
  }
  const historico = await mpGet(`/v1/payments/${PAGO_HISTORICO}`, token);
  const cuerpo = historico.body && typeof historico.body === "object" ? historico.body as Record<string, unknown> : null;
  const referencia = cuerpo ? String(cuerpo.external_reference ?? "").trim() || null : null;
  return {
    httpUsuario: me.status,
    httpPago: historico.status,
    clase: clasificarHttpMp(historico.status),
    referencia,
    pago: cuerpo && historico.status === 200 ? resumirPago(cuerpo) : null,
  };
}

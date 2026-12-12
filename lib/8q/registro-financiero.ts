import { allocateProportionalCents, fromCents, toCents } from "@/lib/erp/v2/allocate-proportional-cents";

export const SKU_AUSENTE_CONOCIDO = "MU0185-XL";

export type MedioPago = "mercado_pago" | "transferencia" | "otro";
export type EstadoConciliacion = "conciliada" | "pendiente";
export type EstadoSkuMaestro = "presente" | "ausente" | "sin_verificar";

export type LineaEntrada = {
  sku: string;
  cantidad: number;
  precioUnitario: number;
};

export type PagoLeido = {
  id: string;
  status: string;
  externalReference: string | null;
  transactionAmount: number;
  tax: number;
  financing: number;
  fee: number;
  platform: number;
  totalCost: number;
  paymentType?: string | null;
  installments?: number | null;
};

export type VentaEntrada = {
  tnOrderId: string;
  fechaVenta: string;
  lineas: LineaEntrada[];
  descuento: number;
  logistica: number;
  envioCliente: number;
  totalCobrado: number;
  medio: MedioPago;
  pagos?: PagoLeido[];
};

export type PrendaRegistro = {
  linea: number;
  sku: string;
  cantidad: number;
  owner: "8Q" | "SCNL";
  precioUnitario: number;
  descuentoAsignado: number;
  logisticaAsignada: number;
  netoComercial: number;
  comisionAsignada: number | null;
  netoReal: number | null;
  skuMaestro: EstadoSkuMaestro;
  inventarioPilar: "pendiente";
};

export type VentaRegistro = {
  tnOrderId: string;
  fechaVenta: string;
  idRemito: string;
  medio: MedioPago;
  totalCobrado: number;
  descuento: number;
  logistica: number;
  envioCliente: number;
  netoComercial: number;
  comision: number | null;
  netoReal: number | null;
  estadoConciliacion: EstadoConciliacion;
  inventarioTiendanube: "descontado";
  inventarioPilar: "pendiente";
  motivo: string | null;
  tipoInstrumento: string | null;
  cuotas: number | null;
  prendas: PrendaRegistro[];
};

function pesos(centavos: number): number {
  return fromCents(centavos);
}

function ownerDeSku(sku: string): "8Q" | "SCNL" {
  return sku.toUpperCase().endsWith("-SCNL") ? "SCNL" : "8Q";
}

function skuMaestroDe(sku: string): EstadoSkuMaestro {
  return sku.trim().toUpperCase() === SKU_AUSENTE_CONOCIDO ? "ausente" : "sin_verificar";
}

export type CriterioMedio =
  | { tipo: "todos" }
  | { tipo: "ninguno" }
  | { tipo: "transferencia" }
  | { tipo: "credito"; cuotas: number }
  | { tipo: "debito" }
  | { tipo: "billetera" };

export function criterioMedio(medio: string): CriterioMedio {
  const texto = medio.trim();
  if (!texto) return { tipo: "todos" };
  const credito = texto.match(/^MP\s*-\s*CR[ÉE]DITO\s+(\d+)\s+CUOTAS?$/i);
  if (credito) {
    const cuotas = Number(credito[1]);
    if (!Number.isInteger(cuotas) || cuotas < 1) return { tipo: "ninguno" };
    return { tipo: "credito", cuotas };
  }
  if (/^MP\s*-\s*D[ÉE]BITO$/i.test(texto)) return { tipo: "debito" };
  if (/^MP\s*-\s*BILLETERA(?:\s+VIRTUAL)?$/i.test(texto)) return { tipo: "billetera" };
  if (medioDeTexto(texto) === "transferencia") return { tipo: "transferencia" };
  return { tipo: "ninguno" };
}

export function instrumentoDe(medio: MedioPago, pagos: PagoLeido[] | undefined): { tipo: string | null; cuotas: number | null } {
  if (medio === "transferencia") return { tipo: "transferencia", cuotas: null };
  if (medio !== "mercado_pago") return { tipo: null, cuotas: null };
  const aprobados = (pagos ?? []).filter((pago) => pago.status === "approved");
  if (!aprobados.length) return { tipo: null, cuotas: null };
  const tipos = [...new Set(aprobados.map((pago) => (pago.paymentType ?? "").trim()).filter(Boolean))];
  if (tipos.length !== 1) return { tipo: null, cuotas: null };
  const tipo = tipos[0] ?? null;
  if (tipo !== "credit_card" && tipo !== "debit_card") return { tipo, cuotas: null };
  const cuotas = aprobados.map((pago) => pago.installments);
  if (cuotas.some((cuota) => cuota == null || !Number.isInteger(cuota) || cuota < 1)) return { tipo, cuotas: null };
  const distintas = [...new Set(cuotas)];
  if (distintas.length !== 1) return { tipo, cuotas: null };
  return { tipo, cuotas: distintas[0] ?? null };
}

export function medioDeTexto(texto: string): MedioPago {
  const raw = texto.toLowerCase();
  if (/(transfer|transferencia|\bcbu\b|\bbank\b|depósito|deposito|pago personalizado|pago_personalizado|personalizado|\bcustom\b)/.test(raw)) {
    return "transferencia";
  }
  if (/(mercado\s*pago|mercadopago|\bmp\b)/.test(raw)) return "mercado_pago";
  return "otro";
}

function repartir(pool: number, pesosLinea: number[]): number[] {
  return allocateProportionalCents(pool, pesosLinea).map(pesos);
}

export function armarRegistro(entrada: VentaEntrada): VentaRegistro {
  const tnOrderId = entrada.tnOrderId.trim();
  const bases = entrada.lineas.map((linea) => Math.max(0, linea.precioUnitario) * linea.cantidad);
  const descuentos = repartir(entrada.descuento, bases);
  const logisticas = repartir(entrada.logistica, bases);
  const prendasBase = entrada.lineas.map((linea, index) => {
    const bruto = toCents(linea.precioUnitario) * linea.cantidad;
    const neto = pesos(bruto - toCents(descuentos[index] ?? 0));
    return {
      linea: index + 1,
      sku: linea.sku.trim(),
      cantidad: linea.cantidad,
      owner: ownerDeSku(linea.sku),
      precioUnitario: linea.precioUnitario,
      descuentoAsignado: descuentos[index] ?? 0,
      logisticaAsignada: logisticas[index] ?? 0,
      netoComercial: neto,
      skuMaestro: skuMaestroDe(linea.sku),
      inventarioPilar: "pendiente" as const,
    };
  });
  const netoComercial = pesos(prendasBase.reduce((acc, linea) => acc + toCents(linea.netoComercial), 0));
  const cierra = Math.abs(toCents(netoComercial + entrada.envioCliente) - toCents(entrada.totalCobrado)) <= 1;
  const conciliacion = conciliar(entrada, prendasBase, cierra);
  const instrumento = instrumentoDe(entrada.medio, entrada.pagos);
  return {
    tnOrderId,
    fechaVenta: entrada.fechaVenta,
    idRemito: `F-${tnOrderId}`,
    medio: entrada.medio,
    totalCobrado: entrada.totalCobrado,
    descuento: entrada.descuento,
    logistica: entrada.logistica,
    envioCliente: entrada.envioCliente,
    netoComercial,
    comision: conciliacion.comision,
    netoReal: conciliacion.netoReal,
    estadoConciliacion: conciliacion.estado,
    inventarioTiendanube: "descontado",
    inventarioPilar: "pendiente",
    motivo: conciliacion.motivo,
    tipoInstrumento: instrumento.tipo,
    cuotas: instrumento.cuotas,
    prendas: prendasBase.map((linea, index) => ({
      ...linea,
      comisionAsignada: conciliacion.comisiones[index] ?? null,
      netoReal: conciliacion.netos[index] ?? null,
    })),
  };
}

function conciliar(
  entrada: VentaEntrada,
  prendas: { netoComercial: number }[],
  cierra: boolean
): {
  estado: EstadoConciliacion;
  motivo: string | null;
  comision: number | null;
  netoReal: number | null;
  comisiones: Array<number | null>;
  netos: Array<number | null>;
} {
  const vacio = {
    estado: "pendiente" as const,
    comision: null,
    netoReal: null,
    comisiones: prendas.map(() => null),
    netos: prendas.map(() => null),
  };
  if (!cierra) return { ...vacio, motivo: "el total no cierra con el neto comercial y el envío del cliente" };
  if (!prendas.length) return { ...vacio, motivo: "la orden no tiene prendas" };
  if (entrada.medio === "transferencia") {
    return aplicarCosto(prendas, comisionTransferencia(prendas), null);
  }
  if (entrada.medio !== "mercado_pago") return { ...vacio, motivo: "el medio de pago no está identificado" };
  const pagos = entrada.pagos ?? [];
  const aprobados = pagos.filter((pago) => pago.status === "approved");
  if (pagos.some((pago) => pago.status === "refunded" || pago.status === "charged_back")) {
    return { ...vacio, motivo: "hay un pago devuelto" };
  }
  if (!aprobados.length) return { ...vacio, motivo: "no hay un pago aprobado" };
  if (aprobados.some((pago) => pago.externalReference && pago.externalReference !== entrada.tnOrderId.trim())) {
    return { ...vacio, motivo: "un pago aprobado apunta a otra orden" };
  }
  const importe = pesos(aprobados.reduce((acc, pago) => acc + toCents(pago.transactionAmount), 0));
  if (Math.abs(toCents(importe) - toCents(entrada.totalCobrado)) > 1) {
    return { ...vacio, motivo: "el importe de Mercado Pago no coincide con el total cobrado" };
  }
  const costo = {
    tax: pesos(aprobados.reduce((acc, pago) => acc + toCents(pago.tax), 0)),
    financing: pesos(aprobados.reduce((acc, pago) => acc + toCents(pago.financing), 0)),
    fee: pesos(aprobados.reduce((acc, pago) => acc + toCents(pago.fee), 0)),
    platform: pesos(aprobados.reduce((acc, pago) => acc + toCents(pago.platform), 0)),
  };
  return aplicarCosto(prendas, costo, null);
}

function comisionTransferencia(prendas: { netoComercial: number }[]): { tax: number; financing: number; fee: number; platform: number } {
  const neto = prendas.reduce((acc, linea) => acc + toCents(linea.netoComercial), 0);
  return { tax: 0, financing: 0, fee: pesos(Math.round(neto * 0.006)), platform: 0 };
}

function aplicarCosto(
  prendas: { netoComercial: number }[],
  costo: { tax: number; financing: number; fee: number; platform: number },
  motivo: string | null
) {
  const weights = prendas.map((linea) => Math.max(0, linea.netoComercial));
  const partes = [
    repartir(costo.tax, weights),
    repartir(costo.financing, weights),
    repartir(costo.fee, weights),
    repartir(costo.platform, weights),
  ];
  const comisiones = prendas.map((_, index) => pesos(partes.reduce((acc, parte) => acc + toCents(parte[index] ?? 0), 0)));
  const netos = prendas.map((linea, index) => pesos(toCents(linea.netoComercial) - toCents(comisiones[index] ?? 0)));
  const comision = pesos(comisiones.reduce((acc, valor) => acc + toCents(valor), 0));
  const netoReal = pesos(netos.reduce((acc, valor) => acc + toCents(valor), 0));
  return {
    estado: "conciliada" as const,
    motivo,
    comision,
    netoReal,
    comisiones,
    netos,
  };
}

export function resumirConciliadas(ventas: VentaRegistro[]): { pedidos: number; netoReal: number; comision: number } {
  const conciliadas = ventas.filter((venta) => venta.estadoConciliacion === "conciliada");
  return {
    pedidos: conciliadas.length,
    netoReal: pesos(conciliadas.reduce((acc, venta) => acc + toCents(venta.netoReal ?? 0), 0)),
    comision: pesos(conciliadas.reduce((acc, venta) => acc + toCents(venta.comision ?? 0), 0)),
  };
}

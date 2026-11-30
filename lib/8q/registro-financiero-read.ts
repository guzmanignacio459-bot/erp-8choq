import { Prisma } from "@prisma/client";

import { maskDatabaseUrl } from "@/lib/db/assert-staging";
import { getPrisma } from "@/lib/db/prisma";
import { secretoConfigurado } from "./acceso";
import { cents } from "./pilar-finance";
import { medioDeTexto } from "./registro-financiero";

const STAGING_HOST = "ep-spring-frog-acago22x-pooler.sa-east-1.aws.neon.tech";
const STAGING_DATABASE = "neondb";

export type RegistroFinancieroVista = {
  disponible: boolean;
  conciliadas: number;
  netoRealConciliado: number;
  pendientes: number;
  cobradoPendiente: number;
  unidadesInventarioPendiente: number;
  skuAusentes: number;
  actualizadoEn: string | null;
};

const VACIO: RegistroFinancieroVista = {
  disponible: false,
  conciliadas: 0,
  netoRealConciliado: 0,
  pendientes: 0,
  cobradoPendiente: 0,
  unidadesInventarioPendiente: 0,
  skuAusentes: 0,
  actualizadoEn: null,
};

function autorizado(acceso: boolean): boolean {
  const url = (process.env.DATABASE_URL ?? "").trim();
  if (!url || /topaz-iota|vercel\.app|\bprod\b|production/i.test(url)) return false;
  try {
    const parsed = new URL(url.replace(/^postgres(ql)?:/, "http:"));
    const meta = maskDatabaseUrl(url);
    if (meta.provider !== "neon-staging") return false;
    if (parsed.hostname !== STAGING_HOST || parsed.pathname.replace(/^\//, "") !== STAGING_DATABASE) return false;
  } catch {
    return false;
  }
  if (process.env.VERCEL && (!secretoConfigurado(process.env.EIGHTQ_DASHBOARD_SECRET) || !acceso)) return false;
  return true;
}

export async function loadRegistroFinanciero(input: {
  acceso?: boolean;
  from?: string;
  to?: string;
  medio?: string;
  dueno?: string;
}): Promise<RegistroFinancieroVista> {
  if (!autorizado(input.acceso === true)) return VACIO;
  const periodo = periodoDe("", input.from, input.to);
  const periodoV = periodoDe("v", input.from, input.to);
  const medio = filtroMedio(input.medio ?? "", "medio_pago");
  const medioV = filtroMedio(input.medio ?? "", "v.medio_pago");
  const dueno = input.dueno === "8Q" || input.dueno === "SCNL"
    ? Prisma.sql`AND tn_order_id IN (SELECT tn_order_id FROM pilar_venta_financiera_prenda WHERE owner = ${input.dueno})`
    : Prisma.empty;
  const duenoP = input.dueno === "8Q" || input.dueno === "SCNL" ? Prisma.sql`AND p.owner = ${input.dueno}` : Prisma.empty;
  try {
    const prisma = getPrisma();
    const rows = await prisma.$queryRaw<Record<string, string | number | null>[]>(Prisma.sql`
      SELECT
        count(*) FILTER (WHERE estado_conciliacion = 'conciliada')::int AS conciliadas,
        coalesce(sum(neto_real) FILTER (WHERE estado_conciliacion = 'conciliada'), 0)::text AS neto_real,
        count(*) FILTER (WHERE estado_conciliacion = 'pendiente')::int AS pendientes,
        coalesce(sum(total_cobrado) FILTER (WHERE estado_conciliacion = 'pendiente'), 0)::text AS cobrado_pendiente,
        coalesce((
          SELECT sum(p.cantidad)::int
          FROM pilar_venta_financiera_prenda p
          JOIN pilar_venta_financiera v ON v.tn_order_id = p.tn_order_id
          WHERE p.inventario_pilar = 'pendiente' AND v.estado_vinculo = 'abierto'
            ${periodoV}
            ${medioV}
            ${duenoP}
        ), 0)::int AS unidades,
        coalesce((
          SELECT count(*)::int
          FROM pilar_venta_financiera_prenda p
          JOIN pilar_venta_financiera v ON v.tn_order_id = p.tn_order_id
          WHERE p.sku_maestro = 'ausente' AND v.estado_vinculo = 'abierto'
            ${periodoV}
            ${medioV}
            ${duenoP}
        ), 0)::int AS ausentes,
        max(creado_en)::text AS actualizado
      FROM pilar_venta_financiera
      WHERE estado_vinculo = 'abierto'
      ${periodo}
      ${medio}
      ${dueno}
    `);
    const row = rows[0];
    if (!row) return { ...VACIO, disponible: true };
    return {
      disponible: true,
      conciliadas: Number(row.conciliadas ?? 0),
      netoRealConciliado: cents(row.neto_real) / 100,
      pendientes: Number(row.pendientes ?? 0),
      cobradoPendiente: cents(row.cobrado_pendiente) / 100,
      unidadesInventarioPendiente: Number(row.unidades ?? 0),
      skuAusentes: Number(row.ausentes ?? 0),
      actualizadoEn: row.actualizado ? String(row.actualizado) : null,
    };
  } catch {
    return VACIO;
  }
}

export type AporteRegistro = {
  ordenes: number;
  lineas: number;
  bruto: number;
  descuentos: number;
  netoComercial: number;
  netoReal: number;
  costoMp: number;
  unidades: number;
  unidades8q: number;
  unidadesScnl: number;
  logisticaLineas: number;
  logisticaCabecera: number;
  envioCliente: number;
  cobrado: number;
  unidadesConCosto: number;
  cmv: number | null;
  owners: string[];
  dias: { day: string; ordenes: number; cobrado: number; lineas: number; descuentos: number; logistica: number }[];
};

const APORTE_CERO: AporteRegistro = {
  ordenes: 0,
  lineas: 0,
  bruto: 0,
  descuentos: 0,
  netoComercial: 0,
  netoReal: 0,
  costoMp: 0,
  unidades: 0,
  unidades8q: 0,
  unidadesScnl: 0,
  logisticaLineas: 0,
  logisticaCabecera: 0,
  envioCliente: 0,
  cobrado: 0,
  unidadesConCosto: 0,
  cmv: null,
  owners: [],
  dias: [],
};

function pesos(value: unknown): number {
  return cents(typeof value === "number" || typeof value === "string" ? value : 0) / 100;
}

function periodoDe(alias: string, from?: string, to?: string): Prisma.Sql {
  if (!from || !to) return Prisma.empty;
  return alias
    ? Prisma.sql`AND v.fecha_venta >= ${from}::date AND v.fecha_venta <= ${to}::date`
    : Prisma.sql`AND fecha_venta >= ${from}::date AND fecha_venta <= ${to}::date`;
}

function filtroMedio(medio: string, column: "medio_pago" | "v.medio_pago"): Prisma.Sql {
  const texto = medio.trim();
  if (!texto) return Prisma.empty;
  if (/^mp\s*-/i.test(texto)) return Prisma.sql`AND false`;
  const clase = medioDeTexto(texto);
  if (clase === "otro") return Prisma.sql`AND false`;
  return column === "v.medio_pago"
    ? Prisma.sql`AND v.medio_pago = ${clase}`
    : Prisma.sql`AND medio_pago = ${clase}`;
}

const SIN_REMITO = Prisma.sql`
  v.estado_vinculo = 'abierto'
  AND v.estado_conciliacion = 'conciliada'
  AND NOT EXISTS (
    SELECT 1 FROM pilar_remitos r
    WHERE r.tn_order_id = v.tn_order_id AND r.duplicado = false
  )
`;

export async function aporteRegistroAbierto(input: {
  from: string;
  to: string;
  medio?: string;
  dueno?: string;
}): Promise<AporteRegistro> {
  const prisma = getPrisma();
  const medio = filtroMedio(input.medio ?? "", "v.medio_pago");
  const dueno = input.dueno === "8Q" || input.dueno === "SCNL" ? Prisma.sql`AND p.owner = ${input.dueno}` : Prisma.empty;
  const periodo = periodoDe("v", input.from, input.to);
  const [lineas, cabecera, costos, owners, dias] = await Promise.all([
    prisma.$queryRaw<Record<string, string | number>[]>(Prisma.sql`
      SELECT count(*)::int AS lineas,
             count(DISTINCT v.tn_order_id)::int AS ordenes,
             coalesce(sum(p.precio_unitario * p.cantidad), 0)::text AS bruto,
             coalesce(sum(p.descuento_asignado), 0)::text AS descuentos,
             coalesce(sum(p.neto_comercial), 0)::text AS neto,
             coalesce(sum(p.neto_real), 0)::text AS real,
             coalesce(sum(p.comision_asignada) FILTER (WHERE v.medio_pago = 'mercado_pago'), 0)::text AS costo_mp,
             coalesce(sum(p.cantidad), 0)::text AS unidades,
             coalesce(sum(p.cantidad) FILTER (WHERE p.owner = '8Q'), 0)::text AS unidades_8q,
             coalesce(sum(p.cantidad) FILTER (WHERE p.owner = 'SCNL'), 0)::text AS unidades_scnl,
             coalesce(sum(p.logistica_asignada), 0)::text AS logistica
      FROM pilar_venta_financiera_prenda p
      JOIN pilar_venta_financiera v ON v.tn_order_id = p.tn_order_id
      WHERE ${SIN_REMITO}
        ${periodo}
        ${medio}
        ${dueno}
    `),
    prisma.$queryRaw<Record<string, string>[]>(Prisma.sql`
      SELECT coalesce(sum(v.logistica), 0)::text AS logistica,
             coalesce(sum(v.envio_cliente), 0)::text AS cliente,
             coalesce(sum(v.total_cobrado), 0)::text AS cobrado
      FROM pilar_venta_financiera v
      WHERE ${SIN_REMITO}
        ${periodo}
        ${medio}
    `),
    prisma.$queryRaw<{ con_costo: string; cmv: string | null }[]>(Prisma.sql`
      SELECT coalesce(sum(p.cantidad) FILTER (WHERE costo.costo_unitario IS NOT NULL), 0)::text AS con_costo,
             sum(round(costo.costo_unitario * p.cantidad, 2)) FILTER (WHERE costo.costo_unitario IS NOT NULL)::text AS cmv
      FROM pilar_venta_financiera_prenda p
      JOIN pilar_venta_financiera v ON v.tn_order_id = p.tn_order_id
      LEFT JOIN LATERAL (
        SELECT c.costo_unitario
        FROM pilar_costo_vigencia c
        WHERE c.owner = p.owner
          AND c.sku = p.sku
          AND c.vigente_desde <= v.fecha_venta
          AND c.costo_unitario IS NOT NULL
        ORDER BY c.vigente_desde DESC
        LIMIT 1
      ) costo ON true
      WHERE ${SIN_REMITO}
        ${periodo}
        ${medio}
        ${dueno}
    `),
    prisma.$queryRaw<{ owner: string }[]>(Prisma.sql`
      SELECT DISTINCT p.owner
      FROM pilar_venta_financiera_prenda p
      JOIN pilar_venta_financiera v ON v.tn_order_id = p.tn_order_id
      WHERE ${SIN_REMITO}
        ${periodo}
        ${medio}
        AND p.owner IN ('8Q', 'SCNL')
    `),
    prisma.$queryRaw<Record<string, string | number>[]>(Prisma.sql`
      SELECT v.fecha_venta::text AS day,
             count(DISTINCT v.tn_order_id)::int AS ordenes,
             coalesce(sum(p.descuento_asignado), 0)::text AS descuentos,
             coalesce(sum(p.logistica_asignada), 0)::text AS logistica,
             count(*)::int AS lineas
      FROM pilar_venta_financiera_prenda p
      JOIN pilar_venta_financiera v ON v.tn_order_id = p.tn_order_id
      WHERE ${SIN_REMITO}
        ${periodo}
        ${medio}
        ${dueno}
      GROUP BY 1
      ORDER BY 1
    `),
  ]);
  const linea = lineas[0];
  const cabeza = cabecera[0];
  const costo = costos[0];
  const diasCabecera = input.dueno === "8Q" || input.dueno === "SCNL"
    ? []
    : await prisma.$queryRaw<{ day: string; cobrado: string }[]>(Prisma.sql`
        SELECT v.fecha_venta::text AS day, coalesce(sum(v.total_cobrado), 0)::text AS cobrado
        FROM pilar_venta_financiera v
        WHERE ${SIN_REMITO}
          ${periodo}
          ${medio}
        GROUP BY 1
      `);
  const cobradoPorDia = new Map(diasCabecera.map((fila) => [fila.day.slice(0, 10), pesos(fila.cobrado)]));
  return {
    ordenes: Number(linea?.ordenes ?? 0),
    lineas: Number(linea?.lineas ?? 0),
    bruto: pesos(linea?.bruto),
    descuentos: pesos(linea?.descuentos),
    netoComercial: pesos(linea?.neto),
    netoReal: pesos(linea?.real),
    costoMp: pesos(linea?.costo_mp),
    unidades: Number(linea?.unidades ?? 0),
    unidades8q: Number(linea?.unidades_8q ?? 0),
    unidadesScnl: Number(linea?.unidades_scnl ?? 0),
    logisticaLineas: pesos(linea?.logistica),
    logisticaCabecera: input.dueno === "8Q" || input.dueno === "SCNL" ? pesos(linea?.logistica) : pesos(cabeza?.logistica),
    envioCliente: input.dueno === "8Q" || input.dueno === "SCNL" ? 0 : pesos(cabeza?.cliente),
    cobrado: input.dueno === "8Q" || input.dueno === "SCNL" ? 0 : pesos(cabeza?.cobrado),
    unidadesConCosto: Number(costo?.con_costo ?? 0),
    cmv: costo?.cmv == null ? null : pesos(costo.cmv),
    owners: owners.map((fila) => fila.owner),
    dias: dias.map((fila) => {
      const day = String(fila.day).slice(0, 10);
      return {
        day,
        ordenes: Number(fila.ordenes ?? 0),
        cobrado: cobradoPorDia.get(day) ?? 0,
        lineas: Number(fila.lineas ?? 0),
        descuentos: pesos(fila.descuentos),
        logistica: pesos(fila.logistica),
      };
    }),
  };
}

export { APORTE_CERO };

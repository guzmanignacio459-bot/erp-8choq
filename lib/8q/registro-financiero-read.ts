import { Prisma } from "@prisma/client";

import { maskDatabaseUrl } from "@/lib/db/assert-staging";
import { getPrisma } from "@/lib/db/prisma";
import { secretoConfigurado } from "./acceso";
import { cents } from "./pilar-finance";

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

export async function loadRegistroFinanciero(input: { acceso?: boolean }): Promise<RegistroFinancieroVista> {
  if (!autorizado(input.acceso === true)) return VACIO;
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
        ), 0)::int AS unidades,
        coalesce((
          SELECT count(*)::int
          FROM pilar_venta_financiera_prenda p
          JOIN pilar_venta_financiera v ON v.tn_order_id = p.tn_order_id
          WHERE p.sku_maestro = 'ausente' AND v.estado_vinculo = 'abierto'
        ), 0)::int AS ausentes,
        max(creado_en)::text AS actualizado
      FROM pilar_venta_financiera
      WHERE estado_vinculo = 'abierto'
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

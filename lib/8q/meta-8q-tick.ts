import pg from "pg";

import {
  cabeEnRecuperacion,
  diaCalendario,
  fichaCuentaMeta8q,
  guardarMetricasMeta8q,
  leerRangoMeta8q,
  periodoMeta,
  UPSERT_AUDITORIA,
  UPSERT_CURSOR,
} from "./meta-8q.ts";
import { CUENTAS_8Q, ventanaAutomatica } from "./meta-8q-cron.ts";

const STAGING_HOST = "ep-spring-frog-acago22x-pooler.sa-east-1.aws.neon.tech";

export type ResultadoCuenta = {
  id: string;
  ok: boolean;
  error?: "sin_cursor" | "ocupada" | "lectura" | "vacio";
  since?: string;
  until?: string;
  filas?: number;
  zona?: string;
  moneda?: string;
};

export type TickMeta =
  | { ok: true; since: string; until: string; filas: number; cuentas: ResultadoCuenta[] }
  | { ok: false; error: "base" | "sin_cursor" | "ocupada" | "lectura" | "vacio"; cuentas: ResultadoCuenta[] };

function baseAutorizada(url: string): boolean {
  try {
    const parsed = new URL(url.replace(/^postgres(ql)?:/, "http:"));
    return parsed.hostname === STAGING_HOST && parsed.pathname.replace(/^\//, "") === "neondb";
  } catch {
    return false;
  }
}

function cerrar(cuentas: ResultadoCuenta[]): TickMeta {
  const mal = cuentas.filter((cuenta) => !cuenta.ok);
  const bien = cuentas.filter((cuenta) => cuenta.ok);
  const filas = bien.reduce((total, cuenta) => total + (cuenta.filas ?? 0), 0);
  const ref = bien[0];
  if (mal.length === 0 && ref?.since && ref.until) {
    return { ok: true, since: ref.since, until: ref.until, filas, cuentas };
  }
  const error = mal.every((cuenta) => cuenta.error === "ocupada")
    ? "ocupada"
    : mal.find((cuenta) => cuenta.error && cuenta.error !== "ocupada")?.error ?? "lectura";
  return { ok: false, error, cuentas };
}

async function sincronizarUna(
  pool: pg.Pool,
  env: Record<string, string | undefined>,
  cuenta: string
): Promise<ResultadoCuenta> {
  const ficha = await fichaCuentaMeta8q(env, cuenta);
  if (!ficha.ok) return { id: cuenta, ok: false, error: "lectura" };
  const hoy = diaCalendario(new Date(), ficha.zona);
  const desdeCreacion = diaCalendario(new Date(ficha.creada), ficha.zona);
  const client = await pool.connect();
  let bloqueada = false;
  try {
    const locked = await client.query<{ last_day: string | null; token_expires_on: string | null }>(
      `UPDATE meta_8q_sync_cursor
       SET lock_until = now() + interval '4 minutes', last_status = 'corriendo', last_error = NULL
       WHERE ad_account_id = $1
         AND (lock_until IS NULL OR lock_until < now())
       RETURNING last_day::text, token_expires_on::text`,
      [cuenta]
    );
    let ultimo = "";
    let vence: string | null = null;
    if (locked.rowCount === 1) {
      bloqueada = true;
      ultimo = (locked.rows[0].last_day ?? "").slice(0, 10);
      vence = (locked.rows[0].token_expires_on ?? "").slice(0, 10) || null;
    } else {
      const existe = await client.query("SELECT 1 FROM meta_8q_sync_cursor WHERE ad_account_id = $1", [cuenta]);
      if ((existe.rowCount ?? 0) > 0) return { id: cuenta, ok: false, error: "ocupada", zona: ficha.zona, moneda: ficha.moneda };
      if (!cabeEnRecuperacion(desdeCreacion, hoy)) {
        return { id: cuenta, ok: false, error: "sin_cursor", zona: ficha.zona, moneda: ficha.moneda };
      }
      const insertado = await client.query(
        `INSERT INTO meta_8q_sync_cursor (ad_account_id, last_day, updated_at, lock_until, last_status, last_error)
         VALUES ($1, NULL, now(), now() + interval '4 minutes', 'corriendo', NULL)
         ON CONFLICT (ad_account_id) DO NOTHING`,
        [cuenta]
      );
      if (insertado.rowCount !== 1) return { id: cuenta, ok: false, error: "ocupada", zona: ficha.zona, moneda: ficha.moneda };
      bloqueada = true;
    }

    const ventana = ultimo
      ? ventanaAutomatica(ultimo, hoy)
      : cabeEnRecuperacion(desdeCreacion, hoy)
        ? { since: desdeCreacion, until: hoy }
        : null;
    if (!ventana) return { id: cuenta, ok: false, error: "sin_cursor", zona: ficha.zona, moneda: ficha.moneda };

    const diarias = await leerRangoMeta8q({ env, since: ventana.since, until: ventana.until, nivel: "account", cuenta });
    const resumen = await leerRangoMeta8q({ env, since: ventana.since, until: ventana.until, nivel: "account", resumen: true, cuenta });
    const campanas = await leerRangoMeta8q({ env, since: ventana.since, until: ventana.until, nivel: "campaign", cuenta });
    if (!diarias.ok || !resumen.ok || !campanas.ok) return { id: cuenta, ok: false, error: "lectura", zona: ficha.zona, moneda: ficha.moneda };
    const rango = periodoMeta(resumen.filas);

    await client.query("BEGIN");
    const guardado = diarias.filas.length
      ? await guardarMetricasMeta8q({
          confirmar: true,
          cuenta,
          filas: [...diarias.filas, ...campanas.filas.filter((fila) => fila.gasto > 0)],
          zona: ficha.zona,
          hoy,
          ejecutar: async (sql, params) => {
            await client.query(sql, params);
          },
        })
      : { estado: "vacio" as const, filas: 0 };
    if (rango) {
      await client.query(UPSERT_AUDITORIA, [cuenta, ventana.since, ventana.until, rango.gasto, rango.compras, rango.valorCompras, "multiple"]);
    }
    await client.query(UPSERT_CURSOR, [cuenta, ventana.until, vence]);
    await client.query(
      `UPDATE meta_8q_sync_cursor
       SET lock_until = NULL, last_status = 'ok', last_error = NULL
       WHERE ad_account_id = $1`,
      [cuenta]
    );
    await client.query("COMMIT");
    bloqueada = false;
    return {
      id: cuenta,
      ok: true,
      since: ventana.since,
      until: ventana.until,
      filas: guardado.filas,
      zona: ficha.zona,
      moneda: ficha.moneda,
    };
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return { id: cuenta, ok: false, error: "lectura", zona: ficha.zona, moneda: ficha.moneda };
  } finally {
    if (bloqueada) {
      await client.query(
        `UPDATE meta_8q_sync_cursor
         SET lock_until = NULL, last_status = 'error', last_error = 'lectura'
         WHERE ad_account_id = $1`,
        [cuenta]
      ).catch(() => undefined);
    }
    client.release();
  }
}

export async function correrTickMeta8q(env: Record<string, string | undefined>): Promise<TickMeta> {
  const url = (env.DATABASE_URL ?? "").trim();
  if (!baseAutorizada(url)) return { ok: false, error: "base", cuentas: [] };
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  const cuentas: ResultadoCuenta[] = [];
  try {
    for (const cuenta of CUENTAS_8Q) {
      cuentas.push(await sincronizarUna(pool, env, cuenta));
    }
    return cerrar(cuentas);
  } finally {
    await pool.end();
  }
}

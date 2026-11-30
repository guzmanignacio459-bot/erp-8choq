import { readFileSync } from "node:fs";
import pg from "pg";

const ENV = "/Applications/Shelby Company copy/Proyectos-8CHOQ/nextjs-boilerplate/.env.local";
const HOST = "ep-spring-frog-acago22x-pooler.sa-east-1.aws.neon.tech";
const SQL = new URL("./sql/2026-11-30-pilar-venta-financiera.sql", import.meta.url);
const ORDEN = "prueba-vinculo-fase13";

function mapa(path: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const cut = trimmed.indexOf("=");
    let value = trimmed.slice(cut + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    env[trimmed.slice(0, cut)] = value;
  }
  return env;
}

const env = mapa(ENV);
const url = new URL(env.DATABASE_URL.replace(/^postgres(ql)?:/, "http:"));
if (url.hostname !== HOST) {
  console.log("base no autorizada");
  process.exit(2);
}
const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 1 });
const antes = await pool.query("SELECT count(*)::int AS remitos FROM pilar_remitos");
await pool.query(readFileSync(SQL, "utf8"));
const client = await pool.connect();
let vinculado = false;
let duplicado = false;
let remitoCreado = false;
try {
  await client.query("BEGIN");
  await client.query(
    `INSERT INTO pilar_venta_financiera (
      tn_order_id, fecha_venta, id_remito, medio_pago, total_cobrado, descuento, logistica, envio_cliente,
      neto_comercial, comision, neto_real, estado_conciliacion, inventario_tiendanube, inventario_pilar
    ) VALUES ($1, '2026-11-30', $2, 'transferencia', 100, 0, 0, 0, 100, 0.60, 99.40, 'conciliada', 'descontado', 'pendiente')`,
    [ORDEN, `F-${ORDEN}`]
  );
  await client.query(
    `INSERT INTO pilar_remitos (id, id_remito, sheet_name, sheet_row, source_hash, read_at, tn_link, completitud, tn_order_id)
     VALUES (gen_random_uuid(), $1, 'prueba', -1, 'prueba', now(), 'prueba', 'completo', $2)`,
    [`R-${ORDEN}`, ORDEN]
  );
  remitoCreado = true;
  const vinculo = await client.query("SELECT estado_vinculo, id_remito_pilar FROM pilar_venta_financiera WHERE tn_order_id = $1", [ORDEN]);
  vinculado = vinculo.rows[0]?.estado_vinculo === "vinculado" && vinculo.rows[0]?.id_remito_pilar === `R-${ORDEN}`;
  try {
    await client.query(
      `INSERT INTO pilar_venta_financiera (
        tn_order_id, fecha_venta, id_remito, medio_pago, total_cobrado, descuento, logistica, envio_cliente,
        neto_comercial, estado_conciliacion, inventario_tiendanube, inventario_pilar
      ) VALUES ($1, '2026-11-30', $2, 'transferencia', 100, 0, 0, 0, 100, 'pendiente', 'descontado', 'pendiente')`,
      [ORDEN, `F-${ORDEN}-2`]
    );
  } catch (error) {
    duplicado = error instanceof Error && /duplicate key|llave duplicada|unique/i.test(error.message);
  }
  await client.query("ROLLBACK");
} finally {
  client.release();
}
const despues = await pool.query(`
  SELECT (SELECT count(*)::int FROM pilar_remitos) AS remitos,
         (SELECT count(*)::int FROM pilar_venta_financiera) AS financieras
`);
await pool.end();
const conserva = despues.rows[0].remitos === antes.rows[0].remitos && Number(despues.rows[0].financieras) === 0;
console.log(`remito_creado=${remitoCreado} vinculado=${vinculado} duplicado_financiero=${duplicado} rollback_conserva=${conserva} remitos=${despues.rows[0].remitos}`);
if (!remitoCreado || !vinculado || !duplicado || !conserva) process.exit(4);

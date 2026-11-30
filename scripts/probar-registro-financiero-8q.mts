import { readFileSync } from "node:fs";
import pg from "pg";

import { validarCredencial8q, leerPagosDeOrden } from "../lib/8q/mercadopago-8q.ts";
import { armarRegistro, medioDeTexto, type PagoLeido, type VentaRegistro } from "../lib/8q/registro-financiero.ts";

const ENV = "/Applications/Shelby Company copy/Proyectos-8CHOQ/nextjs-boilerplate/.env.local";
const HOST = "ep-spring-frog-acago22x-pooler.sa-east-1.aws.neon.tech";
const SQL = new URL("./sql/2026-11-30-pilar-venta-financiera.sql", import.meta.url);
const ESPERADO = { pedidos: 39, lineas: 118, unidades: 119, total: 6011215.02 };
const LOTE = ["2131147797", "2130275449", "2130154795", "2129243315", "2127524833", "2128580870", "2128387258", "2128127400", "2128108880", "2131083434", "2130184890", "2130803182", "2130789015", "2130710056", "2130522070", "2130354892", "2130124667", "2130085693", "2130030236", "2129254909", "2129905473", "2129736866", "2129571010", "2129472431", "2129241248", "2128679850", "2128406707", "2127365313", "2128299408", "2128179326", "2121622379", "2128034799", "2098142974", "2127968867", "2127004054", "2125591857", "2094145246", "2127361066", "2127047118"];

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

function numero(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function fechaArgentina(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

function centavos(value: number): number {
  return Math.round(value * 100);
}

async function pedidosPagados(env: Record<string, string>): Promise<Record<string, unknown>[]> {
  const store = env.TIENDANUBE_STORE_ID;
  const token = env.TIENDANUBE_ACCESS_TOKEN;
  const base = (env.TIENDANUBE_API_URL || "https://api.tiendanube.com/v1").replace(/\/$/, "");
  const orders: Record<string, unknown>[] = [];
  for (let page = 1; page <= 20; page += 1) {
    const query = new URLSearchParams({ payment_status: "paid", page: String(page), per_page: "50", created_at_min: "2026-11-20T00:00:00-03:00" });
    const response = await fetch(`${base}/${store}/orders?${query}`, {
      headers: { Authentication: `bearer ${token}`, "User-Agent": env.TIENDANUBE_USER_AGENT || "8Q", Accept: "application/json" },
    });
    if (!response.ok) throw new Error(`tiendanube_http_${response.status}`);
    const batch = (await response.json()) as Record<string, unknown>[];
    if (!Array.isArray(batch) || !batch.length) break;
    orders.push(...batch);
    if (batch.length < 50) break;
  }
  return orders.filter((order) => String(order.payment_status ?? "") === "paid" && fechaArgentina(String(order.created_at ?? "")) >= "2026-11-20");
}

function ventaDeOrden(order: Record<string, unknown>, pagos: PagoLeido[] | undefined): VentaRegistro {
  const products = Array.isArray(order.products) ? order.products as Record<string, unknown>[] : [];
  const texto = [
    order.gateway,
    order.gateway_name,
    (order.payment_details as { method?: string; payment_method?: string } | undefined)?.method,
    (order.payment_details as { payment_method?: string } | undefined)?.payment_method,
  ].map((item) => String(item ?? "")).join(" ");
  const subtotal = numero(order.subtotal ?? order.subtotal_price);
  const total = numero(order.total ?? order.total_price);
  const envioCliente = numero(order.shipping_cost_customer);
  const descuentoCampo = numero(order.discount ?? order.discount_total);
  const descuento = descuentoCampo || Math.max(0, (centavos(subtotal + envioCliente - total)) / 100);
  return armarRegistro({
    tnOrderId: String(order.id ?? ""),
    fechaVenta: fechaArgentina(String(order.created_at ?? "")),
    medio: medioDeTexto(texto),
    descuento,
    logistica: numero(order.shipping_cost_owner),
    envioCliente,
    totalCobrado: total,
    lineas: products.map((product) => ({
      sku: String(product.sku ?? product.variant_sku ?? "").trim(),
      cantidad: Number(product.quantity ?? 0),
      precioUnitario: numero(product.price ?? product.unit_price),
    })).filter((linea) => linea.sku && linea.cantidad > 0),
    pagos,
  });
}

async function insertar(client: pg.PoolClient, venta: VentaRegistro): Promise<"nueva" | "existente"> {
  const ya = await client.query(
    "SELECT 1 FROM pilar_venta_financiera WHERE tn_order_id = $1 UNION ALL SELECT 1 FROM pilar_remitos WHERE tn_order_id = $1 AND duplicado = false LIMIT 1",
    [venta.tnOrderId]
  );
  if (ya.rowCount) return "existente";
  await client.query(
    `INSERT INTO pilar_venta_financiera (
      tn_order_id, fecha_venta, id_remito, medio_pago, total_cobrado, descuento, logistica, envio_cliente,
      neto_comercial, comision, neto_real, estado_conciliacion, inventario_tiendanube, inventario_pilar, motivo
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'descontado','pendiente',$13)`,
    [
      venta.tnOrderId, venta.fechaVenta, venta.idRemito, venta.medio, venta.totalCobrado, venta.descuento,
      venta.logistica, venta.envioCliente, venta.netoComercial, venta.comision, venta.netoReal,
      venta.estadoConciliacion, venta.motivo,
    ]
  );
  for (const linea of venta.prendas) {
    await client.query(
      `INSERT INTO pilar_venta_financiera_prenda (
        tn_order_id, linea, sku, cantidad, owner, precio_unitario, descuento_asignado, logistica_asignada,
        neto_comercial, comision_asignada, neto_real, sku_maestro, inventario_pilar
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'pendiente')`,
      [
        venta.tnOrderId, linea.linea, linea.sku, linea.cantidad, linea.owner, linea.precioUnitario,
        linea.descuentoAsignado, linea.logisticaAsignada, linea.netoComercial, linea.comisionAsignada,
        linea.netoReal, linea.skuMaestro,
      ]
    );
  }
  return "nueva";
}

const env = mapa(ENV);
const url = new URL((env.DATABASE_URL || "").replace(/^postgres(ql)?:/, "http:"));
if (url.hostname !== HOST || url.pathname.replace(/^\//, "") !== "neondb") {
  console.log("base no autorizada");
  process.exit(2);
}

let credencial = (env.MP_8Q_ACCESS_TOKEN || "").trim() ? "local" : "ausente";
const tokenMp = (env.MP_8Q_ACCESS_TOKEN || "").trim();

const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 1 });
const antes = await pool.query(`
  SELECT (SELECT count(*)::int FROM pilar_remitos) AS remitos,
         (SELECT count(*)::int FROM pilar_prendas) AS prendas,
         (SELECT coalesce(sum(neto_prenda_real), 0)::text FROM pilar_prendas) AS neto
`);
await pool.query(readFileSync(SQL, "utf8"));
const ordenes = await pedidosPagados(env);
const ids = ordenes.map((order) => String(order.id));
const stockAntes = await pool.query("SELECT count(*)::int AS n FROM stock_movements WHERE tn_order_id = ANY($1::text[])", [ids]);

let cuenta: { presente: boolean; cuentaComercial: boolean | null; http: number | null } = { presente: false, cuentaComercial: null, http: null };
const pagosPorOrden = new Map<string, PagoLeido[]>();
if (tokenMp) {
  try {
    cuenta = await validarCredencial8q(tokenMp);
    if (cuenta.cuentaComercial) {
      for (const order of ordenes) {
        const texto = String(order.gateway ?? "");
        if (medioDeTexto(texto) === "transferencia") continue;
        pagosPorOrden.set(String(order.id), await leerPagosDeOrden(String(order.id), tokenMp));
      }
    }
  } catch (error) {
    credencial = error instanceof Error ? error.message : "lectura_fallida";
  }
}

const ventas = ordenes.map((order) => ventaDeOrden(order, pagosPorOrden.get(String(order.id))));
const lineas = ventas.reduce((acc, venta) => acc + venta.prendas.length, 0);
const unidades = ventas.reduce((acc, venta) => acc + venta.prendas.reduce((sum, linea) => sum + linea.cantidad, 0), 0);
const total = centavos(ventas.reduce((acc, venta) => acc + venta.totalCobrado, 0)) / 100;
const conciliadas = ventas.filter((venta) => venta.estadoConciliacion === "conciliada");
const pendientes = ventas.filter((venta) => venta.estadoConciliacion === "pendiente");
const comision = centavos(conciliadas.reduce((acc, venta) => acc + (venta.comision ?? 0), 0)) / 100;
const netoReal = centavos(conciliadas.reduce((acc, venta) => acc + (venta.netoReal ?? 0), 0)) / 100;
const transferencias = ventas.filter((venta) => venta.medio === "transferencia");
const ausente = ventas.some((venta) => venta.prendas.some((linea) => linea.sku === "MU0185-XL" && linea.skuMaestro === "ausente" && linea.cantidad > 0));

const client = await pool.connect();
let nuevas = 0;
let repetidas = 0;
try {
  await client.query("BEGIN");
  for (const venta of ventas) nuevas += (await insertar(client, venta)) === "nueva" ? 1 : 0;
  for (const venta of ventas) repetidas += (await insertar(client, venta)) === "existente" ? 1 : 0;
  const control = await client.query(`
    SELECT (SELECT count(*)::int FROM pilar_venta_financiera) AS pedidos,
           (SELECT count(*)::int FROM pilar_venta_financiera_prenda) AS lineas,
           (SELECT coalesce(sum(cantidad), 0)::int FROM pilar_venta_financiera_prenda) AS unidades,
           (SELECT count(*)::int FROM stock_movements WHERE tn_order_id = ANY($1::text[])) AS stock
  `, [ids]);
  const fila = control.rows[0];
  console.log(`dentro pedidos=${fila.pedidos} lineas=${fila.lineas} unidades=${fila.unidades} stock=${fila.stock}`);
  await client.query("ROLLBACK");
} finally {
  client.release();
}

const despues = await pool.query(`
  SELECT (SELECT count(*)::int FROM pilar_remitos) AS remitos,
         (SELECT count(*)::int FROM pilar_prendas) AS prendas,
         (SELECT coalesce(sum(neto_prenda_real), 0)::text FROM pilar_prendas) AS neto,
         (SELECT count(*)::int FROM pilar_venta_financiera) AS financieras,
         (SELECT count(*)::int FROM stock_movements WHERE tn_order_id = ANY($1::text[])) AS stock
`, [ids]);
await pool.end();

const conserva = despues.rows[0].remitos === antes.rows[0].remitos
  && despues.rows[0].prendas === antes.rows[0].prendas
  && despues.rows[0].neto === antes.rows[0].neto
  && Number(despues.rows[0].financieras) === 0
  && Number(despues.rows[0].stock) === Number(stockAntes.rows[0].n);
const coincide = ventas.length === ESPERADO.pedidos && lineas === ESPERADO.lineas && unidades === ESPERADO.unidades && centavos(total) === centavos(ESPERADO.total);

const anteriores = ventas.filter((venta) => LOTE.includes(venta.tnOrderId));
const anterioresTotal = centavos(anteriores.reduce((acc, venta) => acc + venta.totalCobrado, 0)) / 100;
const anterioresLineas = anteriores.reduce((acc, venta) => acc + venta.prendas.length, 0);
const anterioresUnidades = anteriores.reduce((acc, venta) => acc + venta.prendas.reduce((sum, linea) => sum + linea.cantidad, 0), 0);
const transferenciasAnteriores = anteriores.filter((venta) => venta.medio === "transferencia" && venta.estadoConciliacion === "conciliada");
const comisionAnterior = centavos(transferenciasAnteriores.reduce((acc, venta) => acc + (venta.comision ?? 0), 0)) / 100;
const fechas = ventas.map((venta) => venta.fechaVenta).sort();
const motivos = new Map<string, number>();
for (const venta of pendientes) motivos.set(venta.motivo ?? "sin motivo", (motivos.get(venta.motivo ?? "sin motivo") ?? 0) + 1);
console.log(`credencial=${credencial} cuenta_comercial=${String(cuenta.cuentaComercial)} http=${String(cuenta.http)}`);
console.log(`lote_anterior presentes=${anteriores.length} lineas=${anterioresLineas} unidades=${anterioresUnidades} total=${anterioresTotal.toFixed(2)} transferencias=${transferenciasAnteriores.length} comision_transferencia=${comisionAnterior.toFixed(2)}`);
console.log(`fechas=${fechas[0] ?? ""}..${fechas.at(-1) ?? ""} nuevos=${ventas.length - anteriores.length}`);
console.log(`motivos=${[...motivos.entries()].map(([motivo, n]) => `${n}:${motivo}`).join(" | ")}`);
console.log(`pedidos=${ventas.length} lineas=${lineas} unidades=${unidades} total=${total.toFixed(2)} coincide_lote=${coincide}`);
console.log(`conciliadas=${conciliadas.length} pendientes=${pendientes.length} transferencias=${transferencias.length}`);
console.log(`comision_conciliada=${comision.toFixed(2)} neto_real_conciliado=${netoReal.toFixed(2)}`);
console.log(`sku_ausente=${ausente} altas=${nuevas} repeticiones=${repetidas}`);
console.log(`rollback_conserva=${conserva} remitos=${despues.rows[0].remitos} financieras=${despues.rows[0].financieras}`);
if (!conserva || nuevas !== ventas.length || repetidas !== ventas.length) process.exit(4);

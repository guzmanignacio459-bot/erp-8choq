import type { PilarSnapshot } from "@/lib/8q/pilar-finance-read";
import type { RegistroFinancieroVista } from "@/lib/8q/registro-financiero-read";
import { metaAtrasada } from "@/lib/8q/meta-8q-cron";

const money = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const integer = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });

function formatMoney(value: number): string {
  return money.format(value);
}

function cantidadLeida(valor: number | null): string {
  return valor == null ? "sin lectura" : integer.format(valor);
}

function horaArgentina(iso: string | null): string {
  if (!iso) return "sin hora de lectura";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "sin hora de lectura";
  return new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Buenos_Aires", dateStyle: "short", timeStyle: "short" }).format(date);
}

function pedidosDe(data: PilarSnapshot): number {
  return data.remitos + data.financierasAbiertas;
}

function roasFinanciero(panel: PilarSnapshot["panel"]): string {
  if (!panel.meta.entraEnElNeto || panel.meta.gasto == null || panel.meta.gasto <= 0) return "No se calcula";
  return (panel.netoPrendas / panel.meta.gasto).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function cpaFinanciero(data: PilarSnapshot): string {
  const pedidos = pedidosDe(data);
  if (!data.panel.meta.entraEnElNeto || data.panel.meta.gasto == null || pedidos <= 0) return "No se calcula";
  return formatMoney(data.panel.meta.gasto / pedidos);
}

function ticketPromedio(data: PilarSnapshot): string {
  const pedidos = pedidosDe(data);
  if (pedidos <= 0) return "Sin pedidos";
  return formatMoney(data.ventas / pedidos);
}

function notaEnvio(panel: PilarSnapshot["panel"], dueno: string): string {
  if (panel.envios.registrado8q == null) return "El envío de la cabecera no se parte por propietario.";
  if (dueno) return `Parte del Shipping Owner Cost asignada a las prendas de ${dueno}. El envío cobrado al cliente queda en la cabecera.`;
  const cliente = panel.envios.cobradoCliente == null ? "" : ` El cliente pagó ${formatMoney(panel.envios.cobradoCliente)} y eso no se resta.`;
  const sinEtiqueta = panel.envios.sinEtiqueta ? ` ${integer.format(panel.envios.sinEtiqueta)} remitos no tienen etiqueta.` : "";
  return `Importe registrado por PILAR desde Tiendanube.${cliente}${sinEtiqueta} La factura del correo sigue vacía.`;
}

export function PilarFilters({
  from,
  to,
  medio,
  dueno,
  methods,
  owners,
  recorte = "",
}: {
  from: string;
  to: string;
  medio: string;
  dueno: string;
  methods: string[];
  owners: string[];
  recorte?: string;
}) {
  return (
    <form
      action="/8q/finanzas"
      method="get"
      className="grid gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:grid-cols-2"
    >
      <label className="grid gap-1 text-xs text-white/50">
        Desde
        <input type="date" name="from" defaultValue={from} required className="h-11 rounded-xl border border-white/10 bg-black px-3 text-sm text-white" />
      </label>
      <label className="grid gap-1 text-xs text-white/50">
        Hasta
        <input type="date" name="to" defaultValue={to} required className="h-11 rounded-xl border border-white/10 bg-black px-3 text-sm text-white" />
      </label>
      <label className="grid gap-1 text-xs text-white/50">
        Canal de cobro
        <select name="medio" defaultValue={medio} className="h-11 rounded-xl border border-white/10 bg-black px-3 text-sm text-white">
          <option value="">Todos</option>
          {methods.map((method) => (
            <option key={method} value={method}>{method}</option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-xs text-white/50">
        Propietario
        <select name="dueno" defaultValue={dueno} className="h-11 rounded-xl border border-white/10 bg-black px-3 text-sm text-white">
          <option value="">Todos</option>
          {owners.map((owner) => (
            <option key={owner} value={owner}>{owner}</option>
          ))}
        </select>
      </label>
      <button type="submit" className="h-11 rounded-xl bg-orange-500 px-4 text-sm font-semibold text-black sm:col-span-2">
        Aplicar
      </button>
      <div className="flex gap-2 overflow-x-auto sm:col-span-2">
        <RecorteLink recorte="hoy" label="Hoy" activo={recorte === "hoy"} medio={medio} dueno={dueno} />
        <RecorteLink recorte="ayer" label="Ayer" activo={recorte === "ayer"} medio={medio} dueno={dueno} />
        <RecorteLink recorte="7d" label="Últimos 7 días" activo={recorte === "7d"} medio={medio} dueno={dueno} />
        <RecorteLink recorte="mes" label="Este mes" activo={recorte === "mes"} medio={medio} dueno={dueno} />
      </div>
      <div className="flex gap-2 overflow-x-auto sm:col-span-2">
        <MonthLink href="/8q/finanzas?from=2026-08-01&to=2026-08-31" label="Agosto" />
        <MonthLink href="/8q/finanzas?from=2026-09-01&to=2026-09-30" label="Septiembre" />
        <MonthLink href="/8q/finanzas?from=2026-10-01&to=2026-10-31" label="Octubre" />
        <MonthLink href="/8q/finanzas?from=2026-11-01&to=2026-11-30" label="Noviembre" />
        <MonthLink href="/8q/finanzas?from=2026-10-01&to=2026-11-30" label="Oct y nov" />
      </div>
    </form>
  );
}

function MonthLink({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} className="shrink-0 rounded-full border border-white/10 px-3 py-2 text-xs text-white/80">
      {label}
    </a>
  );
}

function RecorteLink({
  recorte,
  label,
  activo,
  medio,
  dueno,
}: {
  recorte: string;
  label: string;
  activo: boolean;
  medio: string;
  dueno: string;
}) {
  const query = new URLSearchParams({ recorte });
  if (medio) query.set("medio", medio);
  if (dueno) query.set("dueno", dueno);
  return (
    <a href={`/8q/finanzas?${query}`} className={`shrink-0 rounded-full px-3 py-2 text-xs ${activo ? "bg-orange-500 font-semibold text-black" : "border border-white/10 text-white/80"}`}>
      {label}
    </a>
  );
}

function Metric({ label, value, note, source }: { label: string; value: string; note: string; source: string }) {
  return (
    <article className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <h3 className="text-xs uppercase tracking-[0.14em] text-white/45">{label}</h3>
      <p className="mt-3 text-2xl font-semibold tracking-tight">{value}</p>
      <p className="mt-2 text-sm leading-6 text-white/70">{note}</p>
      <p className="mt-3 text-xs text-white/35">{source}</p>
    </article>
  );
}

export function PilarFinanceView({ data, registro, recorte = "" }: { data: PilarSnapshot; registro: RegistroFinancieroVista; recorte?: string }) {
  const panel = data.panel;
  return (
    <div className="space-y-5 text-white">
      <div className="space-y-1">
        <p className="text-xs uppercase tracking-[0.18em] text-white/40">Rentabilidad</p>
        <h2 className="text-2xl font-semibold tracking-tight">Finanzas</h2>
      </div>

      <PilarFilters from={data.from} to={data.to} medio={data.medio} dueno={data.dueno} methods={data.methods} owners={data.owners} recorte={recorte} />

      {registro.sincronizacion.ajustes != null && registro.sincronizacion.ajustes > 0 ? (
        <p className="rounded-2xl border border-orange-300/40 bg-orange-500/15 px-4 py-3 text-sm text-orange-100">
          Alerta financiera: {integer.format(registro.sincronizacion.ajustes)} ajustes pendientes de aplicar. Una devolución o un contracargo no reescribe la venta conciliada. El neto parcial no está cerrado.
        </p>
      ) : null}
      <EstadoFuentes data={data} registro={registro} />
      <RegistroSeparado registro={registro} />

      <section className="rounded-3xl border border-orange-400/30 bg-gradient-to-b from-orange-500/15 to-transparent p-5">
        <p className="text-xs uppercase tracking-[0.16em] text-orange-200/80">{panel.resultadoConocido == null ? "Neto antes de la publicidad compatible" : "Dinero restante"}</p>
        <p className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">{formatMoney(panel.resultadoConocido ?? panel.netoAntesDeMeta)}</p>
        <p className="mt-3 max-w-xl text-sm leading-6 text-white/70">
          Neto real de prendas {formatMoney(panel.netoPrendas)}, menos la logística a cargo de 8Q y el gasto de Meta en día argentino.
          Las comisiones ya están dentro de ese neto y no se restan otra vez.
          {panel.resultadoConocido == null
            ? panel.meta.gasto == null
              ? " No hay gasto en día argentino para este recorte. El gasto de otra zona, si existe, queda aparte y no se suma."
              : " La publicidad se muestra al lado y no se resta: el filtro parte las ventas y el gasto no se puede partir."
            : " Este número resta solo el gasto compatible y la fabricación que ya tiene snapshot. Lo que no tiene costo no vale cero. No es la ganancia final."}
          {data.metaGastoResidual != null ? ` Gasto residual de otra zona: ${formatMoney(data.metaGastoResidual)}. ${data.metaAviso}` : ""}
          {registro.sincronizacion.ajustes != null && registro.sincronizacion.ajustes > 0
            ? " Hay ajustes financieros pendientes de aplicar, así que este neto no queda cerrado."
            : ""}
        </p>
        <p className="mt-3 text-xs text-white/45">
          {integer.format(data.remitos)} remitos · {integer.format(data.remitos + data.financierasAbiertas)} pedidos · {integer.format(data.prendas)} prendas · {integer.format(panel.costoProductos.unidades)} unidades · {panel.cierra ? "la cuenta cierra" : "la cuenta no cierra"}
          {data.financierasAbiertas ? ` · ${integer.format(data.financierasAbiertas)} ventas financieras abiertas, incluidas una vez` : ""}
          {data.dueno ? ` · solo ${data.dueno}` : ""}
        </p>
      </section>

      <section className="space-y-3 rounded-2xl border border-white/10 p-4">
        <h3 className="text-lg font-semibold">Gasto de Meta por cuenta</h3>
        {data.metaCuentas.length === 0 ? (
          <p className="text-sm text-white/60">No hay días leídos en este recorte. No se muestra cero.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {data.metaCuentas.map((cuenta) => (
              <li key={`${cuenta.id}-${cuenta.zona}-${cuenta.moneda}`} className="rounded-xl border border-white/10 px-3 py-2">
                <span className="font-medium">{cuenta.nombre}</span>
                {" · "}{formatMoney(cuenta.gasto)}
                {" · "}{cuenta.moneda || "sin moneda"}
                {" · "}{cuenta.zona}
                {cuenta.compatible ? " · entra en el total" : " · no se suma al día argentino"}
                {cuenta.diaAbierto ? ` · día abierto ${cuenta.diaAbierto}` : ""}
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-white/40">{data.metaAviso} Sincronizado {horaArgentina(data.metaLeidoEl)}.</p>
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Metric label="Facturación efectiva" value={formatMoney(data.ventas)} note={data.dueno ? "Con propietario, el total cobrado de la cabecera no se parte." : "Total de la venta. No es el precio de lista y no incluye un envío aparte de ese total."} source="total_final de PILAR + total cobrado del registro abierto" />
        <Metric label="Comisiones y financiación" value={formatMoney(panel.costosMp)} note={`Costo de Mercado Pago ya asignado a la prenda. El 0,6 % de las transferencias es ${formatMoney(panel.deduccionTransferencia)} y ya está dentro del neto, así que no se suma acá.`} source="mp_total_cost_real y comisión asignada" />
        <Metric label="Neto real de prendas" value={formatMoney(panel.netoPrendas)} note="Después de descuento, comisión y el 0,6 %. No resta logística ni publicidad." source="neto real de la prenda" />
        <Metric
          label="Logística"
          value={panel.envios.registrado8q == null ? "Sin datos suficientes" : formatMoney(panel.envios.registrado8q)}
          note={notaEnvio(panel, data.dueno)}
          source={panel.envios.corte === "prenda" ? "shipping_asignado" : "shipping_owner_cost"}
        />
        <Metric
          label="Gasto total de Meta"
          value={panel.meta.gasto == null ? "Sin día argentino" : formatMoney(panel.meta.gasto)}
          note={panel.meta.gasto == null
            ? `No hay gasto en pesos con día de Argentina. Residual ${data.metaGastoResidual == null ? "sin dato" : formatMoney(data.metaGastoResidual)}. ${data.metaAviso}`
            : `Días cerrados ${data.metaGastoCerrado == null ? "ninguno" : formatMoney(data.metaGastoCerrado)}. Día en curso ${data.metaGastoAbierto == null ? "ninguno" : formatMoney(data.metaGastoAbierto)}. Residual de otra zona ${data.metaGastoResidual == null ? "ninguno" : formatMoney(data.metaGastoResidual)}. ${data.metaAviso}`}
          source={`${data.metaZona} · sincronizado ${horaArgentina(data.metaLeidoEl)}`}
        />
        <Metric
          label="Costos de fabricación conocidos"
          value={panel.costoProductos.monto == null ? "Sin costo registrado" : formatMoney(panel.costoProductos.monto)}
          note={`${panel.costoProductos.unidadesConCosto === 0 ? "Ninguna unidad tiene snapshot de costo." : `${integer.format(panel.costoProductos.unidadesConCosto)} unidades con costo congelado.`} ${integer.format(panel.costoProductos.unidadesSinCosto)} sin costo. Cobertura ${integer.format(Math.round(panel.costoProductos.cobertura * 100))} %. ${panel.costoProductos.estado === "completo" ? "Cobertura completa." : "Lo que falta no se toma como cero."}`}
          source="pilar_prenda_costo, snapshot de remitos y de ventas financieras"
        />
        <Metric
          label="Dinero restante"
          value={panel.resultadoConocido == null ? "Sin publicidad compatible" : formatMoney(panel.resultadoConocido)}
          note={panel.costoProductos.unidadesConCosto === 0
            ? "No se restó fabricación: no hay snapshot. Resta el gasto compatible y la logística. No es la ganancia final."
            : "Resta la fabricación que ya tiene snapshot y el gasto en día argentino. Las unidades sin costo siguen afuera. No es la ganancia final."}
          source="neto real − logística − Meta compatible − fabricación conocida"
        />
        <Metric
          label="ROAS financiero"
          value={roasFinanciero(panel)}
          note="Neto real de prendas ÷ gasto compatible. No usa el valor de compra de Meta ni el gasto de otra zona."
          source="neto_prenda_real / gasto en día argentino"
        />
        <Metric label="Pedidos" value={integer.format(pedidosDe(data))} note={`${integer.format(data.remitos)} remitos y ${integer.format(data.financierasAbiertas)} ventas financieras abiertas. Una orden que ya está en PILAR no se cuenta dos veces.`} source="remitos + registro abierto" />
        <Metric label="CPA financiero" value={cpaFinanciero(data)} note="Gasto compatible ÷ pedidos. No usa las compras que atribuye Meta." source="gasto en día argentino / pedidos" />
        <Metric label="Ticket promedio" value={ticketPromedio(data)} note="Facturación efectiva ÷ pedidos." source="total cobrado / pedidos" />
        <Metric label="Ventas brutas" value={formatMoney(panel.ventasBrutas)} note="Precio de lista por cantidad, antes del descuento. No es la facturación efectiva." source="precio unitario × cantidad" />
        <Metric label="Transferencias" value={formatMoney(panel.deduccionTransferencia)} note="El 0,6 % ya está dentro del neto real de la prenda. No se resta otra vez." source="neto de prenda − neto real − costo de Mercado Pago" />
        <Metric
          label="ROAS atribuido"
          value={panel.meta.roas == null ? "Sin dato" : String(panel.meta.roas)}
          note="Valor de compras que atribuye Meta ÷ gasto compatible. No es el ROAS financiero."
          source="purchase value / spend"
        />
        <Metric
          label="Resultado con cobertura completa"
          value={panel.resultadoDirecto == null ? "Incompleto" : formatMoney(panel.resultadoDirecto)}
          note="Aparece solo cuando todas las unidades tienen costo y la publicidad entra en el neto. Mientras falte una, no hay beneficio definitivo."
          source="neto después de Meta − costo registrado"
        />
        <Metric label="Margen por producto" value="No se calcula" note="Falta el costo de cada variante. El precio de venta no se usa como costo." source="margen bloqueado" />
      </section>

      <p className="text-sm leading-6 text-white/55">
        Dinero restante = neto real de prendas − logística a cargo de 8Q − gasto de Meta en día argentino − fabricación conocida. Comisiones y el 0,6 % ya están en el neto real. Un día de otra zona no entra en esa resta.
        {data.run ? ` Corrida ${data.run.id}.` : ""}
      </p>

      {data.metaSerie.length > 0 ? (
        <section className="space-y-3">
          <h3 className="text-lg font-semibold">Gasto por día argentino</h3>
          <p className="text-sm leading-6 text-white/55">Lectura {horaArgentina(data.metaLeidoEl)}, hora de Argentina. El día marcado sigue abierto y puede cambiar.</p>
          <div className="overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full min-w-[420px] text-left text-sm">
              <thead className="text-xs uppercase text-white/40">
                <tr>
                  <th className="px-3 py-3 font-medium">Día publicitario</th>
                  <th className="px-3 py-3 font-medium">Gasto</th>
                  <th className="px-3 py-3 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody>
                {data.metaSerie.map((dia) => (
                  <tr key={dia.dia} className="border-t border-white/10">
                    <td className="px-3 py-3">{dia.dia}</td>
                    <td className="px-3 py-3">{formatMoney(dia.gasto)}</td>
                    <td className="px-3 py-3">{dia.abierto ? "En curso" : "Cerrado"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {data.metaSerieResidual.length > 0 ? (
        <section className="space-y-3">
          <h3 className="text-lg font-semibold">Gasto residual de otra zona</h3>
          <p className="text-sm leading-6 text-white/55">Estos días no son el día comercial argentino. Están leídos y no entran en el gasto total ni en el dinero restante.</p>
          <div className="overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full min-w-[420px] text-left text-sm">
              <thead className="text-xs uppercase text-white/40">
                <tr>
                  <th className="px-3 py-3 font-medium">Etiqueta de la cuenta</th>
                  <th className="px-3 py-3 font-medium">Gasto</th>
                  <th className="px-3 py-3 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody>
                {data.metaSerieResidual.map((dia) => (
                  <tr key={dia.dia} className="border-t border-white/10">
                    <td className="px-3 py-3">{dia.dia}</td>
                    <td className="px-3 py-3">{formatMoney(dia.gasto)}</td>
                    <td className="px-3 py-3">{dia.abierto ? "En curso" : "Cerrado"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {data.metaCampanas.length > 0 ? (
        <section className="space-y-3">
          <h3 className="text-lg font-semibold">Campañas con gasto</h3>
          <p className="text-sm leading-6 text-white/55">Suma de los días de cada campaña. Es un desglose: no se suma al gasto de la cuenta.</p>
          <div className="overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-xs uppercase text-white/40">
                <tr>
                  <th className="px-3 py-3 font-medium">Campaña</th>
                  <th className="px-3 py-3 font-medium">Gasto</th>
                  <th className="px-3 py-3 font-medium">Compras</th>
                  <th className="px-3 py-3 font-medium">Valor</th>
                  <th className="px-3 py-3 font-medium">Impresiones</th>
                  <th className="px-3 py-3 font-medium">Clics</th>
                  <th className="px-3 py-3 font-medium">CPA</th>
                  <th className="px-3 py-3 font-medium">ROAS</th>
                </tr>
              </thead>
              <tbody>
                {data.metaCampanas.map((campana) => (
                  <tr key={campana.id} className="border-t border-white/10">
                    <td className="px-3 py-3">{campana.nombre}</td>
                    <td className="px-3 py-3">{formatMoney(campana.gasto)}</td>
                    <td className="px-3 py-3">{integer.format(campana.compras)}</td>
                    <td className="px-3 py-3">{formatMoney(campana.valorCompras)}</td>
                    <td className="px-3 py-3">{integer.format(campana.impresiones)}</td>
                    <td className="px-3 py-3">{integer.format(campana.clics)}</td>
                    <td className="px-3 py-3">{campana.cpa == null ? "sin compras" : formatMoney(campana.cpa)}</td>
                    <td className="px-3 py-3">{campana.roas ?? "sin gasto"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className="rounded-2xl border border-white/10 p-4">
        <h3 className="text-sm text-white/50">Total cobrado</h3>
        <p className="mt-2 text-2xl font-semibold">{formatMoney(data.cobros)}</p>
        <p className="mt-2 text-sm leading-6 text-white/60">
          {integer.format(data.cobroRemitos)} remitos acreditados en el período. Es otro recorte: no se suma ni se resta del neto de venta.
        </p>
      </section>

      <section className="space-y-3">
        <h3 className="text-lg font-semibold">Ventas por fecha de venta</h3>
        <div className="overflow-x-auto rounded-erp border border-erp-border">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-erp-bg-elevated text-xs uppercase text-erp-fg-muted">
              <tr>
                <th className="px-3 py-3 font-medium">Día</th>
                <th className="px-3 py-3 font-medium">Remitos</th>
                <th className="px-3 py-3 font-medium">Ventas</th>
                <th className="px-3 py-3 font-medium">Prendas</th>
                <th className="px-3 py-3 font-medium">Descuentos</th>
                <th className="px-3 py-3 font-medium">Envíos</th>
              </tr>
            </thead>
            <tbody>
              {data.saleDays.map((day) => (
                <tr key={day.day} className="border-t border-erp-border-subtle">
                  <td className="px-3 py-3 font-mono text-xs">{day.day}</td>
                  <td className="px-3 py-3">{integer.format(day.remitos)}</td>
                  <td className="px-3 py-3">{formatMoney(day.ventas)}</td>
                  <td className="px-3 py-3">{integer.format(day.prendas)}</td>
                  <td className="px-3 py-3">{formatMoney(day.descuentos)}</td>
                  <td className="px-3 py-3">{formatMoney(day.envios)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-lg font-semibold">Cobros por fecha de acreditación</h3>
        <div className="overflow-x-auto rounded-erp border border-erp-border">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-erp-bg-elevated text-xs uppercase text-erp-fg-muted">
              <tr>
                <th className="px-3 py-3 font-medium">Día</th>
                <th className="px-3 py-3 font-medium">Remitos</th>
                <th className="px-3 py-3 font-medium">Neto</th>
                <th className="px-3 py-3 font-medium">Costo de cobro</th>
              </tr>
            </thead>
            <tbody>
              {data.collectionDays.map((day) => (
                <tr key={day.day} className="border-t border-erp-border-subtle">
                  <td className="px-3 py-3 font-mono text-xs">{day.day}</td>
                  <td className="px-3 py-3">{integer.format(day.remitos)}</td>
                  <td className="px-3 py-3">{formatMoney(day.neto)}</td>
                  <td className="px-3 py-3">{formatMoney(day.costo)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-lg font-semibold">Pendientes</h3>
        {data.pending.length === 0 ? (
          <p className="text-sm text-erp-fg-muted">Ningún remito ni prenda del período quedó incompleto.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {data.pending.map((row) => (
              <li key={`${row.grano}-${row.sheetRow}`} className="rounded-erp border border-erp-border px-3 py-2">
                {row.grano} {row.idRemito}, fila {row.sheetRow}: {row.motivos}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h3 className="text-lg font-semibold">Remitos de origen</h3>
        <p className="text-sm text-erp-fg-muted">Cada venta se puede seguir hasta el remito y la fila de la planilla.</p>
        <div className="max-h-[480px] overflow-auto rounded-erp border border-erp-border">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="sticky top-0 bg-erp-bg-elevated text-xs uppercase text-erp-fg-muted">
              <tr>
                <th className="px-3 py-3 font-medium">Remito</th>
                <th className="px-3 py-3 font-medium">Fila</th>
                <th className="px-3 py-3 font-medium">Venta</th>
                <th className="px-3 py-3 font-medium">Acreditación</th>
                <th className="px-3 py-3 font-medium">Total</th>
                <th className="px-3 py-3 font-medium">Neto MP</th>
                <th className="px-3 py-3 font-medium">Prendas</th>
              </tr>
            </thead>
            <tbody>
              {data.traces.map((row) => (
                <tr key={`${row.idRemito}-${row.sheetRow}`} className="border-t border-erp-border-subtle">
                  <td className="px-3 py-3 font-mono text-xs">{row.idRemito}</td>
                  <td className="px-3 py-3">{row.sheetRow}</td>
                  <td className="px-3 py-3">{row.fechaVenta ?? "pendiente"}</td>
                  <td className="px-3 py-3">{row.acreditado ?? "sin acreditación"}</td>
                  <td className="px-3 py-3">{formatMoney(row.ventas)}</td>
                  <td className="px-3 py-3">{formatMoney(row.netoMp)}</td>
                  <td className="px-3 py-3">{integer.format(row.prendas)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function RegistroSeparado({ registro }: { registro: RegistroFinancieroVista }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <h3 className="text-xs uppercase tracking-[0.14em] text-white/45">Registro financiero aparte</h3>
      <p className="mt-2 text-sm leading-6 text-white/70">Estas ventas abiertas entran una sola vez en los totales de arriba. Este bloque las sigue aparte hasta que PILAR cree el remito. Cuando eso pasa, salen de acá y quedan solo en PILAR. El pendiente no entra en el neto.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Metric label="Ventas conciliadas" value={registro.disponible ? formatMoney(registro.netoRealConciliado) : "Sin tabla"} note={`${integer.format(registro.conciliadas)} órdenes con comisión cerrada.`} source="registro financiero de 8q" />
        <Metric label="Pendientes de conciliación" value={registro.disponible ? formatMoney(registro.cobradoPendiente) : "Sin tabla"} note={`${integer.format(registro.pendientes)} órdenes. Este cobrado no se suma al neto conciliado.`} source="registro financiero de 8q" />
        <Metric label="Inventario pendiente" value={registro.disponible ? integer.format(registro.unidadesInventarioPendiente) : "Sin tabla"} note={`${integer.format(registro.skuAusentes)} líneas con SKU ausente en STOCK MAESTRO. PILAR todavía no descuenta.`} source="prendas del registro" />
        <Metric label="Última alta del registro" value={registro.actualizadoEn ? horaArgentina(registro.actualizadoEn) : "Sin altas confirmadas"} note="La hora es del registro financiero. Meta y PILAR mantienen la suya." source="creado_en" />
      </div>
    </section>
  );
}

function EstadoFuentes({ data, registro }: { data: PilarSnapshot; registro: RegistroFinancieroVista }) {
  const atrasada = metaAtrasada(data.metaLeidoEl, Date.now());
  const cobertura = (desde: string | null, hasta: string | null) =>
    desde && hasta ? `${desde} a ${hasta}` : "sin cobertura";
  return (
    <section className="grid gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm md:grid-cols-2">
      <p>
        <span className="text-white/45">PILAR. </span>
        No entra sola. Última copia {horaArgentina(data.run?.readAt ?? null)} · cobertura {cobertura(data.pilarDesde, data.pilarHasta)}.
      </p>
      <p>
        <span className="text-white/45">Meta. </span>
        Última sincronización {horaArgentina(data.metaLeidoEl)} · cobertura {cobertura(data.metaDesde, data.metaHasta)}. {atrasada ? "Atrasada." : "Al día."}
        {data.metaDiaAbierto ? ` Día abierto ${data.metaDiaAbierto}.` : ""}
      </p>
      <p>
        <span className="text-white/45">Ventas. </span>
        {registro.sincronizacion.lectura === "sin_lectura"
          ? "Sin lectura de la sincronización. No es un cero."
          : registro.sincronizacion.modo === "automatico" ? "Automática." : "El cron remoto sigue apagado."}
        {" "}Última sincronización {registro.sincronizacion.ultima ? horaArgentina(registro.sincronizacion.ultima) : "sin sincronización"}.
        {" "}Nuevas conciliadas {cantidadLeida(registro.sincronizacion.nuevas)}. Pendientes {cantidadLeida(registro.sincronizacion.reintentos)}.
        {" "}Errores {cantidadLeida(registro.sincronizacion.errores)}{registro.sincronizacion.error ? ` · ${registro.sincronizacion.error}` : ""}.
        {" "}Ajustes pendientes {cantidadLeida(registro.sincronizacion.ajustes)}.
        {" "}Abiertas {cantidadLeida(registro.sincronizacion.abiertas)}. Vinculadas a PILAR {cantidadLeida(registro.sincronizacion.vinculadas)}.
        {" "}Cobertura del registro {cobertura(registro.sincronizacion.coberturaDesde, registro.sincronizacion.coberturaHasta)}.
      </p>
      <p>
        <span className="text-white/45">Conexión. </span>
        Neon staging. {data.metaEstado ? `Meta ${data.metaEstado}.` : "Meta sin estado de corrida."}
      </p>
      <p>
        <span className="text-white/45">Fabricación. </span>
        {data.panel.costoProductos.unidades > 0 && data.panel.costoProductos.unidadesConCosto === data.panel.costoProductos.unidades
          ? "Cubierta."
          : data.panel.costoProductos.unidadesConCosto > 0
            ? "Parcial. Lo que falta no entra en el neto."
            : "Sin costos cargados. La cobertura está ausente y no entra en el neto."}
      </p>
      <p>
        <span className="text-white/45">Registro financiero. </span>
        {registro.disponible ? `Cobertura ${cobertura(data.registroDesde, data.registroHasta)}. Última alta ${horaArgentina(registro.actualizadoEn)}.` : "La tabla todavía no se lee."} Entra una vez en los totales del período.
      </p>
    </section>
  );
}

export function AccesoFinanzas({ rechazado }: { rechazado: boolean }) {
  return (
    <form action="/api/8q/acceso" method="post" className="mx-auto max-w-sm space-y-4 text-white">
      <h2 className="text-2xl font-semibold tracking-tight">Entrar a finanzas</h2>
      <p className="text-sm text-white/70">La clave queda en el servidor. Esta pantalla no muestra números hasta que coincida.</p>
      {rechazado ? <p className="text-sm text-orange-200">La clave no coincide.</p> : null}
      <input name="clave" type="password" autoComplete="current-password" required className="w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2" />
      <button type="submit" className="rounded-full bg-white px-4 py-2 text-sm font-medium text-black">Entrar</button>
    </form>
  );
}

export function PilarFinanceUnavailable({
  reason,
  from,
  to,
  medio,
}: {
  reason: string;
  from: string;
  to: string;
  medio: string;
}) {
  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-semibold tracking-tight">Finanzas</h2>
      <PilarFilters from={from} to={to} medio={medio} dueno="" methods={[]} owners={[]} />
      <p className="rounded-erp border border-erp-border bg-erp-bg-card px-4 py-3 text-sm text-erp-info">{reason}</p>
    </div>
  );
}

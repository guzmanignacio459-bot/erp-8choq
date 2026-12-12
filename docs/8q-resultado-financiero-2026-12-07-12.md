# Resultado financiero 8Q — 7 al 12 de diciembre de 2026

Lectura de Meta: 2026-12-12T12:09:46 hora de Argentina. Moneda: ARS. El 12 de diciembre sigue abierto: el gasto de la cuenta nueva de ese día es el insight de esa lectura, no un cierre.

Esta lectura no modificó campañas, no escribió filas en `meta_8q_insight_daily` y no fusionó el PR.

## Definiciones

Las columnas usan las mismas reglas que el tablero.

- Pedidos: ventas conciliadas y todavía sin remito. En estas fechas no hay remitos no duplicados.
- Facturación efectiva: `total_cobrado`. Incluye el envío que pagó el cliente.
- Comisiones y financiación: `comision_asignada` de Mercado Pago. El fee, el impuesto, la financiación y la plataforma ya están dentro de ese importe.
- Neto real: `neto_real` de las prendas. El 0,6 % de la transferencia ya está restado ahí y no se vuelve a sumar en comisiones.
- Logística: costo de envío de la cabecera, a cargo de 8Q.
- Meta cuenta anterior: `act_10202653580793000`, gasto reubicado al día argentino.
- Meta cuenta nueva: `act_2254452668808695`. Su zona ya es `America/Argentina/Buenos_Aires`, así que el insight diario es el día argentino.
- Meta total: la suma de las dos cuentas. No se suman las filas de campaña: son un desglose del mismo gasto.
- Dinero restante antes de fabricación: neto real − logística − Meta total. No resta costo de fabricación: no hay cobertura de costo en estas ventas.
- ROAS financiero: neto real / Meta total.
- CPA financiero: Meta total / pedidos.

Identidad comprobada en cada medio de pago y cada día del 1 al 12: neto comercial − comisión de ese medio = neto real, y neto comercial + envío cobrado al cliente = facturación. La diferencia entre facturación y neto no es una fuga: es el envío cobrado al cliente, que entra en la facturación y no en el neto de la prenda.

## Alineación del gasto histórico

Argentina está en UTC−3 todo el año. En diciembre, Los Ángeles está en UTC−8. El día argentino D toma las horas 19 a 23 del día D−1 de Los Ángeles y las horas 00 a 18 del día D de Los Ángeles.

El desglose pedido a Meta es `hourly_stats_aggregated_by_advertiser_time_zone`, un día por llamada, cuenta anterior, nivel de cuenta. Meta no devuelve las horas con gasto cero. En los doce días de Los Ángeles del 30 de noviembre al 11 de diciembre, la suma de las horas devueltas coincide con el insight diario al centavo. Por eso las horas ausentes de esos días valen cero. El 12 de diciembre de Los Ángeles no tiene fila diaria ni horaria en esta lectura; el registro guardado sigue en 0,00 y marcado parcial.

| Día Los Ángeles | Insight diario | Suma horaria | Diferencia en centavos | Horas con gasto |
| --- | ---: | ---: | ---: | ---: |
| 2026-11-30 | 249683.44 | 249683.44 | 0 | 24 |
| 2026-12-01 | 288955.40 | 288955.40 | 0 | 24 |
| 2026-12-02 | 285442.38 | 285442.38 | 0 | 24 |
| 2026-12-03 | 298855.76 | 298855.76 | 0 | 24 |
| 2026-12-04 | 308399.80 | 308399.80 | 0 | 24 |
| 2026-12-05 | 336055.14 | 336055.14 | 0 | 24 |
| 2026-12-06 | 330451.93 | 330451.93 | 0 | 24 |
| 2026-12-07 | 226399.47 | 226399.47 | 0 | 24 |
| 2026-12-08 | 183178.48 | 183178.48 | 0 | 24 |
| 2026-12-09 | 153630.13 | 153630.13 | 0 | 24 |
| 2026-12-10 | 163192.16 | 163192.16 | 0 | 24 |
| 2026-12-11 | 12804.28 | 12804.28 | 0 | 4 |

La reubicación no pisa esos registros. El día argentino 1 al 12 de la cuenta anterior suma 2605347.54. La suma de los días calendario de Los Ángeles del 1 al 12 es 2587364.93. La diferencia, 17982.61, es exactamente el tramo 19:00–23:59 del 30 de noviembre de Los Ángeles (17982.61), que cae en el 1 de diciembre argentino. Nada del 12 de diciembre de Los Ángeles sale hacia el 13, porque ese gasto es cero.

## Registros originales de Los Ángeles

Siguen en `meta_8q_insight_daily`. Esta lectura no los actualizó. `partial = true` es el día de Los Ángeles que todavía no cerró.

| Día | Gasto guardado | Zona | Parcial | Leído |
| --- | ---: | --- | --- | --- |
| 2026-12-06 | 330451.93 | America/Los_Angeles | false | 2026-12-09 13:02:37.150206+00 |
| 2026-12-07 | 226399.47 | America/Los_Angeles | false | 2026-12-10 12:08:31.036008+00 |
| 2026-12-08 | 183178.48 | America/Los_Angeles | false | 2026-12-11 13:46:29.628128+00 |
| 2026-12-09 | 153630.13 | America/Los_Angeles | false | 2026-12-12 08:06:07.417066+00 |
| 2026-12-10 | 163192.16 | America/Los_Angeles | false | 2026-12-12 14:57:05.881998+00 |
| 2026-12-11 | 12804.28 | America/Los_Angeles | false | 2026-12-12 14:57:05.881998+00 |
| 2026-12-12 | 0.00 | America/Los_Angeles | true | 2026-12-12 14:57:05.881998+00 |

No hay claves duplicadas de cuenta y día en diciembre.

## Resultado diario del 7 al 12

| Fecha | Pedidos | Facturación efectiva | Comisiones y financiación | Neto real | Logística | Meta cuenta anterior | Meta cuenta nueva | Meta total | Dinero restante antes de fabricación | ROAS financiero | CPA financiero |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2026-12-07 | 4 | 316531.94 | 38030.88 | 233159.04 | 61192.70 | 228465.92 | 6369.44 | 234835.36 | -62869.02 | 0.99 | 58708.84 |
| 2026-12-08 | 3 | 307417.62 | 34379.43 | 242888.19 | 41452.90 | 187938.37 | 12201.36 | 200139.73 | 1295.56 | 1.21 | 66713.24 |
| 2026-12-09 | 4 | 589159.03 | 128372.72 | 411293.78 | 49492.53 | 148798.46 | 164373.03 | 313171.49 | 48629.76 | 1.31 | 78292.87 |
| 2026-12-10 | 4 | 612719.50 | 103428.14 | 500621.71 | 64016.94 | 167154.43 | 89612.46 | 256766.89 | 179837.88 | 1.95 | 64191.72 |
| 2026-12-11 | 1 | 274570.00 | 54957.49 | 219612.51 | 24588.11 | 21579.71 | 52406.40 | 73986.11 | 121038.29 | 2.97 | 73986.11 |
| 2026-12-12 | 1 | 145300.00 | 18239.28 | 127060.72 | 15226.61 | 0.00 | 63978.25 | 63978.25 | 47855.86 | 1.99 | 63978.25 |

El 12 está abierto. En la cuenta anterior, el tramo que corresponde a ese día argentino es el 11 de diciembre de Los Ángeles de 19:00 a 23:59 más el 12 de diciembre de Los Ángeles de 00:00 a 18:59. Esos tramos no tienen gasto informado.

La deducción de transferencia, ya dentro del neto y fuera de la columna de comisiones, es 1671.71 en estos seis días. El envío cobrado al cliente, dentro de la facturación y fuera del neto, es 131982.49.

## Acumulado semanal

La semana pedida es el lunes 7 al sábado 12. El domingo 13 no empezó. El acumulado es la suma de las seis filas.

| Fecha | Pedidos | Facturación efectiva | Comisiones y financiación | Neto real | Logística | Meta cuenta anterior | Meta cuenta nueva | Meta total | Dinero restante antes de fabricación | ROAS financiero | CPA financiero |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2026-12-07 al 12 | 17 | 2245698.09 | 377407.94 | 1734635.95 | 255969.79 | 753936.89 | 388940.94 | 1142877.83 | 335788.33 | 1.52 | 67228.11 |

## Acumulado de diciembre, del 1 al 12

El 12 sigue abierto. La cuenta nueva no tiene gasto del 1 al 6. La cuenta anterior de esos días también está alineada al horario argentino, con la misma prueba de centavos.

| Fecha | Pedidos | Facturación efectiva | Comisiones y financiación | Neto real | Logística | Meta cuenta anterior | Meta cuenta nueva | Meta total | Dinero restante antes de fabricación | ROAS financiero | CPA financiero |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2026-12-01 | 7 | 562503.85 | 75438.56 | 416223.62 | 101450.02 | 291216.34 | 0.00 | 291216.34 | 23557.26 | 1.43 | 41602.33 |
| 2026-12-02 | 7 | 1335781.22 | 154904.66 | 1147188.82 | 119840.97 | 281724.54 | 0.00 | 281724.54 | 745623.31 | 4.07 | 40246.36 |
| 2026-12-03 | 3 | 263125.22 | 21648.86 | 210489.91 | 46553.98 | 298999.03 | 0.00 | 298999.03 | -135063.10 | 0.70 | 99666.34 |
| 2026-12-04 | 8 | 1180624.29 | 157464.35 | 973431.06 | 127258.66 | 306815.78 | 0.00 | 306815.78 | 539356.62 | 3.17 | 38351.97 |
| 2026-12-05 | 8 | 1153945.02 | 194581.87 | 919360.01 | 118871.74 | 342276.82 | 0.00 | 342276.82 | 458211.45 | 2.69 | 42784.60 |
| 2026-12-06 | 5 | 807782.50 | 135880.52 | 671228.68 | 80043.67 | 330378.14 | 0.00 | 330378.14 | 260806.87 | 2.03 | 66075.63 |
| 2026-12-01 al 12 | 55 | 7549460.19 | 1117326.76 | 6072558.05 | 849988.83 | 2605347.54 | 388940.94 | 2994288.48 | 2228280.74 | 2.03 | 54441.61 |

La deducción de transferencia de todo el tramo, ya dentro del neto, es 11515.59. El envío cobrado al cliente es 348059.79.

## Resultado consolidado

La alineación cerró. El resultado consolidado de esta lectura es el de las tablas. No es un cierre de mes: el día 12 sigue corriendo y el próximo tick de Meta puede mover solo el gasto de la cuenta nueva de ese día.

## Fuente horaria

Las 268 horas con gasto están en `docs/8q-horario-la-2026-11-30-a-2026-12-12.csv`. Cada fila es la cuenta anterior, en la hora de Los Ángeles. No incluye token ni identificadores de compradores.

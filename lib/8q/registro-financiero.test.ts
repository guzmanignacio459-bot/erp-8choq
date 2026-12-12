import fs from "node:fs";

import { describe, expect, it } from "vitest";

import { resumirPago, clasificarHttpMp } from "./mercadopago-8q";
import { armarRegistro, criterioMedio, instrumentoDe, medioDeTexto, resumirConciliadas, SKU_AUSENTE_CONOCIDO } from "./registro-financiero";

const transferencia = armarRegistro({
  tnOrderId: "2131147797",
  fechaVenta: "2026-11-24",
  medio: "transferencia",
  descuento: 0,
  logistica: 8000,
  envioCliente: 0,
  totalCobrado: 31752,
  lineas: [{ sku: "RM0239-S", cantidad: 1, precioUnitario: 31752 }],
});

describe("registro financiero", () => {
  it("descuenta la transferencia una sola vez sobre el neto comercial", () => {
    expect(transferencia.estadoConciliacion).toBe("conciliada");
    expect(transferencia.comision).toBe(190.51);
    expect(transferencia.netoReal).toBe(31561.49);
    expect(transferencia.prendas[0]?.netoComercial).toBe(31752);
    expect(transferencia.inventarioTiendanube).toBe("descontado");
    expect(transferencia.inventarioPilar).toBe("pendiente");
    expect(transferencia.tipoInstrumento).toBe("transferencia");
    expect(transferencia.cuotas).toBeNull();
  });

  it("registra el SKU ausente sin inventar existencia", () => {
    const venta = armarRegistro({
      tnOrderId: "2128127400",
      fechaVenta: "2026-11-21",
      medio: "transferencia",
      descuento: 0,
      logistica: 0,
      envioCliente: 0,
      totalCobrado: 100,
      lineas: [
        { sku: SKU_AUSENTE_CONOCIDO, cantidad: 1, precioUnitario: 40 },
        { sku: "RM0237-L", cantidad: 1, precioUnitario: 60 },
      ],
    });
    const ausente = venta.prendas.find((linea) => linea.sku === SKU_AUSENTE_CONOCIDO);
    expect(ausente?.cantidad).toBe(1);
    expect(ausente?.precioUnitario).toBe(40);
    expect(ausente?.skuMaestro).toBe("ausente");
    expect(ausente?.inventarioPilar).toBe("pendiente");
    expect(venta.netoReal).toBe(99.4);
  });

  it("deja Mercado Pago pendiente cuando no hay pago leído", () => {
    const venta = armarRegistro({
      tnOrderId: "2131083434",
      fechaVenta: "2026-11-24",
      medio: "mercado_pago",
      descuento: 0,
      logistica: 0,
      envioCliente: 0,
      totalCobrado: 1000,
      lineas: [{ sku: "RM0237-S", cantidad: 1, precioUnitario: 1000 }],
    });
    expect(venta.estadoConciliacion).toBe("pendiente");
    expect(venta.netoReal).toBeNull();
    expect(resumirConciliadas([venta, transferencia]).pedidos).toBe(1);
    expect(resumirConciliadas([venta, transferencia]).netoReal).toBe(31561.49);
  });

  it("suma los pagos aprobados de la misma orden y cierra en centavos", () => {
    const venta = armarRegistro({
      tnOrderId: "1",
      fechaVenta: "2026-11-24",
      medio: "mercado_pago",
      descuento: 0,
      logistica: 0,
      envioCliente: 0,
      totalCobrado: 100,
      lineas: [
        { sku: "A-S", cantidad: 1, precioUnitario: 40 },
        { sku: "B-M", cantidad: 2, precioUnitario: 30 },
      ],
      pagos: [
        { id: "10", status: "approved", externalReference: "1", transactionAmount: 60, tax: 1, financing: 0, fee: 2, platform: 0, totalCost: 3 },
        { id: "11", status: "approved", externalReference: "1", transactionAmount: 40, tax: 0.5, financing: 0, fee: 0.5, platform: 0, totalCost: 1 },
        { id: "12", status: "rejected", externalReference: "1", transactionAmount: 100, tax: 9, financing: 0, fee: 9, platform: 0, totalCost: 18 },
      ],
    });
    expect(venta.estadoConciliacion).toBe("conciliada");
    expect(venta.comision).toBe(4);
    expect(venta.netoReal).toBe(96);
    expect(venta.prendas.reduce((acc, linea) => acc + (linea.netoReal ?? 0), 0)).toBe(96);
  });

  it("no concilia un pago de otra orden", () => {
    const venta = armarRegistro({
      tnOrderId: "1",
      fechaVenta: "2026-11-24",
      medio: "mercado_pago",
      descuento: 0,
      logistica: 0,
      envioCliente: 0,
      totalCobrado: 100,
      lineas: [{ sku: "A-S", cantidad: 1, precioUnitario: 100 }],
      pagos: [{ id: "10", status: "approved", externalReference: "2", transactionAmount: 100, tax: 1, financing: 0, fee: 1, platform: 0, totalCost: 2 }],
    });
    expect(venta.estadoConciliacion).toBe("pendiente");
    expect(venta.netoReal).toBeNull();
  });

  it("distingue los errores de Mercado Pago", () => {
    expect(clasificarHttpMp(200)).toBe("ok");
    expect(clasificarHttpMp(401)).toBe("autenticacion");
    expect(clasificarHttpMp(403)).toBe("permiso");
    expect(clasificarHttpMp(404)).toBe("no_encontrado");
    expect(clasificarHttpMp(500)).toBe("otro");
  });

  it("reconoce el medio sin usar el texto del cliente", () => {
    expect(medioDeTexto("transferencia o depósito bancario")).toBe("transferencia");
    expect(medioDeTexto("mercado pago")).toBe("mercado_pago");
  });

  it("lee la comisión real y descarta el correo del pagador", () => {
    const pago = resumirPago({
      id: 99,
      status: "approved",
      external_reference: "1",
      transaction_amount: 100,
      taxes_amount: 1.5,
      fee_details: [{ type: "mercadopago_fee", amount: 3.2 }],
      charges_details: [{ type: "tax", amounts: { original: 1.5, refunded: 0 }, name: "tax" }],
      transaction_details: { net_received_amount: 95.3 },
      payer: { email: "secreto@ejemplo.com" },
    });
    expect(pago.tax).toBe(1.5);
    expect(pago.fee).toBe(3.2);
    expect(pago.totalCost).toBe(4.7);
    expect(pago.paymentType).toBeNull();
    expect(pago.installments).toBeNull();
    expect(JSON.stringify(pago)).not.toContain("secreto@ejemplo.com");
  });

  it("guarda el instrumento real y no inventa cuotas", () => {
    const credito = armarRegistro({
      tnOrderId: "1957477650",
      fechaVenta: "2026-04-29",
      medio: "mercado_pago",
      descuento: 0,
      logistica: 0,
      envioCliente: 0,
      totalCobrado: 100,
      lineas: [{ sku: "RM0290-L", cantidad: 1, precioUnitario: 100 }],
      pagos: [{
        id: "1",
        status: "approved",
        externalReference: "1957477650",
        transactionAmount: 100,
        tax: 1,
        financing: 2,
        fee: 1,
        platform: 0,
        totalCost: 4,
        paymentType: "credit_card",
        installments: 3,
      }],
    });
    expect(credito.comision).toBe(4);
    expect(credito.netoReal).toBe(96);
    expect(credito.tipoInstrumento).toBe("credit_card");
    expect(credito.cuotas).toBe(3);
    expect(instrumentoDe("mercado_pago", [{ id: "2", status: "approved", externalReference: "1", transactionAmount: 1, tax: 0, financing: 0, fee: 0, platform: 0, totalCost: 0, paymentType: "account_money", installments: 1 }])).toEqual({ tipo: "account_money", cuotas: null });
    expect(instrumentoDe("mercado_pago", [{ id: "3", status: "approved", externalReference: "1", transactionAmount: 1, tax: 0, financing: 0, fee: 0, platform: 0, totalCost: 0, paymentType: "credit_card", installments: null }])).toEqual({ tipo: "credit_card", cuotas: null });
    expect(instrumentoDe("mercado_pago", [{ id: "4", status: "approved", externalReference: "1", transactionAmount: 1, tax: 0, financing: 0, fee: 0, platform: 0, totalCost: 0 }])).toEqual({ tipo: null, cuotas: null });
    expect(criterioMedio("TRANSFERENCIA")).toEqual({ tipo: "transferencia" });
    expect(criterioMedio("MP - CRÉDITO 3 CUOTAS")).toEqual({ tipo: "credito", cuotas: 3 });
    expect(criterioMedio("MP - CRÉDITO 1 CUOTA")).toEqual({ tipo: "credito", cuotas: 1 });
    expect(criterioMedio("MP - DÉBITO")).toEqual({ tipo: "debito" });
    expect(criterioMedio("MP - BILLETERA VIRTUAL")).toEqual({ tipo: "billetera" });
    expect(criterioMedio("")).toEqual({ tipo: "todos" });
  });

  it("el escritor no llama al importador ni mueve stock", () => {
    const source = fs.readFileSync(new URL("../../scripts/probar-registro-financiero-8q.mts", import.meta.url), "utf8");
    const sql = fs.readFileSync(new URL("../../scripts/sql/2026-11-30-pilar-venta-financiera.sql", import.meta.url), "utf8");
    expect(source).not.toMatch(/saveRemito|adjustStockForItems|import-orders|import-payment/);
    expect(source).not.toMatch(/INSERT INTO stock_movements/i);
    expect(sql).toMatch(/pilar_vincular_remito_financiero/);
    const lectura = fs.readFileSync(new URL("./pilar-finance-read.ts", import.meta.url), "utf8");
    const aporte = fs.readFileSync(new URL("./registro-financiero-read.ts", import.meta.url), "utf8");
    expect(lectura).toMatch(/aporteRegistroAbierto/);
    expect(lectura).not.toMatch(/stock_movements/);
    expect(aporte).toMatch(/estado_vinculo = 'abierto'/);
    expect(aporte).toMatch(/NOT EXISTS/);
    expect(aporte).toMatch(/pilar_prenda_costo/);
    expect(aporte).toMatch(/tipo_instrumento = 'credit_card'/);
    expect(aporte).toMatch(/tipo_instrumento = 'account_money'/);
    expect(aporte).toMatch(/medio_pago = 'transferencia'/);
    expect(sql).not.toMatch(/RAISE EXCEPTION/);
    expect(sql).not.toMatch(/stock_movements/);
  });
});

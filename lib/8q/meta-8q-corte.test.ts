import { describe, expect, it } from "vitest";

import { elegirCorteMeta, separarCuentasMeta, type FilaMetaLocal } from "./meta-8q-corte";

const diario: FilaMetaLocal[] = [
  { dia: "2026-10-01", gasto: 80, compras: 1, valorCompras: 200, impresiones: 8, clics: 2 },
  { dia: "2026-11-21", gasto: 90, compras: 1, valorCompras: 400, impresiones: 10, clics: 3 },
];

const campanas: FilaMetaLocal[] = [
  { dia: "2026-10-01", campanaId: "a", campanaNombre: "A", gasto: 50, compras: 1, valorCompras: 100, impresiones: 4, clics: 1 },
  { dia: "2026-10-01", campanaId: "a", campanaNombre: "A", gasto: 30, compras: 0, valorCompras: 0, impresiones: 2, clics: 1 },
  { dia: "2026-11-21", campanaId: "b", campanaNombre: "B", gasto: 90, compras: 1, valorCompras: 400, impresiones: 10, clics: 3 },
];

describe("corte local de Meta", () => {
  it("suma los días y deja el rango fuera del neto", () => {
    const corte = elegirCorteMeta({
      diario,
      campanas,
      hoyCuenta: "2026-11-21",
      zona: "America/Los_Angeles",
      resumenes: [{ desde: "2026-10-01", hasta: "2026-11-21", gasto: 999, compras: 9, valorCompras: 999, impresiones: 9, clics: 9, cpa: 1, roas: 1 }],
    }, "2026-10-01", "2026-11-30");
    expect(corte.grano).toBe("diario");
    expect(corte.gasto).toBe(170);
    expect(corte.gastoCerrado).toBe(80);
    expect(corte.gastoAbierto).toBe(90);
    expect(corte.diaAbierto).toBe("2026-11-21");
    expect(corte.campanas.map((campana) => campana.id)).toEqual(["b", "a"]);
    expect(corte.campanas[1]?.gasto).toBe(80);
    expect(corte.campanas[1]?.roas).toBe(1.25);
  });

  it("un mes cerrado no marca un día abierto", () => {
    const corte = elegirCorteMeta({ diario, hoyCuenta: "2026-11-21" }, "2026-10-01", "2026-10-31");
    expect(corte.gasto).toBe(80);
    expect(corte.diaAbierto).toBeNull();
    expect(corte.gastoAbierto).toBeNull();
  });

  it("no inventa cero cuando no hay días", () => {
    expect(elegirCorteMeta({ diario }, "2026-12-01", "2026-12-31").gasto).toBeNull();
  });

  it("no suma un día de Los Ángeles al día argentino", () => {
    const corte = separarCuentasMeta([
      { cuenta: "act_2254452668808695", nombre: "8Q | Argentina | 2027", zona: "America/Argentina/Buenos_Aires", moneda: "ARS", dia: "2026-12-12", gasto: 100, compras: 1, valorCompras: 500, impresiones: 10, clics: 2, abierto: true },
      { cuenta: "act_10202653580793000", nombre: "8Q INDUMENTARIA", zona: "America/Los_Angeles", moneda: "ARS", dia: "2026-12-12", gasto: 40, compras: 0, valorCompras: 0, impresiones: 1, clics: 0, abierto: true },
    ], "2026-12-12", "2026-12-12");
    expect(corte.gastoCompatible).toBe(100);
    expect(corte.gastoResidual).toBe(40);
    expect(corte.cuentas).toHaveLength(2);
    expect(corte.cuentas[0]?.compatible).toBe(true);
    expect(corte.cuentas[1]?.compatible).toBe(false);
    expect(corte.serie.map((dia) => dia.gasto)).toEqual([100]);
  });

  it("no suma otra moneda aunque la zona sea Argentina", () => {
    const corte = separarCuentasMeta([
      { cuenta: "act_eur", nombre: "Otra", zona: "America/Argentina/Buenos_Aires", moneda: "EUR", dia: "2026-12-12", gasto: 10, compras: 0, valorCompras: 0, impresiones: 0, clics: 0, abierto: false },
    ], "2026-12-12", "2026-12-12");
    expect(corte.gastoCompatible).toBeNull();
    expect(corte.gastoResidual).toBe(10);
  });
});

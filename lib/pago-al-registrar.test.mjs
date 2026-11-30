// Pruebas de "qué pago se escribe al REGISTRAR una venta".
// Origen: la mezcla de voces de Gabriel (I0138) se registró pagada completa (Zelle, $1,500)
// sin anticipo, no quedó NINGÚN renglón en `pagos`, y la entrega le dijo "debe $1,500".
// Node 24 corre el .ts directo. Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { pagoAlRegistrar, esPagoDeContado, esVentaDeCheckout, NOTA_PAGO_AL_REGISTRAR } from "./fidelidad.ts";

const base = { fecha: "2026-11-21", medio: "Zelle" };

test("sin anticipo = pagó todo: se escribe UN pago 'completo' por el total (el caso de I0138)", () => {
  const p = pagoAlRegistrar({ ...base, anticipo: 0, total: 1500 });
  assert.deepEqual(p, {
    monto_mxn: 1500, tipo: "completo", fecha: "2026-11-21", medio_pago: "Zelle",
    notas: "Pagada completa al registrar la venta",
  });
});

test("anticipo parcial: se escribe el anticipo y el resto queda como saldo", () => {
  const p = pagoAlRegistrar({ ...base, anticipo: 4400, total: 8800 });
  assert.equal(p?.tipo, "anticipo");
  assert.equal(p?.monto_mxn, 4400);
  assert.equal(p?.notas, null);
});

test("anticipo igual o mayor al total cuenta como pago completo, por el TOTAL (no por el anticipo)", () => {
  assert.equal(pagoAlRegistrar({ ...base, anticipo: 1500, total: 1500 })?.tipo, "completo");
  const de_mas = pagoAlRegistrar({ ...base, anticipo: 2000, total: 1500 });
  assert.equal(de_mas?.tipo, "completo");
  assert.equal(de_mas?.monto_mxn, 1500);
});

test("una venta de $0 no escribe ningún pago", () => {
  assert.equal(pagoAlRegistrar({ ...base, anticipo: 0, total: 0 }), null);
  assert.equal(pagoAlRegistrar({ ...base, anticipo: 0, total: -5 }), null);
});

test("datos basura (texto, NaN) no revientan ni inventan montos", () => {
  assert.equal(pagoAlRegistrar({ ...base, anticipo: Number("abc"), total: 1500 })?.tipo, "completo");
  assert.equal(pagoAlRegistrar({ ...base, anticipo: 0, total: Number("x") }), null);
});

test("el medio de pago vacío se guarda como null, no como texto vacío", () => {
  assert.equal(pagoAlRegistrar({ fecha: "2026-11-21", medio: null, anticipo: 0, total: 1500 })?.medio_pago, null);
});

test("un anticipo NEGATIVO es basura: no escribe ningún pago (nunca un pago de −$100)", () => {
  assert.equal(pagoAlRegistrar({ ...base, anticipo: -100, total: 1500 }), null);
});

test("el pago completo lleva la nota fija con la que el PATCH de ventas reconoce el que escribió el alta", () => {
  assert.equal(pagoAlRegistrar({ ...base, anticipo: 0, total: 1500 })?.notas, NOTA_PAGO_AL_REGISTRAR);
  assert.equal(NOTA_PAGO_AL_REGISTRAR, "Pagada completa al registrar la venta");
});

test("las ventas que crea el webhook de Stripe (WEB-cs_…) son de Checkout: ya vienen cobradas al 100%", () => {
  assert.equal(esVentaDeCheckout("WEB-cs_live_b0N1mzlw5rMVfsk5RBGgiUcw3aKsr7hk4fEgjeC0FpGbX4xf9O91MFndY1"), true);
  assert.equal(esVentaDeCheckout("WEB-cs_test_a1B2"), true);
});

test("el resto de los folios NO se da por cobrado: ventas del estudio, BeatStars, vacío", () => {
  assert.equal(esVentaDeCheckout("I0138"), false);
  assert.equal(esVentaDeCheckout("BS-1a21d9138578dc7f"), false);
  assert.equal(esVentaDeCheckout("web-cs_live_x"), false);
  assert.equal(esVentaDeCheckout(""), false);
  assert.equal(esVentaDeCheckout(null), false);
  assert.equal(esVentaDeCheckout(undefined), false);
});

test("la regla de 'de contado' no cambió: la usa también la fidelidad", () => {
  assert.equal(esPagoDeContado(0, 1500), true);
  assert.equal(esPagoDeContado(1500, 1500), true);
  assert.equal(esPagoDeContado(750, 1500), false);
});

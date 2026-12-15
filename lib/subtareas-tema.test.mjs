// Pasos de un tema de EP fuera de su ventana. Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { siguientePaso, proximaFecha, tonoFecha, fechaValida } from "./subtareas-tema.ts";

const p = (id, extra = {}) => ({ id, titulo: id, hecho: false, fecha: null, ...extra });

test("siguientePaso: el primero sin palomear, en el orden del tema", () => {
  assert.equal(siguientePaso([p("maqueta", { hecho: true }), p("grabar"), p("mezclar")]).id, "grabar");
  assert.equal(siguientePaso([p("a", { hecho: true })]), null);
  assert.equal(siguientePaso([]), null);
});

test("proximaFecha: el día más cercano de lo que falta; lo hecho no cuenta", () => {
  assert.equal(proximaFecha([
    p("hecho-antes", { hecho: true, fecha: "2026-12-01" }),
    p("mezclar", { fecha: "2026-12-20" }),
    p("grabar", { fecha: "2026-12-17" }),
    p("sin-dia"),
  ]), "2026-12-17");
  assert.equal(proximaFecha([p("a"), p("b", { hecho: true, fecha: "2026-12-01" })]), null);
});

test("tonoFecha: rojo sólo si ya pasó y no se hizo", () => {
  const HOY = "2026-12-15";
  assert.equal(tonoFecha("2026-12-14", false, HOY), "pasada");
  assert.equal(tonoFecha("2026-12-14", true, HOY), "normal");
  assert.equal(tonoFecha(HOY, false, HOY), "hoy");
  assert.equal(tonoFecha("2026-12-20", false, HOY), "normal");
  assert.equal(tonoFecha(null, false, HOY), null);
});

test("fechaValida: vacío borra, basura se rechaza", () => {
  assert.equal(fechaValida(""), null);
  assert.equal(fechaValida(null), null);
  assert.equal(fechaValida("2026-12-15"), "2026-12-15");
  assert.equal(fechaValida("2026-02-30"), undefined);
  assert.equal(fechaValida("15/12/2026"), undefined);
  assert.equal(fechaValida(42), undefined);
});

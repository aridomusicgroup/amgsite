// Qué conceptos de una cotización son del catálogo al convertirla en venta.
// Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { clasificarConceptos } from "./conceptos-cotizacion.ts";

const catalogo = [
  { group: "Paquetes", label: "Paquete Empedes" },
  { group: "Instrumentos", label: "Tuba" },
];

test("un paquete con algo añadido al nombre sigue siendo el paquete (602, COT-0145)", () => {
  const r = clasificarConceptos(["Paquete Empedes (En vivo)"], catalogo);
  assert.equal(r.hayPaquete, true);
  assert.deepEqual(r.libres, []);
});

test("el nombre exacto, sin importar mayúsculas ni espacios", () => {
  const r = clasificarConceptos(["  paquete empedes ", "TUBA"], catalogo);
  assert.equal(r.hayPaquete, true);
  assert.deepEqual(r.libres, []);
});

test("lo escrito a mano sigue siendo libre", () => {
  const r = clasificarConceptos(["Editar voces", "Tuba"], catalogo);
  assert.equal(r.hayPaquete, false);
  assert.deepEqual(r.libres, ["Editar voces"]);
});

test("sólo los paquetes se reconocen dentro de un texto más largo", () => {
  const r = clasificarConceptos(["Reparar pista de tuba"], catalogo);
  assert.equal(r.hayPaquete, false);
  assert.deepEqual(r.libres, ["Reparar pista de tuba"]);
});

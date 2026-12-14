// Pruebas de la regla de atrasos. Lo que NO debe pasar: que un proyecto en
// pausa (o ya entregado) cuente como atrasado o como "vence mañana" — el aviso
// de las 9 am se llenaba de proyectos pausados y nadie le creía.
// Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { estaAtrasado, venceManana, diasTarde, SIN_RELOJ } from "./vencimientos.ts";

const HOY = "2026-12-13";

test("un proyecto en producción con fecha pasada está atrasado", () => {
  assert.equal(estaAtrasado("2026-12-10", "produccion", HOY), true);
  assert.equal(estaAtrasado("2026-12-12", "revision", HOY), true);
});

test("un proyecto PAUSADO nunca está atrasado, lleve lo que lleve", () => {
  assert.equal(estaAtrasado("2026-08-31", "pausado", HOY), false);
  assert.equal(estaAtrasado("2026-12-12", "pausado", HOY), false);
});

test("entregado, cerrado o cancelado tampoco cuentan", () => {
  for (const e of ["entregado", "cerrado", "cancelado"]) assert.equal(estaAtrasado("2026-11-01", e, HOY), false);
});

test("sin fecha o con fecha de hoy no está atrasado", () => {
  assert.equal(estaAtrasado(null, "produccion", HOY), false);
  assert.equal(estaAtrasado(HOY, "produccion", HOY), false);
});

test("vence mañana: sí en producción, no en pausa", () => {
  assert.equal(venceManana("2026-12-14", "produccion", HOY), true);
  assert.equal(venceManana("2026-12-14", "pausado", HOY), false);
  assert.equal(venceManana("2026-12-15", "produccion", HOY), false);
});

test("SIN_RELOJ incluye pausado además de los que ya salieron del tablero", () => {
  assert.deepEqual([...SIN_RELOJ].sort(), ["cancelado", "cerrado", "entregado", "pausado"]);
});

test("días tarde nunca baja de 1", () => {
  assert.equal(diasTarde("2026-12-12", HOY), 1);
  assert.equal(diasTarde("2026-12-03", HOY), 10);
});

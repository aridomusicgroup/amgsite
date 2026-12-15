// Qué asignaciones siguen saliendo en el portal del músico.
// Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { esQuitable, quedaEnPortal } from "./musico-visible.ts";

const stem = (o = {}) => ({ clase: "stem", importado_at: null, aprobado_at: null, ...o });
const previo = (o = {}) => ({ clase: "previo", importado_at: null, aprobado_at: null, ...o });

test("una pista se puede quitar hasta que entra al proyecto; un previo, hasta que se aprueba", () => {
  assert.equal(esQuitable(stem()), true);
  assert.equal(esQuitable(stem({ importado_at: "2026-12-10" })), false);
  assert.equal(esQuitable(previo()), true);
  assert.equal(esQuitable(previo({ aprobado_at: "2026-12-10" })), false);
});

test("lo que falta grabar siempre sale", () => {
  assert.equal(quedaEnPortal(false, []), true);
  assert.equal(quedaEnPortal(false, [stem({ importado_at: "2026-12-10" })]), true);
});

test("ya grabado y sin nada suyo por quitar: se oculta (Charly nunca sube, lo sube Diego)", () => {
  assert.equal(quedaEnPortal(true, []), false);
  assert.equal(quedaEnPortal(true, [stem({ importado_at: "2026-12-10" })]), false);
});

test("ya grabado pero su pista aún no entra a REAPER: sigue, para que la pueda quitar", () => {
  // La subida misma palomea "Grabar X"; sin esto la tarjeta se iría en cuanto sube.
  assert.equal(quedaEnPortal(true, [stem()]), true);
  assert.equal(quedaEnPortal(true, [stem({ importado_at: "2026-12-10" }), stem()]), true);
});

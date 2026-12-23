// Correcciones que se le piden a un músico externo.
// Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { avanceDeCorreccion, nombreDeHueco, huecosValidos } from "./musico-correccion.ts";
import { quedaEnPortal } from "./musico-visible.ts";

const pedida = { pedidaAt: "2026-12-20T10:00:00+00:00", huecos: [] };
const stem = (slot, subido, importado = null) => ({ clase: "stem", slot, subido_at: subido, importado_at: importado });

test("lo que mandó antes de pedirle la corrección no cuenta", () => {
  assert.equal(avanceDeCorreccion(pedida, [stem(0, "2026-12-01T10:00:00+00:00", "2026-12-01T11:00:00+00:00")]), "pedida");
});

test("con la toma nueva queda recibida, y en REAPER cuando se importa", () => {
  const nueva = "2026-12-21T10:00:00+00:00";
  assert.equal(avanceDeCorreccion(pedida, [stem(0, nueva)]), "recibida");
  assert.equal(avanceDeCorreccion(pedida, [stem(0, nueva, "2026-12-21T10:02:00+00:00")]), "en_reaper");
});

test("si se piden L y R, faltando una sigue pedida", () => {
  const c = { ...pedida, huecos: [0, 1] };
  const nueva = "2026-12-21T10:00:00+00:00";
  assert.equal(avanceDeCorreccion(c, [stem(0, nueva)]), "pedida");
  assert.equal(avanceDeCorreccion(c, [stem(0, nueva), stem(1, nueva)]), "recibida");
});

test("otro hueco u otro tipo de archivo no responden la corrección", () => {
  const c = { ...pedida, huecos: [1] };
  const nueva = "2026-12-21T10:00:00+00:00";
  assert.equal(avanceDeCorreccion(c, [stem(0, nueva), { ...stem(1, nueva), clase: "previo" }]), "pedida");
});

test("las fechas se comparan como fechas, aunque vengan en otro formato", () => {
  assert.equal(avanceDeCorreccion(pedida, [stem(0, "2026-12-20T04:30:00-06:00")]), "recibida");
});

test("el hueco se nombra como su canal, o como Pista N", () => {
  assert.equal(nombreDeHueco(1, ["L", "R"]), "R");
  assert.equal(nombreDeHueco(2, []), "Pista 3");
});

test("huecosValidos limpia lo que llega del navegador", () => {
  assert.deepEqual(huecosValidos([1, "0", 1, 9, -1, "x"]), [0, 1]);
  assert.deepEqual(huecosValidos("todo"), []);
});

test("con una corrección sin responder la tarjeta vuelve aunque ya esté grabada", () => {
  const vieja = { clase: "stem", importado_at: "2026-12-01", aprobado_at: null };
  assert.equal(quedaEnPortal(true, [vieja]), false);
  assert.equal(quedaEnPortal(true, [vieja], true), true);
});

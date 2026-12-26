import { test } from "node:test";
import assert from "node:assert/strict";
import { ESTRENO_STUDIOS, esDeStudios } from "./pdf/estreno.ts";

const ANTES = new Date("2026-12-23T18:00:00Z");

test("lo emitido desde el estreno usa el diseño nuevo", () => {
  assert.equal(esDeStudios(ESTRENO_STUDIOS), true);
  assert.equal(esDeStudios(new Date("2027-01-10T18:00:00Z"), "COT-0200"), true);
});

test("lo emitido antes conserva el diseño con el que se mandó", () => {
  assert.equal(esDeStudios(ANTES), false);
  assert.equal(esDeStudios(ANTES, "COT-0150"), false);
});

test("las cotizaciones pasadas a mano usan el nuevo aunque sean de antes", () => {
  assert.equal(esDeStudios(ANTES, "COT-0149"), true);
});

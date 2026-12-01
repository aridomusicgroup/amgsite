// Pruebas de cuál ZIP "para grabar" le toca a cada músico (correo y portal).
// Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { esPaquete, elegirPaquete, ascii } from "./musico-paquete.ts";

const PREVIO = { archivo: "EFIMERO 123bpm Em.wav", id: "id-previo" };
const TROMBON = { archivo: "EFIMERO 123bpm Em - PARA GRABAR TROMBON.zip", id: "id-trombon" };
const CHARCHETAS = { archivo: "EFIMERO 123bpm Em - PARA GRABAR CHARCHETAS.zip", id: "id-charchetas" };

test("un paquete es un .zip de PARA GRABAR; el previo no lo es", () => {
  assert.equal(esPaquete(TROMBON.archivo), true);
  assert.equal(esPaquete("OTRA COSA.zip"), false);
  assert.equal(esPaquete(PREVIO.archivo), false);
  assert.equal(esPaquete(undefined), false);
});

test("a cada músico le toca el zip de SU instrumento", () => {
  const todos = [PREVIO, TROMBON, CHARCHETAS];
  assert.equal(elegirPaquete(todos, "Charchetas")?.id, "id-charchetas");
  assert.equal(elegirPaquete(todos, "Trombón")?.id, "id-trombon");
});

test("el instrumento se compara sin acentos ni mayúsculas", () => {
  const todos = [PREVIO, TROMBON];
  assert.equal(elegirPaquete(todos, "TROMBÓN")?.id, "id-trombon");
  assert.equal(elegirPaquete(todos, " trombon ")?.id, "id-trombon");
});

test("un instrumento que no tiene paquete NO recibe el de otro", () => {
  assert.equal(elegirPaquete([PREVIO, TROMBON, CHARCHETAS], "Tololoche"), null);
});

test("sin instrumento NUNCA se adivina: ni con un solo zip (sería el proyecto de otro músico)", () => {
  assert.equal(elegirPaquete([PREVIO, TROMBON], null), null);
  assert.equal(elegirPaquete([PREVIO, TROMBON], undefined), null);
  assert.equal(elegirPaquete([PREVIO, TROMBON], ""), null);
  assert.equal(elegirPaquete([PREVIO, TROMBON], "   "), null);
  assert.equal(elegirPaquete([PREVIO, TROMBON, CHARCHETAS], undefined), null);
});

test("sin zips, o sin lista, no hay paquete", () => {
  assert.equal(elegirPaquete([PREVIO], "Trombón"), null);
  assert.equal(elegirPaquete([], "Trombón"), null);
  assert.equal(elegirPaquete(null, "Trombón"), null);
});

test("un archivo sin id no sirve para dar un enlace", () => {
  assert.equal(elegirPaquete([{ archivo: TROMBON.archivo }], "Trombón"), null);
});

test("ascii: acentos fuera y minúsculas", () => {
  assert.equal(ascii("TROMBÓN"), "trombon");
  assert.equal(ascii("  Ñandú  "), "nandu");
});

// La misma limpieza que `soloAscii` de reaper-sync (proyecto-musico.js): si una cambia,
// la otra y sus pruebas deben cambiar juntas. Sin esto el zip se arma pero no empata y
// el músico se queda sin proyecto sin que nada lo avise.
test("ascii: quita lo que Windows no admite en un nombre y junta los espacios, como reaper-sync", () => {
  assert.equal(ascii("Voz/Coros"), "vozcoros");
  assert.equal(ascii("Bajo  sexto"), "bajo sexto");
  assert.equal(ascii("¿Qué: tal?"), "que tal");
});

test("un instrumento con barra o espacios dobles SÍ empata con el nombre del zip que arma reaper-sync", () => {
  const voz = { archivo: "T 90bpm A - PARA GRABAR VOZCOROS.zip", id: "id-voz" };
  const bajo = { archivo: "T 90bpm A - PARA GRABAR BAJO SEXTO.zip", id: "id-bajo" };
  assert.equal(elegirPaquete([PREVIO, voz, bajo], "Voz/Coros")?.id, "id-voz");
  assert.equal(elegirPaquete([PREVIO, voz, bajo], "Bajo  sexto")?.id, "id-bajo");
});

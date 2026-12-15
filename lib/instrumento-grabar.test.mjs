// Pruebas de cómo se casa una subtarea "Grabar X" de un EP con sus músicos.
// Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mismoInstrumento, instrumentoDeTarea, instrumentoParaMusico,
  asignadosA, asignacionesSueltas, otrosTemasCon, grabacionHecha,
} from "./instrumento-grabar.ts";

test("mismo instrumento sin acentos ni mayúsculas, o uno dentro del otro", () => {
  assert.equal(mismoInstrumento("Trombón", "trombon"), true);
  assert.equal(mismoInstrumento("Tololoche", "Tololoche y/o Bajo"), true);
  assert.equal(mismoInstrumento("Charchetas", "Trombón"), false);
  assert.equal(mismoInstrumento("", "Trombón"), false);
  assert.equal(mismoInstrumento(null, null), false);
});

test("'Grabar X' da el instrumento; otra cosa da null", () => {
  assert.equal(instrumentoDeTarea("Grabar Charchetas"), "Charchetas");
  assert.equal(instrumentoDeTarea("  grabar   Tololoche y/o Bajo "), "Tololoche y/o Bajo");
  assert.equal(instrumentoDeTarea("Mezclar"), null);
});

test("las voces no llevan músico de la lista", () => {
  assert.equal(instrumentoParaMusico("Grabar Voces"), null);
  assert.equal(instrumentoParaMusico("Grabar voz"), null);
  assert.equal(instrumentoParaMusico("Grabar Trombón"), "Trombón");
  assert.equal(instrumentoParaMusico("Editar y cuantizar"), null);
});

// Lo que tenía P0105 (Alfred) al empezar: el músico colgado del tema.
const ASIG = [
  { musico_id: "charly", tarea_id: "luchador", instrumento: "Trombón" },
  { musico_id: "martin", tarea_id: "luchador", instrumento: "Charchetas" },
  { musico_id: "adal", tarea_id: "luchador", instrumento: "Tololoche y/o Bajo" },
  { musico_id: "charly", tarea_id: "tu-y-yo", instrumento: "Trombón" },
];

test("cada subtarea ve sólo a quien graba SU instrumento en SU tema", () => {
  assert.deepEqual(asignadosA(ASIG, "luchador", "Trombón").map((a) => a.musico_id), ["charly"]);
  assert.deepEqual(asignadosA(ASIG, "luchador", "Tololoche y/o Bajo").map((a) => a.musico_id), ["adal"]);
  assert.deepEqual(asignadosA(ASIG, "luna", "Trombón"), []);
});

test("una asignación cuya subtarea ya no existe no se pierde de vista", () => {
  const subs = ["Hacer maqueta", "Grabar Trombón", "Grabar Charchetas", "Mezclar"];
  assert.deepEqual(asignacionesSueltas(ASIG, "luchador", subs).map((a) => a.musico_id), ["adal"]);
  assert.deepEqual(asignacionesSueltas(ASIG, "tu-y-yo", subs), []);
});

const TEMAS = [
  { id: "luchador", titulo: "LUCHADOR", es_cancion: true, subtareas: [{ titulo: "Grabar Trombón" }] },
  { id: "no-soy", titulo: "NO SOY COMO CUALQUIERA", es_cancion: true, subtareas: [{ titulo: "Grabar Trombón" }] },
  { id: "tu-y-yo", titulo: "TÚ Y YO", es_cancion: true, subtareas: [{ titulo: "Grabar Trombón" }] },
  { id: "luna", titulo: "COMO LA LUNA", es_cancion: true, subtareas: [{ titulo: "Grabar Charchetas" }] },
  { id: "suelta", titulo: "Grabar Trombón", es_cancion: false, subtareas: [] },
];

test("'también en los otros temas': sólo los que llevan ese instrumento y donde aún no está", () => {
  // Diego no está en ninguno: los otros dos temas con trombón.
  assert.deepEqual(otrosTemasCon(TEMAS, ASIG, "luchador", "Trombón", "diego").map((t) => t.id), ["no-soy", "tu-y-yo"]);
  // Charly ya está en TÚ Y YO: sólo queda NO SOY.
  assert.deepEqual(otrosTemasCon(TEMAS, ASIG, "luchador", "trombon", "charly").map((t) => t.id), ["no-soy"]);
  // Un tema donde ya está por otro instrumento tampoco cuenta (índice único músico+tema).
  assert.deepEqual(otrosTemasCon(TEMAS, ASIG, "luna", "Charchetas", "martin").map((t) => t.id), []);
});

// "Pero No Destruido" al 15-dic: el tema sigue abierto (falta mezclar), pero
// el trombón de LUCHADOR ya quedó y el de CACHORRAS no.
const SUBS_LUCHADOR = [
  { titulo: "Grabar Requinto", hecho: true },
  { titulo: "Grabar Trombón", hecho: true },
  { titulo: "Grabar Tuba", hecho: false },
];
const SUBS_CACHORRAS = [
  { titulo: "Grabar Requinto", hecho: true },
  { titulo: "Grabar Trombón", hecho: false },
];

test("en un tema de EP lo grabado lo dice SU subtarea, no el tema", () => {
  const tema = { hecho: false, es_cancion: true };
  assert.equal(grabacionHecha(tema, SUBS_LUCHADOR, "Trombon"), true);
  assert.equal(grabacionHecha(tema, SUBS_CACHORRAS, "Trombón"), false);
  // Otro instrumento del mismo tema no cuenta.
  assert.equal(grabacionHecha(tema, SUBS_LUCHADOR, "Tuba"), false);
});

test("sin subtarea que case, manda el tema; en un proyecto normal, la tarea", () => {
  assert.equal(grabacionHecha({ hecho: true, es_cancion: true }, [], "Trombón"), true);
  assert.equal(grabacionHecha({ hecho: false, es_cancion: true }, SUBS_LUCHADOR, "Acordeón"), false);
  assert.equal(grabacionHecha({ hecho: true, es_cancion: false }, [], "Trombón"), true);
  assert.equal(grabacionHecha({ hecho: false, es_cancion: false }, [], "Trombón"), false);
});

test("una asignación sin tarea no se da por grabada", () => {
  assert.equal(grabacionHecha(null, [], "Trombón"), false);
});

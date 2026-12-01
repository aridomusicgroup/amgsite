// Pruebas de cuál previo es "la pista de referencia" de una asignación del portal.
// Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { elegirReferencia, archivoDeReferencia, tipoDeAudio, proyectoReaperDe } from "./musico-referencia.ts";

const fila = (id, proyecto, tarea, extra = {}) => ({
  id,
  proyecto_id: proyecto,
  tarea_id: tarea,
  enlace_publico: `https://drive.google.com/file/d/${id}/view`,
  drive_urls: [{ archivo: "TEMA 120bpm Em.wav", id: `drive-${id}` }],
  ...extra,
});

// Las filas llegan de la más nueva a la más vieja, como las devuelve la consulta.

test("un tema de EP toma el previo de SU tema, aunque haya uno más nuevo de otro", () => {
  const filas = [fila("nuevo", "P1", "EFIMERO"), fila("viejo", "P1", "PROFECIA")];
  const r = elegirReferencia(filas, { tareaId: "PROFECIA", proyectoId: "P1", esTema: true });
  assert.equal(r?.id, "viejo");
});

test("un tema de EP sin previo propio NO cae al del disco (era el bug de PROFECÍA)", () => {
  const filas = [fila("efimero", "P1", "EFIMERO")];
  const r = elegirReferencia(filas, { tareaId: "PROFECIA", proyectoId: "P1", esTema: true });
  assert.equal(r, null);
});

test("un proyecto normal sin previo en su tarea toma el más nuevo del proyecto", () => {
  const filas = [fila("a", "P1", null), fila("b", "P1", "OTRA")];
  const r = elegirReferencia(filas, { tareaId: "GRABAR", proyectoId: "P1", esTema: false });
  assert.equal(r?.id, "a");
});

test("sin tarea, el previo del proyecto", () => {
  const r = elegirReferencia([fila("a", "P1", null)], { tareaId: null, proyectoId: "P1", esTema: false });
  assert.equal(r?.id, "a");
});

test("no se mezclan proyectos distintos", () => {
  const r = elegirReferencia([fila("a", "P2", null)], { tareaId: null, proyectoId: "P1", esTema: false });
  assert.equal(r, null);
});

test("sin filas no hay referencia", () => {
  assert.equal(elegirReferencia([], { tareaId: null, proyectoId: "P1", esTema: false }), null);
});

test("el archivo de la referencia es el primero de drive_urls", () => {
  const f = fila("a", "P1", null, {
    drive_urls: [{ archivo: "uno.wav", id: "d1" }, { archivo: "dos.wav", id: "d2" }],
  });
  assert.deepEqual(archivoDeReferencia(f), { archivo: "uno.wav", id: "d1" });
});

test("sin archivos en Drive no hay nada que reproducir", () => {
  assert.equal(archivoDeReferencia(fila("a", "P1", null, { drive_urls: null })), null);
  assert.equal(archivoDeReferencia(fila("a", "P1", null, { drive_urls: [] })), null);
  assert.equal(archivoDeReferencia(fila("a", "P1", null, { drive_urls: [{ archivo: "x.wav" }] })), null);
  assert.equal(archivoDeReferencia(null), null);
});

test("el tipo de audio sale de la extensión, sin importar mayúsculas", () => {
  assert.equal(tipoDeAudio("TEMA 120bpm Em.wav"), "audio/wav");
  assert.equal(tipoDeAudio("TEMA.WAV"), "audio/wav");
  assert.equal(tipoDeAudio("TEMA.mp3"), "audio/mpeg");
  assert.equal(tipoDeAudio("TEMA.zip"), "application/octet-stream");
  assert.equal(tipoDeAudio(""), "application/octet-stream");
});

test("un zip que viaja en el mismo trabajo NO es la pista de referencia, aunque vaya primero", () => {
  const f = fila("a", "P1", null, {
    drive_urls: [
      { archivo: "TEMA 120bpm Em - PARA GRABAR TROMBON.zip", id: "zip" },
      { archivo: "TEMA 120bpm Em.wav", id: "wav" },
    ],
  });
  assert.deepEqual(archivoDeReferencia(f), { archivo: "TEMA 120bpm Em.wav", id: "wav" });
});

test("si el trabajo sólo trae el zip, no hay nada que reproducir", () => {
  const f = fila("a", "P1", null, { drive_urls: [{ archivo: "TEMA - PARA GRABAR TROMBON.zip", id: "zip" }] });
  assert.equal(archivoDeReferencia(f), null);
});

test("proyectoReaperDe: el enlace sólo sale si el aviso lo dejó y es de Drive", () => {
  const url = "https://drive.google.com/file/d/abc123DEF456ghi/view";
  assert.equal(proyectoReaperDe({ opciones: { paqueteUrl: url } }), url);
  assert.equal(proyectoReaperDe({ opciones: {} }), null);
  assert.equal(proyectoReaperDe({ opciones: null }), null);
  assert.equal(proyectoReaperDe({}), null);
  assert.equal(proyectoReaperDe(null), null);
});

test("proyectoReaperDe: un valor que no es un enlace de Drive no se ofrece (opciones es JSON libre)", () => {
  assert.equal(proyectoReaperDe({ opciones: { paqueteUrl: "https://otro.com/x.zip" } }), null);
  assert.equal(proyectoReaperDe({ opciones: { paqueteUrl: "javascript:alert(1)" } }), null);
  assert.equal(proyectoReaperDe({ opciones: { paqueteUrl: 42 } }), null);
});

// Reglas del "Beat para canal": dónde cae cada render en Drive, cuándo sigue
// "Por publicar" y de dónde sale el paquete para BeatStars.
// Lo que importa: la carpeta que se publica (ENTREGA) sólo recibe lo que el
// comprador debe tener. Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  esBeatDeCanal, nombreCarpetaBeat, destinoDeBeat, siguePorPublicar,
  carpetaPaquete, enlacePaquete, formatosFaltantes, datosParaBeatStars, validarFicha,
} from "./beat-proyecto.ts";

test("es beat de canal sólo en Producción tipo beat", () => {
  assert.equal(esBeatDeCanal({ clase: "produccion", tipo: "beat" }), true);
  assert.equal(esBeatDeCanal({ clase: "interna", tipo: "beat" }), false);
  assert.equal(esBeatDeCanal({ clase: "produccion", tipo: "beat_personalizado" }), false);
});

test("la carpeta lleva folio para que dos beats con el mismo nombre no compartan archivos", () => {
  assert.equal(nombreCarpetaBeat("P0091", "ÁRIDO X ALE"), "P0091 — ÁRIDO X ALE");
  assert.equal(nombreCarpetaBeat(null, null), "SIN-FOLIO — Beat");
  assert.equal(nombreCarpetaBeat("P1", "x".repeat(300)).length, 120);
});

test("entregables: mp3 y wav van a su subcarpeta de ENTREGA", () => {
  assert.deepEqual(destinoDeBeat({ tipo: "entregables" }), {
    base: [],
    porExtension: { mp3: ["ENTREGA", "MP3"], wav: ["ENTREGA", "WAV"] },
  });
});

test("stems normales van a ENTREGA/STEMS", () => {
  assert.deepEqual(destinoDeBeat({ tipo: "stems" }), { base: ["ENTREGA", "STEMS"] });
});

test("nada que no sea la entrega cae en la carpeta que se publica", () => {
  const fuera = [
    destinoDeBeat({ tipo: "previo" }),
    destinoDeBeat({ tipo: "musico" }),
    destinoDeBeat({ tipo: "stems", sufijoStems: " SIN FX" }),
    destinoDeBeat({ tipo: "entregables", silenciado: true }),
  ];
  for (const d of fuera) {
    assert.ok(!d.base.includes("ENTREGA"), d.base.join("/"));
    assert.equal(d.porExtension, undefined);
  }
  assert.deepEqual(fuera[2].base, ["STEMS SIN FX"]);
});

test("sigue por publicar mientras está abierto y sin beat ligado", () => {
  const base = { beatId: null, driveFolderId: null };
  for (const estado of ["cola", "produccion", "revision", "pausado"]) {
    assert.equal(siguePorPublicar({ ...base, estado }, false), true, estado);
  }
  assert.equal(siguePorPublicar({ ...base, estado: "cancelado" }, false), false);
  // Los viejos que ya se cerraron no reaparecen.
  assert.equal(siguePorPublicar({ ...base, estado: "cerrado", driveFolderId: "abc" }, false), false);
  assert.equal(siguePorPublicar({ ...base, estado: "entregado" }, false), false);
  assert.equal(siguePorPublicar({ ...base, estado: "entregado", driveFolderId: "abc" }, false), true);
});

test("con su beat en la tienda ya no está pendiente; si el beat se borró, vuelve", () => {
  const p = { estado: "produccion", beatId: "TK1", driveFolderId: "abc" };
  assert.equal(siguePorPublicar(p, true), false);
  assert.equal(siguePorPublicar(p, false), true);
});

test("el paquete cuelga de la carpeta del beat en el disco", () => {
  const raiz = "X:\\REAPER Media\\LATINOGANG\\CATALOGO\\MI BEAT";
  assert.equal(carpetaPaquete([`${raiz}\\ENTREGABLES\\MI BEAT.mp3`]), `${raiz}\\BEATSTARS`);
  assert.equal(carpetaPaquete([`${raiz}\\ENTREGABLES\\MI BEAT STEMS\\BASS.wav`]), `${raiz}\\BEATSTARS`);
  assert.equal(carpetaPaquete(["X:\\otra\\cosa.wav"]), null);
  assert.equal(carpetaPaquete(null), null);
});

test("el enlace del paquete codifica espacios y acentos", () => {
  assert.equal(enlacePaquete("X:\\Á B\\BEATSTARS"), "arido-reaper://paquete?ruta=X%3A%5C%C3%81%20B%5CBEATSTARS");
});

test("dice qué formatos faltan antes de publicar", () => {
  assert.deepEqual(formatosFaltantes({ MP3: 1, WAV: 0 }), ["WAV", "STEMS"]);
  assert.deepEqual(formatosFaltantes(null), ["MP3", "WAV", "STEMS"]);
  assert.deepEqual(formatosFaltantes({ MP3: 1, WAV: 1, STEMS: 7 }), []);
});

test("los datos para pegar en BeatStars no inventan lo que no hay", () => {
  assert.equal(
    datosParaBeatStars({ titulo: "MI BEAT", bpm: 130, tonalidad: "Dm", etiquetas: ["corrido", "tumbado"] }),
    "Título: MI BEAT\nBPM: 130\nTonalidad: Dm\nEtiquetas: corrido, tumbado",
  );
  assert.equal(datosParaBeatStars({ titulo: "MI BEAT", bpm: null, tonalidad: null, etiquetas: [] }), "Título: MI BEAT");
});

test("BPM y tonalidad son obligatorios para publicar", () => {
  assert.deepEqual(validarFicha("130", " Dm "), { ok: true, bpm: 130, key: "Dm" });
  assert.equal(validarFicha("", "Dm").ok, false);
  assert.equal(validarFicha("19", "Dm").ok, false);
  assert.equal(validarFicha("130", "").ok, false);
  assert.equal(validarFicha("130", "x".repeat(13)).ok, false);
});

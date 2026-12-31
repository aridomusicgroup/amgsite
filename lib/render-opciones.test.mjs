// Pruebas de la validación del cuadro de opciones de render (silenciar canales).
// Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { leerOpciones, sufijoCarpetaStems, pistasEfectivas, minutosCadena, LIMITE_CADENA_MIN } from "./render-opciones.ts";

const ID1 = "{E9F2C49E-24E1-435C-BDDF-0A954CB4ED95}";
const ID2 = "{3C8068A7-6FA0-4A74-9F2D-1446644F31BE}";

test("silenciar: acepta una lista de pistas con su id y nombre", () => {
  const r = leerOpciones({ silenciar: [{ id: ID1, nombre: "CHARCHETAS" }, { id: ID2, nombre: "C414" }] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.op.silenciar, [{ id: ID1, nombre: "CHARCHETAS" }, { id: ID2, nombre: "C414" }]);
});

test("silenciar: una lista vacía no deja rastro en las opciones", () => {
  const r = leerOpciones({ silenciar: [] });
  assert.equal(r.ok, true);
  assert.equal(r.op, null);
});

test("silenciar: un id repetido se guarda una sola vez", () => {
  const r = leerOpciones({ silenciar: [{ id: ID1, nombre: "A" }, { id: ID1.toLowerCase(), nombre: "A" }] });
  assert.equal(r.ok, true);
  assert.equal(r.op.silenciar.length, 1);
});

test("silenciar: rechaza lo que no sea una lista", () => {
  assert.equal(leerOpciones({ silenciar: "CHARCHETAS" }).ok, false);
  assert.equal(leerOpciones({ silenciar: { id: ID1 } }).ok, false);
});

test("silenciar: rechaza un id que no es un GUID de REAPER", () => {
  assert.equal(leerOpciones({ silenciar: [{ id: "CHARCHETAS", nombre: "CHARCHETAS" }] }).ok, false);
  assert.equal(leerOpciones({ silenciar: [{ id: "{1; DROP TABLE}", nombre: "x" }] }).ok, false);
  assert.equal(leerOpciones({ silenciar: [{ nombre: "sin id" }] }).ok, false);
});

test("silenciar: recorta el nombre y tolera que falte", () => {
  const largo = "X".repeat(500);
  const r = leerOpciones({ silenciar: [{ id: ID1, nombre: largo }, { id: ID2 }] });
  assert.equal(r.ok, true);
  assert.equal(r.op.silenciar[0].nombre.length, 120);
  assert.equal(r.op.silenciar[1].nombre, ID2);
});

test("silenciar: rechaza listas absurdamente largas", () => {
  const mil = Array.from({ length: 300 }, (_, i) => ({
    id: `{00000000-0000-0000-0000-${String(i).padStart(12, "0")}}`, nombre: `T${i}`,
  }));
  assert.equal(leerOpciones({ silenciar: mil }).ok, false);
});

test("rango: un tramo de exactamente 1 s se acepta aunque el punto flotante lo deje en 0.9999999999999999", () => {
  // La UI trabaja a centésimas; (inicio + 1) - inicio no siempre da 1 exacto.
  let rechazados = 0;
  for (let c = 0; c <= 60000; c++) {
    const inicio = c / 100;
    if (!leerOpciones({ rango: { inicio, fin: inicio + 1 } }).ok) rechazados++;
  }
  assert.equal(rechazados, 0);
});

test("rango: un tramo que de verdad dura menos de 1 s se sigue rechazando", () => {
  assert.equal(leerOpciones({ rango: { inicio: 10, fin: 10.9 } }).ok, false);
  assert.equal(leerOpciones({ rango: { inicio: 10, fin: 10.99 } }).ok, false);
  assert.equal(leerOpciones({ rango: { inicio: 10, fin: 11 } }).ok, true);
});

// ── Stems con cadena de bus ──────────────────────────────────────────────────

test("cadena: acepta 'color' y 'completa' y las guarda tal cual", () => {
  assert.equal(leerOpciones({ cadena: "color" }).op.cadena, "color");
  assert.equal(leerOpciones({ cadena: "completa" }).op.cadena, "completa");
});

test("cadena: null o ausente no deja rastro (los stems salen como siempre)", () => {
  assert.equal(leerOpciones({ cadena: null }).op, null);
  assert.equal(leerOpciones({}).op, null);
});

test("cadena: rechaza cualquier valor que no sea de la lista (el script lo ignoraría y entregaría otra cosa)", () => {
  for (const malo of ["ninguna", "COLOR", "", "color ", 1, true, ["color"], { nivel: "color" }]) {
    const r = leerOpciones({ cadena: malo });
    assert.equal(r.ok, false, `debió rechazar ${JSON.stringify(malo)}`);
  }
});

test("cadena: no se combina con 'sin FX' (apagar todo apaga justo la cadena que se pidió)", () => {
  const r = leerOpciones({ cadena: "color", sinFx: true });
  assert.equal(r.ok, false);
  assert.match(r.error, /sin FX/i);
  assert.equal(leerOpciones({ sinFx: true }).ok, true);          // cada una por separado sí
  assert.equal(leerOpciones({ cadena: "completa" }).ok, true);
});

test("sufijoCarpetaStems: es el mismo que usa el script, y cada variante cae en su carpeta", () => {
  // Debe coincidir con `sufijoStems` de reaper-sync/render.js: si no, el script
  // renderiza en una carpeta y Drive sube a otra (o pisa los stems ya entregados).
  assert.equal(sufijoCarpetaStems({}), "");
  assert.equal(sufijoCarpetaStems({ sinFx: true }), " SIN FX");
  assert.equal(sufijoCarpetaStems({ cadena: "color" }), " BUS");
  assert.equal(sufijoCarpetaStems({ cadena: "completa" }), " BUS COMPLETO");
  assert.equal(sufijoCarpetaStems({ cadena: "otra" }), "");
  assert.equal(sufijoCarpetaStems({ cadena: undefined, sinFx: false }), "");
});

test("pistasEfectivas: en modo cadena los retornos de FX no se exportan aparte", () => {
  const pistas = [
    { nombre: "VOX GRP", retorno: false },
    { nombre: "FX", retorno: true },
    { nombre: "HALL", retorno: true },
    { nombre: "BASS", retorno: false },
  ];
  const marcadas = new Set(["VOX GRP", "FX", "HALL", "BASS"]);
  assert.deepEqual(pistasEfectivas(pistas, marcadas, "color"), ["VOX GRP", "BASS"]);
  assert.deepEqual(pistasEfectivas(pistas, marcadas, "completa"), ["VOX GRP", "BASS"]);
  // Sin cadena se respeta lo marcado, retornos incluidos.
  assert.deepEqual(pistasEfectivas(pistas, marcadas, null), ["VOX GRP", "FX", "HALL", "BASS"]);
});

test("pistasEfectivas: un nombre que también lo lleva una pista que no es retorno se conserva", () => {
  // HI GTR existe como hija de GTR GRP y como retorno dentro de FX: por nombre salen las dos.
  const pistas = [
    { nombre: "HI GTR", retorno: false },
    { nombre: "HI GTR", retorno: true },
    { nombre: "HALL", retorno: true },
  ];
  assert.deepEqual(pistasEfectivas(pistas, new Set(["HI GTR", "HALL"]), "color"), ["HI GTR"]);
});

test("pistasEfectivas: sin el dato `retorno` (filas viejas del inventario) no quita nada", () => {
  const pistas = [{ nombre: "VOX GRP" }, { nombre: "FX" }];
  assert.deepEqual(pistasEfectivas(pistas, new Set(["VOX GRP", "FX"]), "color"), ["VOX GRP", "FX"]);
});

// ── Cadena: cuánto tarda ─────────────────────────────────────────────────────
// Medido el 2026-11-20 (SIN MIEDO, 11 stems): con cadena cada stem es una pasada
// completa de REAPER, ~3 min. La barredora da por atascado un render a los 45 min,
// así que lo que no cabe en LIMITE_CADENA_MIN se niega antes de encolar.

const nombres = (n) => Array.from({ length: n }, (_, i) => `STEM${i}`);

test("minutosCadena: cada stem es una pasada y el doble la duplica (igual que en el script)", () => {
  assert.equal(minutosCadena(11, false), 33);
  assert.equal(minutosCadena(11, true), 66);
  assert.equal(LIMITE_CADENA_MIN, 24);
});

test("cadena: lo que cabe en el tiempo se acepta (8 stems sin doble = 24 min, justo el límite)", () => {
  const r = leerOpciones({ cadena: "color", pistas: nombres(8), doble: false });
  assert.equal(r.ok, true);
});

test("cadena: lo que no cabe se rechaza antes de encolar, y dice cuánto tardaría", () => {
  const conDoble = leerOpciones({ cadena: "color", pistas: nombres(11), doble: true });
  assert.equal(conDoble.ok, false);
  assert.match(conDoble.error, /66 min/);
  const demasiados = leerOpciones({ cadena: "completa", pistas: nombres(9), doble: false });
  assert.equal(demasiados.ok, false);
  assert.match(demasiados.error, /27 min/);
});

test("cadena: sin `doble` explícito cuenta como doble (en stems el script lo prende solo)", () => {
  assert.equal(leerOpciones({ cadena: "color", pistas: nombres(5) }).ok, false);          // 5 × 3 × 2 = 30
  assert.equal(leerOpciones({ cadena: "color", pistas: nombres(4) }).ok, true);           // 24
});

test("sin cadena el tiempo no se limita (los stems de siempre salen todos juntos)", () => {
  assert.equal(leerOpciones({ pistas: nombres(60), doble: true }).ok, true);
});

// ── Proyecto de REAPER para que el músico grabe (opciones `paquete` y `pistasLibres`) ──

test("formato: acepta sólo MP3 o sólo WAV", () => {
  assert.deepEqual(leerOpciones({ formato: "mp3" }), { ok: true, op: { formato: "mp3" } });
  assert.deepEqual(leerOpciones({ formato: "wav" }), { ok: true, op: { formato: "wav" } });
});

test("formato: null o ausente no deja rastro (salen los dos, como siempre)", () => {
  assert.equal(leerOpciones({ formato: null }).op, null);
  assert.deepEqual(leerOpciones({ rpp: "A.rpp" }).op, { rpp: "A.rpp" });
});

test("formato: rechaza lo que el script no conoce (mandaría los dos sin avisar)", () => {
  for (const formato of ["flac", "MP3", "", true, ["mp3"]]) assert.equal(leerOpciones({ formato }).ok, false);
});

test("paquete: sólo el booleano true se conserva; cualquier otra cosa se ignora", () => {
  assert.equal(leerOpciones({ paquete: true }).op.paquete, true);
  assert.equal(leerOpciones({ paquete: false }).op, null);
  assert.equal(leerOpciones({ paquete: "true" }).op, null);
  assert.equal(leerOpciones({ paquete: 1 }).op, null);
});

test("pistasLibres: un entero de 1 a 4 (el tope del portal)", () => {
  for (const n of [1, 2, 3, 4]) {
    const r = leerOpciones({ paquete: true, pistasLibres: n });
    assert.equal(r.ok, true);
    assert.equal(r.op.pistasLibres, n);
  }
});

test("pistasLibres: fuera de rango o no entero es un error, no se ajusta en silencio", () => {
  for (const malo of [0, 5, 9, -1, 1.5, "dos", NaN]) {
    const r = leerOpciones({ paquete: true, pistasLibres: malo });
    assert.equal(r.ok, false, `debió rechazar ${String(malo)}`);
    assert.match(r.error, /1 a 4/);
  }
});

test("pistasLibres: un texto numérico del formulario se acepta como número", () => {
  assert.equal(leerOpciones({ paquete: true, pistasLibres: "3" }).op.pistasLibres, 3);
});

test("pistasLibres sin paquete no se guarda: no cambiaría nada", () => {
  assert.equal(leerOpciones({ pistasLibres: 2 }).op, null);
});

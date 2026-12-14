// Pruebas de las reglas de "Detalles de tu proyecto" (lo que el cliente ve y escribe).
// Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  limpiarDetalle, estadoDeCampo, aplicarEdicionCliente, camposTrasCambioDelEquipo,
  tipoLlevaMusica, camposQueFaltan, MAX_NOTAS_PROYECTO, MAX_NOTAS_TEMA,
} from "./detalles-cliente.ts";
import { limpiarCompas } from "./compas.ts";

const VACIO = { tonalidad: null, bpm: null, compas: null, notas: null, camposCliente: [] };

// ── Limpieza de lo que escribe el cliente ───────────────────────────────────

test("BPM: se redondea y se exige el mismo rango que el previo para músico (20-400)", () => {
  assert.deepEqual(limpiarDetalle("bpm", "128.4"), { ok: true, valor: 128 });
  assert.deepEqual(limpiarDetalle("bpm", 154), { ok: true, valor: 154 });
  assert.equal(limpiarDetalle("bpm", "19").ok, false);
  assert.equal(limpiarDetalle("bpm", "401").ok, false);
  assert.equal(limpiarDetalle("bpm", "rápido").ok, false);
});

test("un campo vacío es 'sin dato', no un error", () => {
  for (const c of ["tonalidad", "bpm", "compas"]) {
    assert.deepEqual(limpiarDetalle(c, ""), { ok: true, valor: null });
    assert.deepEqual(limpiarDetalle(c, "   "), { ok: true, valor: null });
    assert.deepEqual(limpiarDetalle(c, null), { ok: true, valor: null });
  }
});

test("compás: acepta '6 / 8' y rechaza lo que no es compás", () => {
  assert.deepEqual(limpiarDetalle("compas", "6 / 8"), { ok: true, valor: "6/8" });
  assert.equal(limpiarDetalle("compas", "6/7").ok, false);
  assert.equal(limpiarDetalle("compas", "tres cuartos").ok, false);
});

test("el compás se valida igual que lib/compas (la copia no se desvía)", () => {
  for (const v of ["4/4", "6 / 8", "12/8", "7/8", "6/7", "0/4", "99/4", "1/32", "3/64", "x", "4", "4/", "/4", "100/4"]) {
    assert.deepEqual(limpiarDetalle("compas", v).valor ?? null, limpiarCompas(v), v);
  }
});

test("tonalidad: máximo 12, sin caracteres raros ni marcado", () => {
  assert.deepEqual(limpiarDetalle("tonalidad", " F#m "), { ok: true, valor: "F#m" });
  assert.deepEqual(limpiarDetalle("tonalidad", "Si bemol"), { ok: true, valor: "Si bemol" });
  assert.equal(/[<>]/.test(limpiarDetalle("tonalidad", "<b>Am</b>").valor), false);
  assert.equal(limpiarDetalle("tonalidad", "x".repeat(40)).valor.length, 12);
});

// ── Quién puede tocar qué ────────────────────────────────────────────────────

test("campo vacío y proyecto en cola: el cliente lo llena", () => {
  assert.equal(estadoDeCampo({ campo: "bpm", valor: null, camposCliente: [], estado: "cola" }), "editable");
});

test("campo que ya puso el estudio: se ve, pero no se toca", () => {
  assert.equal(estadoDeCampo({ campo: "bpm", valor: 140, camposCliente: [], estado: "cola" }), "del_estudio");
});

test("campo que puso el propio cliente: lo puede corregir mientras no arranquemos", () => {
  assert.equal(estadoDeCampo({ campo: "bpm", valor: 128, camposCliente: ["bpm"], estado: "cola" }), "editable");
});

test("al arrancar la producción el tempo se congela (ya vive en REAPER)", () => {
  assert.equal(estadoDeCampo({ campo: "bpm", valor: 128, camposCliente: ["bpm"], estado: "produccion" }), "cerrado");
  assert.equal(estadoDeCampo({ campo: "compas", valor: null, camposCliente: [], estado: "revision" }), "cerrado");
});

test("un valor del estudio sigue siendo del estudio aunque el proyecto ya arrancó", () => {
  assert.equal(estadoDeCampo({ campo: "bpm", valor: 140, camposCliente: [], estado: "produccion" }), "del_estudio");
});

// ── Aplicar lo que manda el cliente ──────────────────────────────────────────

test("el cliente llena lo vacío: queda anotado como suyo", () => {
  const r = aplicarEdicionCliente({
    actual: VACIO, estado: "cola", maxNotas: MAX_NOTAS_PROYECTO,
    cambios: { bpm: "128", tonalidad: "Am", compas: "6/8" },
  });
  assert.deepEqual(r.patch, { bpm: 128, tonalidad: "Am", compas: "6/8" });
  assert.deepEqual([...r.camposCliente].sort(), ["bpm", "compas", "tonalidad"]);
  assert.deepEqual(r.rechazados, []);
  assert.equal(r.cambios.length, 3);
});

test("no pisa lo que puso el estudio", () => {
  const r = aplicarEdicionCliente({
    actual: { ...VACIO, bpm: 140 }, estado: "cola", maxNotas: MAX_NOTAS_PROYECTO,
    cambios: { bpm: "90", tonalidad: "Am" },
  });
  assert.deepEqual(r.patch, { tonalidad: "Am" });
  assert.deepEqual(r.rechazados, [{ campo: "bpm", motivo: "estudio" }]);
  assert.deepEqual(r.camposCliente, ["tonalidad"]);
});

test("mandar el mismo valor que ya hay no cuenta como cambio ni como rechazo", () => {
  const r = aplicarEdicionCliente({
    actual: { ...VACIO, bpm: 140 }, estado: "cola", maxNotas: MAX_NOTAS_PROYECTO,
    cambios: { bpm: "140" },
  });
  assert.deepEqual(r.patch, {});
  assert.deepEqual(r.rechazados, []);
  assert.deepEqual(r.cambios, []);
});

test("el cliente puede borrar lo suyo: vuelve a quedar vacío y deja de ser 'suyo'", () => {
  const r = aplicarEdicionCliente({
    actual: { ...VACIO, bpm: 128, camposCliente: ["bpm"] }, estado: "cola", maxNotas: MAX_NOTAS_PROYECTO,
    cambios: { bpm: "" },
  });
  assert.deepEqual(r.patch, { bpm: null });
  assert.deepEqual(r.camposCliente, []);
});

test("con la producción en marcha, el tempo se rechaza pero los comentarios siguen abiertos", () => {
  const r = aplicarEdicionCliente({
    actual: VACIO, estado: "produccion", maxNotas: MAX_NOTAS_PROYECTO,
    cambios: { bpm: "128", notas: "Quiero más grave el 808" },
  });
  assert.deepEqual(r.patch, { notas: "Quiero más grave el 808" });
  assert.deepEqual(r.rechazados, [{ campo: "bpm", motivo: "cerrado" }]);
});

test("un proyecto entregado o cancelado no recibe ni comentarios", () => {
  for (const estado of ["entregado", "cerrado", "cancelado"]) {
    const r = aplicarEdicionCliente({ actual: VACIO, estado, maxNotas: MAX_NOTAS_PROYECTO, cambios: { notas: "hola" } });
    assert.deepEqual(r.patch, {}, estado);
    assert.deepEqual(r.rechazados, [{ campo: "notas", motivo: "cerrado" }], estado);
  }
});

test("un valor inválido se rechaza sin tumbar lo demás", () => {
  const r = aplicarEdicionCliente({
    actual: VACIO, estado: "cola", maxNotas: MAX_NOTAS_PROYECTO,
    cambios: { bpm: "9999", tonalidad: "Em" },
  });
  assert.deepEqual(r.patch, { tonalidad: "Em" });
  assert.deepEqual(r.rechazados, [{ campo: "bpm", motivo: "invalido" }]);
});

test("las notas se recortan al máximo y un campo ajeno se ignora", () => {
  const r = aplicarEdicionCliente({
    actual: VACIO, estado: "cola", maxNotas: MAX_NOTAS_TEMA,
    cambios: { notas: "a".repeat(MAX_NOTAS_TEMA + 500), venta_id: "x", titulo: "hackeado" },
  });
  assert.equal(r.patch.notas.length, MAX_NOTAS_TEMA);
  assert.deepEqual(Object.keys(r.patch), ["notas"]);
});

test("las notas vacías se guardan como null", () => {
  const r = aplicarEdicionCliente({
    actual: { ...VACIO, notas: "algo" }, estado: "cola", maxNotas: MAX_NOTAS_PROYECTO, cambios: { notas: "  " },
  });
  assert.deepEqual(r.patch, { notas: null });
});

// ── Cuando el equipo edita, el campo deja de ser del cliente ────────────────

test("si el equipo cambia un valor que había puesto el cliente, pasa a ser del estudio", () => {
  const nuevo = camposTrasCambioDelEquipo({
    camposCliente: ["bpm", "tonalidad"], actual: { bpm: 128, tonalidad: "Am", compas: null }, patch: { bpm: 130 },
  });
  assert.deepEqual(nuevo, ["tonalidad"]);
});

test("guardar el formulario del equipo sin tocar el valor NO le quita el campo al cliente", () => {
  const nuevo = camposTrasCambioDelEquipo({
    camposCliente: ["bpm"], actual: { bpm: 128, tonalidad: null, compas: null }, patch: { bpm: 128, tonalidad: null },
  });
  assert.equal(nuevo, null); // null = nada que actualizar
});

test("si el equipo lo vacía, el cliente puede volver a llenarlo", () => {
  const nuevo = camposTrasCambioDelEquipo({
    camposCliente: ["bpm"], actual: { bpm: 128, tonalidad: null, compas: null }, patch: { bpm: null },
  });
  assert.deepEqual(nuevo, []);
});

// ── Qué cae en la tarjeta del cliente ────────────────────────────────────────

test("qué tipos llevan tonalidad/BPM/compás (los mismos que la ficha del equipo)", () => {
  for (const t of ["beat_personalizado", "bp_letra", "grabacion", "mezcla_master", "exclusividad", null])
    assert.equal(tipoLlevaMusica(t), true, String(t));
  for (const t of ["ep", "album", "diseno", "mezcla_voces", "contenido"])
    assert.equal(tipoLlevaMusica(t), false, t);
});

test("cuántos datos le faltan por llenar al cliente", () => {
  const f = (campo, valor, camposCliente = []) => ({ campo, valor, camposCliente, estado: "cola" });
  assert.equal(camposQueFaltan([f("bpm", null), f("tonalidad", null), f("compas", 4)]), 2);
  // Lo que ya puso el estudio no le "falta" al cliente.
  assert.equal(camposQueFaltan([f("bpm", 140), f("tonalidad", null)]), 1);
});

// ── La vista que pinta la tarjeta ────────────────────────────────────────────

import { armarVista } from "./detalles-cliente.ts";

const PROY = {
  titulo: "Beat para Juan", tipo: "beat_personalizado", estado: "cola",
  tonalidad: null, bpm: null, compas: null, brief_cliente: null, campos_cliente: [],
  fecha_entrega: "2026-12-20", detalles_cliente_at: null,
};
const TEMA = (id, titulo, extra = {}) => ({
  id, titulo, tonalidad: null, bpm: null, compas: null, notas_cliente: null, campos_cliente: [], ...extra,
});

test("vista de un beat recién creado: los tres datos abiertos y faltan los tres", () => {
  const v = armarVista({ proyecto: PROY, temas: [], disponible: true });
  assert.deepEqual(v.proyecto.campos.map((c) => [c.campo, c.estado]), [
    ["tonalidad", "editable"], ["bpm", "editable"], ["compas", "editable"],
  ]);
  assert.equal(v.faltan, 3);
  assert.equal(v.proyecto.notasAbiertas, true);
  assert.equal(v.esAlbum, false);
  assert.deepEqual(v.temas, []);
});

test("lo que ya puso el estudio sale bloqueado y no le 'falta' al cliente", () => {
  const v = armarVista({ proyecto: { ...PROY, bpm: "140", tonalidad: "Dm" }, temas: [], disponible: true });
  const bpm = v.proyecto.campos.find((c) => c.campo === "bpm");
  assert.equal(bpm.valor, 140); // numérico aunque la base lo devuelva como texto
  assert.equal(bpm.estado, "del_estudio");
  assert.equal(bpm.deCliente, false);
  assert.equal(v.faltan, 1); // solo el compás
});

test("lo que puso el cliente se marca suyo y sigue editable en cola", () => {
  const v = armarVista({ proyecto: { ...PROY, bpm: 128, campos_cliente: ["bpm"] }, temas: [], disponible: true });
  const bpm = v.proyecto.campos.find((c) => c.campo === "bpm");
  assert.equal(bpm.deCliente, true);
  assert.equal(bpm.estado, "editable");
});

test("un EP no lleva tempo en el proyecto: cada canción lleva el suyo", () => {
  const v = armarVista({
    proyecto: { ...PROY, tipo: "ep", titulo: "Mi EP" },
    temas: [TEMA("t1", "Canción 1", { bpm: 120, campos_cliente: ["bpm"] }), TEMA("t2", "Canción 2")],
    disponible: true,
  });
  assert.equal(v.esAlbum, true);
  assert.deepEqual(v.proyecto.campos, []);
  assert.deepEqual(v.temas.map((t) => t.titulo), ["Canción 1", "Canción 2"]);
  assert.equal(v.temas[0].campos.length, 3);
  assert.equal(v.faltan, 2 + 3); // canción 1: tonalidad y compás; canción 2: los tres
  assert.equal(v.temas[0].maxNotas, MAX_NOTAS_TEMA);
});

test("con la producción en marcha el tempo se congela pero los comentarios siguen abiertos", () => {
  const v = armarVista({ proyecto: { ...PROY, estado: "produccion" }, temas: [], disponible: true });
  assert.ok(v.proyecto.campos.every((c) => c.estado === "cerrado"));
  assert.equal(v.proyecto.notasAbiertas, true);
  assert.equal(v.faltan, 0);
});

test("un proyecto entregado ya no recibe nada", () => {
  const v = armarVista({ proyecto: { ...PROY, estado: "entregado" }, temas: [], disponible: true });
  assert.equal(v.proyecto.notasAbiertas, false);
});

test("un diseño no lleva tonalidad/BPM/compás, solo comentarios", () => {
  const v = armarVista({ proyecto: { ...PROY, tipo: "diseno" }, temas: [], disponible: true });
  assert.deepEqual(v.proyecto.campos, []);
  assert.equal(v.proyecto.notasAbiertas, true);
});

test("con el SQL sin correr se ve todo pero nada se puede escribir", () => {
  const v = armarVista({ proyecto: PROY, temas: [], disponible: false });
  assert.equal(v.soloLectura, true);
  assert.ok(v.proyecto.campos.every((c) => c.estado !== "editable"));
  assert.equal(v.proyecto.notasAbiertas, false);
  assert.equal(v.faltan, 0);
});

// ── Avisos al equipo ─────────────────────────────────────────────────────────

import { resumirCambios, tocoTempo } from "./detalles-cliente.ts";

test("el resumen del aviso dice qué cambió, por proyecto y por canción", () => {
  const unidades = [
    { titulo: null, cambios: [
      { campo: "bpm", antes: null, despues: 128 },
      { campo: "compas", antes: null, despues: "6/8" },
      { campo: "notas", antes: null, despues: "algo" },
    ] },
    { titulo: "Canción 1", cambios: [{ campo: "tonalidad", antes: "Am", despues: null }] },
    { titulo: "Canción 2", cambios: [] },
  ];
  assert.equal(resumirCambios(unidades), "BPM 128 · compás 6/8 · comentarios; “Canción 1”: quitó tonalidad");
});

test("solo avisa de revisar REAPER cuando se movió BPM o compás", () => {
  assert.equal(tocoTempo([{ titulo: null, cambios: [{ campo: "notas", antes: null, despues: "x" }] }]), false);
  assert.equal(tocoTempo([{ titulo: "T", cambios: [{ campo: "compas", antes: null, despues: "3/4" }] }]), true);
});

// ── Fecha de entrega: oculta al cliente salvo que el equipo la palomee ──────

test("la fecha de entrega no se le enseña al cliente si nadie la palomeó", () => {
  const v = armarVista({ proyecto: PROY, temas: [], disponible: true });
  assert.equal(v.mostrarEntrega, false);
  assert.equal(v.fechaEntrega, null); // ni siquiera viaja al navegador
});

test("con 'El cliente ve la fecha' palomeado, sí se enseña", () => {
  const v = armarVista({ proyecto: { ...PROY, entrega_visible_cliente: true }, temas: [], disponible: true });
  assert.equal(v.mostrarEntrega, true);
  assert.equal(v.fechaEntrega, "2026-12-20");
});

test("palomeado pero sin fecha: se enseña el renglón como 'por definir'", () => {
  const v = armarVista({ proyecto: { ...PROY, fecha_entrega: null, entrega_visible_cliente: true }, temas: [], disponible: true });
  assert.equal(v.mostrarEntrega, true);
  assert.equal(v.fechaEntrega, null);
});

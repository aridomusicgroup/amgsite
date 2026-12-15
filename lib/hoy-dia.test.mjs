// Pruebas de "Tu día". Lo que NO debe pasar: que una tarea cuyo día ya pasó
// desaparezca (se arrastra a hoy), que lo de un proyecto pausado aparezca, o
// que una tarea palomeada ayer cuente como hecha hoy.
// Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { armarDia, agruparPorProyecto } from "./hoy-dia.ts";

const HOY = "2026-12-13";
const MANANA = "2026-12-14";
const t = (id, extra = {}) => ({
  id, titulo: id, fecha: null, hecho: false, completadaEl: null, responsableId: "luis",
  proyectoId: "p1", proyecto: "P0114 · Bien loko", proyectoEstado: "produccion", proyectoEntrega: null, ...extra,
});

test("hoy: lo agendado para hoy y lo que viene arrastrándose, lo más arrastrado arriba", () => {
  const d = armarDia([
    t("hoy", { fecha: HOY }),
    t("de-hace-3", { fecha: "2026-12-10" }),
    t("manana", { fecha: MANANA }),
    t("sin-dia"),
  ], HOY, MANANA, "luis");
  assert.deepEqual(d.hoy.map((x) => [x.id, x.arrastre]), [["de-hace-3", 3], ["hoy", 0]]);
  assert.deepEqual(d.manana.map((x) => x.id), ["manana"]);
  assert.deepEqual(d.sinDia.map((x) => x.id), ["sin-dia"]);
});

test("lo de proyectos pausados o entregados no aparece en ningún lado", () => {
  const d = armarDia([
    t("pausada", { fecha: HOY, proyectoEstado: "pausado" }),
    t("pausada-sin-dia", { proyectoEstado: "pausado" }),
    t("entregada", { fecha: HOY, proyectoEstado: "entregado" }),
  ], HOY, MANANA, "luis");
  assert.equal(d.hoy.length + d.sinDia.length + d.manana.length, 0);
});

test("hechas hoy: sólo lo palomeado hoy (en México)", () => {
  const d = armarDia([
    t("hoy", { hecho: true, completadaEl: HOY }),
    t("ayer", { hecho: true, completadaEl: "2026-12-12" }),
  ], HOY, MANANA, "luis");
  assert.deepEqual(d.hechasHoy.map((x) => x.id), ["hoy"]);
});

test("cada quien ve lo suyo; sin responsable = todo el equipo", () => {
  const ts = [t("mia", { fecha: HOY }), t("de-eliud", { fecha: HOY, responsableId: "eliud" })];
  assert.deepEqual(armarDia(ts, HOY, MANANA, "luis").hoy.map((x) => x.id), ["mia"]);
  assert.equal(armarDia(ts, HOY, MANANA, null).hoy.length, 2);
});

test("sin día: primero lo de entrega más cercana, y se agrupa por proyecto", () => {
  const d = armarDia([
    t("a", { proyectoId: "p2", proyecto: "P0102", proyectoEntrega: null }),
    t("b", { proyectoId: "p1", proyecto: "P0112", proyectoEntrega: "2026-12-18" }),
    t("c", { proyectoId: "p2", proyecto: "P0102", proyectoEntrega: null }),
  ], HOY, MANANA, "luis");
  assert.deepEqual(d.sinDia.map((x) => x.id), ["b", "a", "c"]);
  const g = agruparPorProyecto(d.sinDia);
  assert.deepEqual(g.map((x) => [x.proyecto, x.tareas.length]), [["P0112", 1], ["P0102", 2]]);
});

test("una canción de EP no cuenta como pendiente sin día, pero sí sale si alguien le puso día", () => {
  const d = armarDia([
    t("tema", { esCancion: true }),
    t("tema-hoy", { esCancion: true, fecha: HOY }),
  ], HOY, MANANA, "luis");
  assert.deepEqual(d.sinDia.map((x) => x.id), []);
  assert.deepEqual(d.hoy.map((x) => x.id), ["tema-hoy"]);
});

// ── Urgencia por la entrega del proyecto ────────────────────────────────────

import { urgenciaEntrega, DIAS_CERCA } from "./hoy-dia.ts";

test("sin fecha de entrega o lejos: no avisa nada", () => {
  assert.equal(urgenciaEntrega(null, HOY), null);
  assert.equal(urgenciaEntrega("2026-12-31", HOY), null);
  assert.equal(urgenciaEntrega("2026-12-21", HOY), null); // 8 días
});

test("dentro de la semana se empieza a pintar, sin pedir prioridad todavía", () => {
  const u = urgenciaEntrega("2026-12-20", HOY); // 7 días
  assert.equal(DIAS_CERCA, 7);
  assert.deepEqual([u.nivel, u.dias, u.texto], ["cerca", 7, "Se entrega en 7 días"]);
});

test("a 3 días o menos pide prioridad", () => {
  assert.deepEqual(
    [urgenciaEntrega("2026-12-16", HOY).texto, urgenciaEntrega("2026-12-14", HOY).texto, urgenciaEntrega(HOY, HOY).texto],
    ["Se entrega en 3 días · dale prioridad", "Se entrega mañana · dale prioridad", "Se entrega hoy · dale prioridad"],
  );
  assert.equal(urgenciaEntrega("2026-12-16", HOY).nivel, "pronto");
  assert.equal(urgenciaEntrega(HOY, HOY).nivel, "hoy");
});

test("ya pasada la entrega: vencida, con cuántos días", () => {
  assert.deepEqual([urgenciaEntrega("2026-12-12", HOY).nivel, urgenciaEntrega("2026-12-12", HOY).texto], ["vencida", "Entrega vencida desde ayer"]);
  assert.equal(urgenciaEntrega("2026-12-08", HOY).texto, "Entrega vencida hace 5 días");
});

test("hoy: lo de entrega vencida o encima va primero, aunque otra se arrastre más", () => {
  const d = armarDia([
    t("arrastrada", { fecha: "2026-12-05" }),
    t("vencida", { fecha: HOY, proyectoId: "p2", proyectoEntrega: "2026-12-10" }),
    t("manana-entrega", { fecha: HOY, proyectoId: "p3", proyectoEntrega: "2026-12-14" }),
    t("cerca", { fecha: HOY, proyectoId: "p4", proyectoEntrega: "2026-12-19" }),
  ], HOY, MANANA, "luis");
  // "cerca" sólo se pinta: no le gana el lugar a lo que viene arrastrándose.
  assert.deepEqual(d.hoy.map((x) => x.id), ["vencida", "manana-entrega", "arrastrada", "cerca"]);
});

test("ordenarDeHoy: lo recién traído con entrega encima también sube, sin tocar el original", async () => {
  const { ordenarDeHoy } = await import("./hoy-dia.ts");
  const lista = [
    { ...t("arrastrada", { fecha: "2026-12-10" }), arrastre: 3 },
    { ...t("traida-urgente", { fecha: HOY, proyectoEntrega: HOY }), arrastre: 0 },
  ];
  assert.deepEqual(ordenarDeHoy(lista, HOY).map((x) => x.id), ["traida-urgente", "arrastrada"]);
  assert.deepEqual(lista.map((x) => x.id), ["arrastrada", "traida-urgente"]);
});

test("pasos de un tema de EP: salen como cualquier tarea (con día, sin día, hechos hoy); la canción no", () => {
  const tema = { id: "t-kh", titulo: "LA KHABALAH" };
  const d = armarDia([
    t("cancion", { esCancion: true }),
    t("Mezclar", { tema, fecha: HOY }),
    t("Masterizar", { tema }),
    t("Grabar Trombón", { tema, hecho: true, completadaEl: HOY }),
    t("de-otro", { tema, responsableId: "eliud" }),
  ], HOY, MANANA, "luis");
  assert.deepEqual(d.hoy.map((x) => x.id), ["Mezclar"]);
  assert.equal(d.hoy[0].tema.titulo, "LA KHABALAH");
  assert.deepEqual(d.sinDia.map((x) => x.id), ["Masterizar"]);
  assert.deepEqual(d.hechasHoy.map((x) => x.id), ["Grabar Trombón"]);
});

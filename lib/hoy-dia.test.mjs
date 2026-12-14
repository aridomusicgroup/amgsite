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

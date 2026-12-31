// Pruebas de qué renders en vuelo se le enseñan al cliente en su cuenta.
// Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { rendersEnCursoParaCliente, minutosEsperados, esSueltoRetenible } from "./render-en-curso.ts";

const AHORA = Date.parse("2026-12-01T18:00:00Z");
const hace = (min) => new Date(AHORA - min * 60_000).toISOString();

let n = 0;
const fila = (extra = {}) => ({
  id: `job-${++n}`,
  tipo: "previo",
  estado: "renderizando",
  previo_num: 1,
  tarea_id: null,
  created_at: hace(3),
  updated_at: hace(1),
  compartir: true,
  opciones: null,
  ...extra,
});

const entrega = (extra = {}) => ({ lote: "L1", avisar: true, conPago: false, ...extra });

test("entregables de un solo formato tardan la mitad: es una pasada en vez de dos", () => {
  assert.equal(minutosEsperados("entregables", null), 10);
  assert.equal(minutosEsperados("entregables", { formato: "mp3" }), 5);
  assert.equal(minutosEsperados("entregables", { formato: "wav", doble: true }), 10);
  // En lo demás no existe el formato: no debe cambiar el tiempo.
  assert.equal(minutosEsperados("previo", { formato: "mp3" }), 4);
});

test("un previo marcado para el cliente aparece, con su fase", () => {
  const r = rendersEnCursoParaCliente([fila({ estado: "pendiente" })], AHORA);
  assert.equal(r.length, 1);
  assert.equal(r[0].fase, "cola");
  assert.equal(r[0].tipo, "previo");
  assert.equal(r[0].previoNum, 1);
  assert.equal(rendersEnCursoParaCliente([fila({ estado: "renderizando" })], AHORA)[0].fase, "procesando");
  assert.equal(rendersEnCursoParaCliente([fila({ estado: "subiendo" })], AHORA)[0].fase, "subiendo");
});

test("un previo interno (sin compartir ni avisar) no existe para el cliente", () => {
  assert.deepEqual(rendersEnCursoParaCliente([fila({ compartir: false })], AHORA), []);
  assert.deepEqual(rendersEnCursoParaCliente([fila({ compartir: null, opciones: {} })], AHORA), []);
});

test("basta con que se haya pedido avisar, aunque `compartir` aún no se haya prendido", () => {
  const r = rendersEnCursoParaCliente([fila({ compartir: false, opciones: { avisar: true } })], AHORA);
  assert.equal(r.length, 1);
});

test("previo de músico y cuadrar a la rejilla nunca salen", () => {
  assert.deepEqual(rendersEnCursoParaCliente([fila({ tipo: "musico" }), fila({ tipo: "cuantizar" })], AHORA), []);
});

test("un render con error o ya terminado y compartido no es 'en curso'", () => {
  assert.deepEqual(rendersEnCursoParaCliente([fila({ estado: "error" })], AHORA), []);
  assert.deepEqual(rendersEnCursoParaCliente([fila({ estado: "listo" })], AHORA), []);
});

test("un renderizando que lleva más de 45 min sin moverse no cuenta (PC apagada)", () => {
  assert.deepEqual(rendersEnCursoParaCliente([fila({ updated_at: hace(46) })], AHORA), []);
  assert.equal(rendersEnCursoParaCliente([fila({ updated_at: hace(44) })], AHORA).length, 1);
});

test("sin updated_at se da por vivo, igual que el menú del admin", () => {
  assert.equal(rendersEnCursoParaCliente([fila({ updated_at: null })], AHORA).length, 1);
});

test("un pendiente de hace más de 6 horas ya no se enseña (la PC del estudio no lo va a tomar sola)", () => {
  const viejo = fila({ estado: "pendiente", created_at: hace(7 * 60), updated_at: hace(7 * 60) });
  assert.deepEqual(rendersEnCursoParaCliente([viejo], AHORA), []);
  const reciente = fila({ estado: "pendiente", created_at: hace(5 * 60), updated_at: hace(5 * 60) });
  assert.equal(rendersEnCursoParaCliente([reciente], AHORA).length, 1);
});

test("una entrega con aviso: entregables listo + stems corriendo salen los dos", () => {
  const e = fila({ tipo: "entregables", estado: "listo", compartir: false, opciones: { entrega: entrega() } });
  const s = fila({ tipo: "stems", estado: "renderizando", compartir: false, opciones: { entrega: entrega() } });
  const r = rendersEnCursoParaCliente([e, s], AHORA);
  assert.equal(r.length, 2);
  assert.equal(r.find((x) => x.tipo === "entregables").fase, "terminando");
  assert.equal(r.find((x) => x.tipo === "stems").fase, "procesando");
});

test("un listo de entrega sin hermanos vivos desaparece (el otro falló: no se queda 'casi listo' para siempre)", () => {
  const e = fila({ tipo: "entregables", estado: "listo", compartir: false, opciones: { entrega: entrega() } });
  const s = fila({ tipo: "stems", estado: "error", compartir: false, opciones: { entrega: entrega() } });
  assert.deepEqual(rendersEnCursoParaCliente([e, s], AHORA), []);
});

test("un listo de OTRA entrega no se cuelga de los renders de un lote distinto", () => {
  const e = fila({ tipo: "entregables", estado: "listo", compartir: false, updated_at: hace(30), opciones: { entrega: entrega({ lote: "A" }) } });
  const s = fila({ tipo: "stems", estado: "renderizando", compartir: false, opciones: { entrega: entrega({ lote: "B" }) } });
  const r = rendersEnCursoParaCliente([e, s], AHORA);
  assert.equal(r.length, 1);
  assert.equal(r[0].tipo, "stems");
});

test("los dos listos pero el lote aún no se cierra: siguen como 'casi listo' unos minutos, para que la tarjeta no se esfume antes que el material", () => {
  const e = fila({ tipo: "entregables", estado: "listo", compartir: false, updated_at: hace(2), opciones: { entrega: entrega() } });
  const s = fila({ tipo: "stems", estado: "listo", compartir: false, updated_at: hace(1), opciones: { entrega: entrega() } });
  const r = rendersEnCursoParaCliente([e, s], AHORA);
  assert.equal(r.length, 2);
  assert.ok(r.every((x) => x.fase === "terminando"));
});

test("pasados 5 min sin que el lote cierre, ya no se enseña 'casi listo'", () => {
  const e = fila({ tipo: "entregables", estado: "listo", compartir: false, updated_at: hace(6), opciones: { entrega: entrega() } });
  const s = fila({ tipo: "stems", estado: "listo", compartir: false, updated_at: hace(6), opciones: { entrega: entrega() } });
  assert.deepEqual(rendersEnCursoParaCliente([e, s], AHORA), []);
});

test("si un hermano de la entrega falló, el listo no se queda 'casi listo' aunque sea reciente", () => {
  const e = fila({ tipo: "entregables", estado: "listo", compartir: false, updated_at: hace(1), opciones: { entrega: entrega() } });
  const s = fila({ tipo: "stems", estado: "error", compartir: false, updated_at: hace(1), opciones: { entrega: entrega() } });
  assert.deepEqual(rendersEnCursoParaCliente([e, s], AHORA), []);
});

test("entregables o stems SUELTOS con saldo pendiente no se enseñan: nunca verá cómo acaba", () => {
  const e = fila({ tipo: "entregables" });
  const s = fila({ tipo: "stems" });
  assert.deepEqual(rendersEnCursoParaCliente([e, s], AHORA, false), []);
  assert.equal(rendersEnCursoParaCliente([e, s], AHORA, true).length, 2);
});

test("con saldo pendiente sí salen: el previo, los stems de trabajo y lo que va en una entrega", () => {
  const previo = fila({ tipo: "previo" });
  const trabajo = fila({ tipo: "stems", opciones: { avisar: true, trabajo: true } });
  const lote = fila({ tipo: "entregables", compartir: false, opciones: { entrega: entrega() } });
  assert.equal(rendersEnCursoParaCliente([previo, trabajo, lote], AHORA, false).length, 3);
});

test("esSueltoRetenible: lo que el servidor mira para saber si hace falta consultar el saldo", () => {
  assert.equal(esSueltoRetenible(fila({ tipo: "entregables" })), true);
  assert.equal(esSueltoRetenible(fila({ tipo: "stems" })), true);
  assert.equal(esSueltoRetenible(fila({ tipo: "stems", opciones: { trabajo: true } })), false);
  assert.equal(esSueltoRetenible(fila({ tipo: "previo" })), false);
  assert.equal(esSueltoRetenible(fila({ tipo: "entregables", opciones: { entrega: entrega() } })), false);
});

test("una entrega ya cerrada (retenida por saldo) no es 'en curso': para eso está el aviso del candado", () => {
  const e = fila({ tipo: "entregables", estado: "listo", compartir: false, opciones: { entrega: entrega({ cerrado: hace(5) }) } });
  assert.deepEqual(rendersEnCursoParaCliente([e], AHORA), []);
});

test("una entrega SIN aviso no se le enseña al cliente", () => {
  const s = fila({ tipo: "stems", estado: "renderizando", compartir: false, opciones: { entrega: entrega({ avisar: false }) } });
  assert.deepEqual(rendersEnCursoParaCliente([s], AHORA), []);
});

test("salen del más viejo al más nuevo", () => {
  const nuevo = fila({ created_at: hace(1) });
  const viejo = fila({ created_at: hace(9), tipo: "entregables" });
  const r = rendersEnCursoParaCliente([nuevo, viejo], AHORA);
  assert.deepEqual(r.map((x) => x.jobId), [viejo.id, nuevo.id]);
});

test("el tiempo esperado: el doble duplica lo que no es stems; los stems ya vienen dobles", () => {
  assert.equal(minutosEsperados("previo", null), 4);
  assert.equal(minutosEsperados("previo", { doble: true }), 8);
  assert.equal(minutosEsperados("entregables", { doble: true }), 20);
  assert.equal(minutosEsperados("stems", null), 6);
  assert.equal(minutosEsperados("stems", { doble: true }), 6);
  assert.equal(minutosEsperados("raro", null), 8);
});

test("al cliente NO le llega nada interno: ni opciones, ni errores, ni el tipo de cadena", () => {
  const r = rendersEnCursoParaCliente(
    [fila({ opciones: { avisar: true, doble: true, sinFx: true, cadena: "completa", silenciar: [{ id: "x", nombre: "VOZ" }] } })],
    AHORA,
  );
  assert.deepEqual(Object.keys(r[0]).sort(), ["desde", "esperadoMin", "fase", "jobId", "previoNum", "tareaId", "tipo"]);
});

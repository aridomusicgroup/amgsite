// Pruebas del ORDEN en que se leen los datos de la página del pedido del cliente.
// Lo que importa aquí no es qué devuelve cada lectura, sino cuándo arranca: la
// entrega LIBERA lo retenido (y manda un correo), y lo que se muestra después
// depende de que ya haya ocurrido. Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { cargarPedido } from "./pedido-carga.ts";

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/** Arma las 7 fuentes. Cada una anota cuándo arranca y cuándo termina. */
function armar({ acuerdos = [], detalle = { id: "p1" }, tarda = {}, falla = null } = {}) {
  const eventos = [];
  const fuente = (nombre, valor) => async () => {
    eventos.push(`${nombre}:inicio`);
    await espera(tarda[nombre] ?? 5);
    eventos.push(`${nombre}:fin`);
    if (falla === nombre) throw new Error(`falló ${nombre}`);
    return valor;
  };
  const fuentes = {
    acuerdosPendientes: fuente("acuerdos", acuerdos),
    detalle: fuente("detalle", detalle),
    comentarios: fuente("comentarios", { disponible: true, comentarios: [] }),
    detallesProyecto: fuente("detallesProyecto", { campos: 1 }),
    entrega: fuente("entrega", { finiquitado: true, saldo: 0, listas: false, urlPago: null }),
    renders: fuente("renders", [{ jobId: "r1" }]),
    enCurso: fuente("enCurso", [{ id: "n1" }]),
  };
  return { fuentes, eventos };
}

const LECTURAS = ["acuerdos", "detalle", "comentarios", "detallesProyecto"];
const pos = (eventos, e) => eventos.indexOf(e);

test("devuelve cada lectura en su sitio cuando todo sale bien", async () => {
  const { fuentes } = armar();
  const r = await cargarPedido(fuentes);
  assert.equal(r.sinAcceso, false);
  assert.deepEqual(r.detalle, { id: "p1" });
  assert.deepEqual(r.comentarios, { disponible: true, comentarios: [] });
  assert.deepEqual(r.detallesProyecto, { campos: 1 });
  assert.equal(r.entrega.finiquitado, true);
  assert.deepEqual(r.renders, [{ jobId: "r1" }]);
  assert.deepEqual(r.enCurso, [{ id: "n1" }]);
});

test("las lecturas que sólo leen arrancan todas juntas, sin esperarse", async () => {
  const { fuentes, eventos } = armar({ tarda: { acuerdos: 30, detalle: 10, comentarios: 20, detallesProyecto: 5 } });
  await cargarPedido(fuentes);
  const primerFin = Math.min(...LECTURAS.map((n) => pos(eventos, `${n}:fin`)));
  for (const n of LECTURAS) assert.ok(pos(eventos, `${n}:inicio`) < primerFin, `${n} esperó a otra lectura`);
});

test("con un acuerdo sin firmar corta: no libera nada ni lee renders", async () => {
  const { fuentes, eventos } = armar({ acuerdos: [{ familia: "produccion" }] });
  const r = await cargarPedido(fuentes);
  assert.equal(r.sinAcceso, true);
  for (const n of ["entrega", "renders", "enCurso"]) assert.ok(!eventos.some((e) => e.startsWith(`${n}:`)), `${n} se leyó pese al acuerdo pendiente`);
});

test("si el pedido no es suyo corta sin liberar nada", async () => {
  const { fuentes, eventos } = armar({ detalle: null });
  const r = await cargarPedido(fuentes);
  assert.equal(r.sinAcceso, true);
  for (const n of ["entrega", "renders", "enCurso"]) assert.ok(!eventos.some((e) => e.startsWith(`${n}:`)), `${n} se leyó con un pedido ajeno`);
});

test("la entrega arranca hasta que TERMINAN todas las lecturas de la primera etapa", async () => {
  const { fuentes, eventos } = armar({ tarda: { acuerdos: 30, detalle: 10, comentarios: 20, detallesProyecto: 5 } });
  await cargarPedido(fuentes);
  const inicioEntrega = pos(eventos, "entrega:inicio");
  for (const n of LECTURAS) assert.ok(pos(eventos, `${n}:fin`) < inicioEntrega, `la entrega arrancó antes de que terminara ${n}`);
});

test("renders y 'en preparación' esperan a que la entrega TERMINE (la liberación ya ocurrió)", async () => {
  // La entrega es la lenta: si alguien la juntara con las demás, renders/enCurso
  // arrancarían antes de que ella acabe de liberar y el cliente no vería sus archivos.
  const { fuentes, eventos } = armar({ tarda: { entrega: 40, renders: 5, enCurso: 5 } });
  await cargarPedido(fuentes);
  const finEntrega = pos(eventos, "entrega:fin");
  assert.ok(pos(eventos, "renders:inicio") > finEntrega, "renders arrancó antes de que terminara la entrega");
  assert.ok(pos(eventos, "enCurso:inicio") > finEntrega, "enCurso arrancó antes de que terminara la entrega");
});

test("renders y 'en preparación' van juntos entre sí", async () => {
  const { fuentes, eventos } = armar({ tarda: { renders: 30, enCurso: 10 } });
  await cargarPedido(fuentes);
  const primerFin = Math.min(pos(eventos, "renders:fin"), pos(eventos, "enCurso:fin"));
  assert.ok(pos(eventos, "renders:inicio") < primerFin && pos(eventos, "enCurso:inicio") < primerFin);
});

test("un error en cualquier lectura no se esconde: la carga falla", async () => {
  for (const n of ["acuerdos", "detalle", "comentarios", "detallesProyecto", "entrega", "renders", "enCurso"]) {
    const { fuentes } = armar({ falla: n });
    await assert.rejects(() => cargarPedido(fuentes), new RegExp(`falló ${n}`));
  }
});

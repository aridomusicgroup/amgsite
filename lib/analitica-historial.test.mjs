// Pruebas del historial de seguidores que pintan Analítica y Marketing.
// Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { leerHistorial } from "./analitica-historial.ts";

/** Base falsa: ordena y recorta como lo haría Supabase. */
function baseFalsa(filas) {
  let ascendente = true;
  let tope = Infinity;
  const consulta = {
    select: () => consulta,
    eq: () => consulta,
    order: (_columna, opciones) => { ascendente = opciones.ascending; return consulta; },
    limit: (n) => { tope = n; return consulta; },
    then: (resolver) => {
      const orden = [...filas].sort((a, b) => (ascendente ? 1 : -1) * a.fecha.localeCompare(b.fecha));
      resolver({ data: orden.slice(0, tope), error: null });
    },
  };
  return { from: () => consulta };
}

/** `n` días seguidos; cada día hay un seguidor más que el anterior. */
const dias = (n) => Array.from({ length: n }, (_, i) => ({
  fecha: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
  seguidores: 1000 + i,
  alcance: null,
}));

test("con más de 90 días guardados, llega hasta el más reciente", async () => {
  const historial = await leerHistorial(baseFalsa(dias(150)), "cta");
  assert.equal(historial.length, 90);
  assert.equal(historial.at(-1).seguidores, 1149);
});

test("lo entrega del más viejo al más nuevo, como lo dibuja la gráfica", async () => {
  const historial = await leerHistorial(baseFalsa(dias(150)), "cta");
  assert.equal(historial[0].seguidores, 1060);
  assert.deepEqual(historial.map((s) => s.fecha), historial.map((s) => s.fecha).toSorted());
});

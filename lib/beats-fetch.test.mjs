// Pruebas de la consulta a BeatStars al agregar un beat desde el panel.
// Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchBeatFromBeatStars } from "./beats-fetch.ts";

/** Corre la función con un `fetch` falso y devuelve lo que se le mandó. */
async function conFetchFalso(respuesta, fn) {
  const original = globalThis.fetch;
  const llamadas = [];
  globalThis.fetch = async (url, init) => {
    llamadas.push({ url, init });
    return respuesta();
  };
  try {
    return { resultado: await fn(), llamadas };
  } finally {
    globalThis.fetch = original;
  }
}

const pista = () =>
  Response.json({ data: { track: { id: "TK26740972", title: "NOCTURNO", price: 30, tags: ["corrido"] } } });

test("se identifica con un user-agent propio: BeatStars responde 403 al genérico de Node", async () => {
  const { resultado, llamadas } = await conFetchFalso(pista, () => fetchBeatFromBeatStars("TK26740972"));
  const agente = new Headers(llamadas[0].init.headers).get("user-agent");
  assert.ok(agente, "falta el user-agent");
  assert.notEqual(agente, "node");
  assert.equal(resultado.title, "NOCTURNO");
});

test("si BeatStars rechaza la consulta, el error dice el código HTTP", async () => {
  await assert.rejects(
    conFetchFalso(() => new Response(null, { status: 403 }), () => fetchBeatFromBeatStars("TK26740972")),
    /HTTP 403/,
  );
});

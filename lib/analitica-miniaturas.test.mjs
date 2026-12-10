// Pruebas de las miniaturas de Instagram: sus enlaces caducan a los pocos días,
// así que la sincronización tiene que renovar también los de publicaciones viejas.
// Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { getIgMedia } from "./meta.ts";
import { filasDeMiniaturas, miniaturaDe } from "./analitica-miniaturas.ts";

/** Instagram falso con `total` publicaciones, paginado por cursor como la Graph API. */
async function conInstagramFalso(total, fn) {
  const original = globalThis.fetch;
  const pedidas = [];
  globalThis.fetch = async (url) => {
    const q = new URL(url).searchParams;
    const desde = Number(q.get("after") ?? 0);
    const hasta = Math.min(desde + Number(q.get("limit")), total);
    pedidas.push({ desde, limit: Number(q.get("limit")) });
    const data = Array.from({ length: hasta - desde }, (_, i) => ({ id: `m${desde + i}` }));
    const paging = { cursors: { after: String(hasta) }, ...(hasta < total ? { next: "hay-mas" } : {}) };
    return Response.json({ data, paging });
  };
  try {
    return { media: await fn(), pedidas };
  } finally {
    globalThis.fetch = original;
  }
}

test("trae todas las páginas de publicaciones, no sólo las 50 más nuevas", async () => {
  const { media } = await conInstagramFalso(174, () => getIgMedia("ig", "token", 300));
  assert.equal(media.length, 174);
  assert.equal(media.at(-1).id, "m173");
});

test("no pide más publicaciones que el tope", async () => {
  const { media, pedidas } = await conInstagramFalso(1000, () => getIgMedia("ig", "token", 120));
  assert.equal(media.length, 120);
  assert.deepEqual(pedidas.map((p) => p.limit), [50, 50, 20]);
});

test("en un video la miniatura es thumbnail_url, no el archivo de video", () => {
  assert.equal(miniaturaDe({ id: "1", thumbnail_url: "foto.jpg", media_url: "video.mp4" }), "foto.jpg");
  assert.equal(miniaturaDe({ id: "2", media_url: "imagen.jpg" }), "imagen.jpg");
  assert.equal(miniaturaDe({ id: "3" }), null);
});

test("sólo renueva publicaciones ya guardadas, y sólo les toca la miniatura", () => {
  const media = [
    { id: "guardada", thumbnail_url: "nueva.jpg", like_count: 9 },
    { id: "nunca-guardada", thumbnail_url: "otra.jpg" },
  ];
  assert.deepEqual(filasDeMiniaturas("cta", media, new Set(["guardada"])), [
    { cuenta_id: "cta", media_id: "guardada", thumbnail_url: "nueva.jpg" },
  ]);
});

test("si Meta no manda miniatura, no borra la que ya había", () => {
  assert.deepEqual(filasDeMiniaturas("cta", [{ id: "guardada" }], new Set(["guardada"])), []);
});

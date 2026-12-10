// Pruebas de las publicaciones que muestra la pestaña Promoción de un beat.
// Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { conDatosDelReel } from "./beat-publicaciones.ts";

const publicacion = (extra) => ({ id: "p1", canal: "instagram", miniatura: "vencida.jpg", social_post_id: "r1", ...extra });
const reel = (extra) => ({ id: "r1", thumbnail_url: "renovada.jpg", reproducciones: 100, likes: 7, comentarios: 2, ...extra });

test("usa la miniatura renovada del reel, no la copia guardada al ligarlo", () => {
  const [p] = conDatosDelReel([publicacion()], [reel()]);
  assert.equal(p.miniatura, "renovada.jpg");
  assert.deepEqual(p.metricas, { reproducciones: 100, likes: 7, comentarios: 2 });
});

test("un video de YouTube conserva su propia miniatura", () => {
  const youtube = publicacion({ canal: "youtube", social_post_id: null, miniatura: "youtube.jpg" });
  const [p] = conDatosDelReel([youtube], [reel()]);
  assert.equal(p.miniatura, "youtube.jpg");
  assert.equal(p.metricas, null);
});

test("si el reel no tiene miniatura, se queda la guardada", () => {
  const [p] = conDatosDelReel([publicacion()], [reel({ thumbnail_url: null })]);
  assert.equal(p.miniatura, "vencida.jpg");
});

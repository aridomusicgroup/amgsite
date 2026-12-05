// Pruebas del token de envío desde REAPER y del mapeo pista -> canal.
// Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  crearTokenEnvio, leerTokenEnvio, slotDePista, TTL_ENVIO_MS, MAX_PISTAS_ENVIO,
} from "./musico-envio.ts";

const SECRETO = "secreto-de-prueba-que-no-es-el-real";
const ASIG = "11111111-2222-4333-8444-555555555555";
const MUSICO = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const AHORA = Date.parse("2026-12-05T18:00:00Z");

const DATOS = { asignacionId: ASIG, musicoId: MUSICO };

test("un token recién hecho se lee y trae a quién le toca", () => {
  const t = crearTokenEnvio(SECRETO, DATOS, AHORA);
  const r = leerTokenEnvio(SECRETO, t, AHORA + 1000);
  assert.equal(r.ok, true);
  assert.deepEqual(r.datos, DATOS);
});

test("vale 48 horas: un segundo antes sirve, justo al vencer ya no", () => {
  const t = crearTokenEnvio(SECRETO, DATOS, AHORA);
  assert.equal(TTL_ENVIO_MS, 48 * 60 * 60 * 1000);
  assert.equal(leerTokenEnvio(SECRETO, t, AHORA + TTL_ENVIO_MS - 1000).ok, true);
  const r = leerTokenEnvio(SECRETO, t, AHORA + TTL_ENVIO_MS);
  assert.equal(r.ok, false);
  assert.equal(r.motivo, "vencido");
});

test("una firma alterada, o hecha con otro secreto, no vale", () => {
  const t = crearTokenEnvio(SECRETO, DATOS, AHORA);
  const partes = t.split(".");
  const alterado = [partes[0], partes[1], partes[2].slice(0, -2) + (partes[2].endsWith("A") ? "BB" : "AA")].join(".");
  assert.equal(leerTokenEnvio(SECRETO, alterado, AHORA).motivo, "firma");
  assert.equal(leerTokenEnvio("otro-secreto", t, AHORA).motivo, "firma");
});

test("cambiar a quién va el token invalida la firma (no se puede reapuntar a otra asignación)", () => {
  const t = crearTokenEnvio(SECRETO, DATOS, AHORA);
  const [v, , firma] = t.split(".");
  const otro = Buffer.from(`${ASIG.replace("1", "9")}|${MUSICO}|${AHORA + 1000}`).toString("base64url");
  assert.equal(leerTokenEnvio(SECRETO, [v, otro, firma].join("."), AHORA).motivo, "firma");
});

test("basura, vacío o con otra forma no son un token", () => {
  for (const malo of ["", "abc", "a.b", "e1.solo", "e1..", "e2.x.y", null, undefined, 42, "e1.x.y.z"]) {
    const r = leerTokenEnvio(SECRETO, malo, AHORA);
    assert.equal(r.ok, false, `debió rechazar ${String(malo)}`);
    assert.equal(r.motivo, "formato");
  }
});

test("separación de dominio: la cookie o el enlace de login firmados con el MISMO secreto no sirven como token de envío", () => {
  // Así firma lib/musico-auth.ts: HMAC directo con el secreto sobre `musicoId|exp`.
  const payload = `${MUSICO}|${AHORA + 60_000}`;
  const firmaLogin = createHmac("sha256", SECRETO).update(payload).digest("base64url");
  const comoEnvio = `e1.${Buffer.from(payload).toString("base64url")}.${firmaLogin}`;
  assert.equal(leerTokenEnvio(SECRETO, comoEnvio, AHORA).ok, false);

  // Y uno armado con el payload de envío pero firmado con el secreto directo tampoco.
  const payloadEnvio = `${ASIG}|${MUSICO}|${AHORA + 60_000}`;
  const firmaDirecta = createHmac("sha256", SECRETO).update(payloadEnvio).digest("base64url");
  const falso = `e1.${Buffer.from(payloadEnvio).toString("base64url")}.${firmaDirecta}`;
  assert.equal(leerTokenEnvio(SECRETO, falso, AHORA).motivo, "firma");
});

test("no se crea un token para ids que no son UUID, ni sin secreto", () => {
  assert.throws(() => crearTokenEnvio(SECRETO, { asignacionId: "abc", musicoId: MUSICO }, AHORA), /id/i);
  assert.throws(() => crearTokenEnvio(SECRETO, { asignacionId: ASIG, musicoId: "a|b" }, AHORA), /id/i);
  assert.throws(() => crearTokenEnvio("", DATOS, AHORA), /secreto/i);
});

test("un token con vigencia absurda (más de 7 días) se rechaza aunque la firma sea buena", () => {
  const largo = crearTokenEnvio(SECRETO, DATOS, AHORA, 30 * 24 * 60 * 60 * 1000);
  const r = leerTokenEnvio(SECRETO, largo, AHORA);
  assert.equal(r.ok, false);
  assert.equal(r.motivo, "vigencia");
});

// ── pista -> canal ────────────────────────────────────────────────────────────

test("charchetas: cada pista cae en su canal fijo, sin importar mayúsculas", () => {
  assert.deepEqual(slotDePista("CHARCHETAS L", "Charchetas", ["L", "R"]), { slot: 0, canal: "L" });
  assert.deepEqual(slotDePista("charchetas r", "Charchetas", ["L", "R"]), { slot: 1, canal: "R" });
});

test("un canal que el instrumento no tiene no se adivina", () => {
  assert.equal(slotDePista("CHARCHETAS X", "Charchetas", ["L", "R"]), null);
  assert.equal(slotDePista("CHARCHETAS", "Charchetas", ["L", "R"]), null);
  assert.equal(slotDePista("CHARCHETAS 1", "Charchetas", ["L", "R"]), null);
});

test("sin canales fijos (trombón): el número de la pista es el hueco, del 1 al tope", () => {
  assert.deepEqual(slotDePista("TROMBON 1", "Trombón", []), { slot: 0, canal: "Pista 1" });
  assert.deepEqual(slotDePista("TROMBON 2", "Trombón", []), { slot: 1, canal: "Pista 2" });
  assert.deepEqual(slotDePista("TROMBON 4", "Trombón", []), { slot: 3, canal: "Pista 4" });
  assert.equal(MAX_PISTAS_ENVIO, 4);
});

test("sin número se toma como la primera; con 0 o más del tope, no", () => {
  assert.deepEqual(slotDePista("TROMBON", "Trombón", []), { slot: 0, canal: "Pista 1" });
  assert.equal(slotDePista("TROMBON 0", "Trombón", []), null);
  assert.equal(slotDePista("TROMBON 5", "Trombón", []), null);
  assert.equal(slotDePista("TROMBON 12", "Trombón", []), null);
  assert.equal(slotDePista("TROMBON dos", "Trombón", []), null);
});

test("una pista de otro instrumento, o que el músico inventó, no se sube sola", () => {
  assert.equal(slotDePista("BAJO 1", "Trombón", []), null);
  assert.equal(slotDePista("REFERENCIA", "Trombón", []), null);
  assert.equal(slotDePista("voz extra", "Trombón", []), null);
  assert.equal(slotDePista("", "Trombón", []), null);
  assert.equal(slotDePista("TROMBON 1", "", []), null);
});

test("el instrumento con acento, barra o espacios dobles empata igual que el nombre de pista que arma reaper-sync", () => {
  // reaper-sync (proyecto-musico.js `soloAscii`) quita acentos y \\ / : * ? " < > | ¿ ¡
  assert.deepEqual(slotDePista("VOZCOROS 1", "Voz/Coros", []), { slot: 0, canal: "Pista 1" });
  assert.deepEqual(slotDePista("BAJO SEXTO 2", "Bajo  sexto", []), { slot: 1, canal: "Pista 2" });
  assert.deepEqual(slotDePista("ACORDEON 1", "Acordeón", []), { slot: 0, canal: "Pista 1" });
});

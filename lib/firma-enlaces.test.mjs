// Pruebas de la firma de enlaces (pago de saldo y descarga de beats).
// Lo que importa: los enlaces que YA se mandaron por correo siguen sirviendo
// después de estrenar el secreto propio y después de rotar cualquier llave.
// Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { firmarEnlace, verificarEnlace, llavesDeEntorno } from "./firma-enlaces.ts";

const PAGO = "arido-pago-saldo";
const DESCARGA = "arido-descarga-beat";
const VENTA = "0b7a1e0c-3f1e-4c6a-9d0e-5a4f2f6a7b11";

const STRIPE = "sk_test_llave_vieja_de_stripe";
const SUPABASE = "llave-vieja-de-supabase-service-role";
const PROPIO_A = "a".repeat(40);
const PROPIO_B = "b".repeat(40);

// La firma TAL COMO se calculaba antes de este cambio (sin pasar por el módulo).
const firmaDeAntes = (proposito, llave, datos, largo) =>
  createHmac("sha256", `${proposito}:${llave}`).update(datos).digest("base64url").slice(0, largo);

test("sin secreto propio firma igual que antes (los enlaces ya enviados no cambian)", () => {
  const llaves = llavesDeEntorno({}, [STRIPE]);
  assert.equal(firmarEnlace(PAGO, VENTA, llaves, 32), firmaDeAntes(PAGO, STRIPE, VENTA, 32));
});

test("un enlace firmado con la llave de antes sigue sirviendo al estrenar el secreto propio", () => {
  const vieja = firmaDeAntes(PAGO, STRIPE, VENTA, 32);
  const llaves = llavesDeEntorno({ LINK_SIGNING_SECRET: PROPIO_A }, [STRIPE]);
  assert.equal(verificarEnlace(PAGO, VENTA, vieja, llaves, 32), true);
});

test("con secreto propio los enlaces NUEVOS se firman con él, no con la llave de Stripe", () => {
  const llaves = llavesDeEntorno({ LINK_SIGNING_SECRET: PROPIO_A }, [STRIPE]);
  const nueva = firmarEnlace(PAGO, VENTA, llaves, 32);
  assert.equal(nueva, firmaDeAntes(PAGO, PROPIO_A, VENTA, 32));
  assert.notEqual(nueva, firmaDeAntes(PAGO, STRIPE, VENTA, 32));
});

test("rotar Stripe NO rompe los enlaces nuevos (ya no dependen de esa llave)", () => {
  const antes = llavesDeEntorno({ LINK_SIGNING_SECRET: PROPIO_A }, [STRIPE]);
  const enlace = firmarEnlace(DESCARGA, "pedido.0.MP3", antes, 24);
  const despues = llavesDeEntorno({ LINK_SIGNING_SECRET: PROPIO_A }, ["sk_test_llave_NUEVA"]);
  assert.equal(verificarEnlace(DESCARGA, "pedido.0.MP3", enlace, despues, 24), true);
});

test("rotar el secreto propio: el anterior sigue verificando, y si se quita deja de servir", () => {
  const enlace = firmarEnlace(PAGO, VENTA, llavesDeEntorno({ LINK_SIGNING_SECRET: PROPIO_A }, []), 32);
  const rotando = llavesDeEntorno({ LINK_SIGNING_SECRET: PROPIO_B, LINK_SIGNING_SECRET_PREVIOUS: PROPIO_A }, []);
  assert.equal(verificarEnlace(PAGO, VENTA, enlace, rotando, 32), true);
  // Lo nuevo ya sale con B.
  assert.equal(firmarEnlace(PAGO, VENTA, rotando, 32), firmaDeAntes(PAGO, PROPIO_B, VENTA, 32));
  const sinAnterior = llavesDeEntorno({ LINK_SIGNING_SECRET: PROPIO_B }, []);
  assert.equal(verificarEnlace(PAGO, VENTA, enlace, sinAnterior, 32), false);
});

test("rotar la llave de Stripe CONSERVANDO la vieja en PREVIOUS mantiene vivos los enlaces viejos", () => {
  const vieja = firmaDeAntes(PAGO, STRIPE, VENTA, 32);
  const env = { LINK_SIGNING_SECRET: PROPIO_A, LINK_SIGNING_SECRET_PREVIOUS: `${STRIPE}, ${SUPABASE}` };
  const llaves = llavesDeEntorno(env, ["sk_test_llave_NUEVA"]);
  assert.equal(verificarEnlace(PAGO, VENTA, vieja, llaves, 32), true);
  // La de Supabase, guardada en la misma lista, también sirve para los enlaces de descarga viejos.
  const descargaVieja = firmaDeAntes(DESCARGA, SUPABASE, "p.0.WAV", 24);
  assert.equal(verificarEnlace(DESCARGA, "p.0.WAV", descargaVieja, llaves, 24), true);
});

test("rotar la llave de Stripe SIN guardar la vieja rompe los enlaces viejos (por eso se guarda)", () => {
  const vieja = firmaDeAntes(PAGO, STRIPE, VENTA, 32);
  const llaves = llavesDeEntorno({ LINK_SIGNING_SECRET: PROPIO_A }, ["sk_test_llave_NUEVA"]);
  assert.equal(verificarEnlace(PAGO, VENTA, vieja, llaves, 32), false);
});

test("un enlace de pago no sirve como enlace de descarga (cada uso firma distinto)", () => {
  const llaves = llavesDeEntorno({ LINK_SIGNING_SECRET: PROPIO_A }, []);
  const deDescarga = firmarEnlace(DESCARGA, VENTA, llaves, 24);
  assert.equal(verificarEnlace(PAGO, VENTA, deDescarga, llaves, 24), false);
});

test("datos alterados, firma alterada o firma de otro largo: no pasa", () => {
  const llaves = llavesDeEntorno({ LINK_SIGNING_SECRET: PROPIO_A }, []);
  const firma = firmarEnlace(PAGO, VENTA, llaves, 32);
  assert.equal(verificarEnlace(PAGO, VENTA, firma, llaves, 32), true);
  assert.equal(verificarEnlace(PAGO, VENTA.replace("0b7a", "0b7b"), firma, llaves, 32), false);
  assert.equal(verificarEnlace(PAGO, VENTA, `${firma.slice(0, -1)}${firma.endsWith("A") ? "B" : "A"}`, llaves, 32), false);
  assert.equal(verificarEnlace(PAGO, VENTA, firma.slice(0, 31), llaves, 32), false);
  assert.equal(verificarEnlace(PAGO, VENTA, "", llaves, 32), false);
});

test("sin ninguna llave no se firma ni se verifica nada", () => {
  const llaves = llavesDeEntorno({}, [undefined, null, ""]);
  assert.equal(firmarEnlace(PAGO, VENTA, llaves, 32), null);
  assert.equal(verificarEnlace(PAGO, VENTA, firmaDeAntes(PAGO, "", VENTA, 32), llaves, 32), false);
});

test("un secreto propio demasiado corto se ignora (cae a la llave de antes, no a una débil)", () => {
  const llaves = llavesDeEntorno({ LINK_SIGNING_SECRET: "corto" }, [STRIPE]);
  assert.equal(llaves.actual, null);
  assert.equal(firmarEnlace(PAGO, VENTA, llaves, 32), firmaDeAntes(PAGO, STRIPE, VENTA, 32));
});

test("espacios y comas sobrantes en PREVIOUS no inventan llaves vacías", () => {
  const llaves = llavesDeEntorno({ LINK_SIGNING_SECRET_PREVIOUS: " , ,x-llave, " }, []);
  assert.deepEqual([...llaves.anteriores], ["x-llave"]);
  // Una firma calculada con llave vacía jamás debe pasar.
  assert.equal(verificarEnlace(PAGO, VENTA, firmaDeAntes(PAGO, "", VENTA, 32), llaves, 32), false);
});

test("las llaves que devuelve no se pueden alterar desde afuera", () => {
  const llaves = llavesDeEntorno({ LINK_SIGNING_SECRET: PROPIO_A }, [STRIPE]);
  assert.throws(() => llaves.heredadas.push("otra"));
  assert.throws(() => llaves.anteriores.push("otra"));
});

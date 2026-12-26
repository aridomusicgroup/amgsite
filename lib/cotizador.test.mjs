import { test } from "node:test";
import assert from "node:assert/strict";
import { alternar, lineasDe, mensajeCotizacion, totalDe } from "./cotizador.ts";

const l = (es) => ({ es, en: es });
const cat = {
  currency: "MXN",
  bases: [
    { id: "alucines", name: l("Paquete Alucines"), tagline: l(""), price: 8200, includes: { es: [], en: [] }, includedExtras: ["tololoche"], activo: true,
      choices: [{ id: "armonia", label: l("Tu armonía"), options: [{ id: "guitarra", label: l("Guitarra") }, { id: "bajoquinto", label: l("Bajoquinto") }] }] },
    { id: "scratch", name: l("Desde cero"), tagline: l(""), price: 0, includes: { es: [], en: [] }, includedExtras: [], choices: [], activo: true },
  ],
  extras: [
    { id: "tololoche", label: l("Tololoche"), price: 600, graba: true, activo: true },
    { id: "tuba", label: l("Tuba"), price: 1500, graba: true, activo: true },
  ],
  studio: [{ id: "mezcla", label: l("Mezcla de voces"), description: l(""), price: 1500, activo: true }],
};
const sel = (x = {}) => ({ baseId: "alucines", choices: {}, extras: new Set(), studio: new Set(), ...x });

test("sin elegir nada cuenta la primera opción del paquete", () => {
  assert.deepEqual(lineasDe(cat, sel(), "es"), [{ label: "Paquete Alucines (guitarra)", price: 8200 }]);
});

test("respeta la opción elegida y suma extras y estudio", () => {
  const lineas = lineasDe(cat, sel({ choices: { armonia: "bajoquinto" }, extras: new Set(["tuba"]), studio: new Set(["mezcla"]) }), "es");
  assert.deepEqual(lineas.map((x) => x.label), ["Paquete Alucines (bajoquinto)", "+ Tuba", "Mezcla de voces"]);
  assert.equal(totalDe(lineas), 11200);
});

test("un extra que ya trae el paquete no se cobra", () => {
  assert.equal(totalDe(lineasDe(cat, sel({ extras: new Set(["tololoche"]) }), "es")), 8200);
});

test("desde cero sólo cobra los servicios de estudio", () => {
  const lineas = lineasDe(cat, sel({ baseId: "scratch", extras: new Set(["tuba"]), studio: new Set(["mezcla"]) }), "es");
  assert.deepEqual(lineas, [{ label: "Mezcla de voces", price: 1500 }]);
});

test("un catálogo sin ese paquete no truena", () => {
  assert.deepEqual(lineasDe(cat, sel({ baseId: "ya-no-existe" }), "es"), []);
});

test("alternar pone, quita y no modifica el original", () => {
  const a = new Set(["tuba"]);
  assert.deepEqual([...alternar(a, "tuba")], []);
  assert.deepEqual([...alternar(a, "trombon")], ["tuba", "trombon"]);
  assert.deepEqual([...a], ["tuba"]);
});

test("el mensaje de WhatsApp lleva renglones, total y nota", () => {
  const texto = mensajeCotizacion(lineasDe(cat, sel({ extras: new Set(["tuba"]) }), "es"), "  corrido bélico ", "es");
  assert.equal(texto, "Hola, quiero cotizar esto con Arido Studios:\n- Paquete Alucines (guitarra): $8,200 MXN\n- Tuba: $1,500 MXN\nTotal: $9,700 MXN\nMi proyecto: corrido bélico");
});

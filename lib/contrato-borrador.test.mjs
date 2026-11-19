// Pruebas del contrato en borrador POR ROLA que nace con un EP/álbum (módulo puro).
// Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  contratoAlNacer,
  conceptoDeRola,
  nombreDeRola,
  esConceptoDeRola,
  reetiquetarRola,
  NOTA_SIN_MONTO,
  NOTA_PAREJO,
  NOTA_ESTIMADO,
  NOTA_PROPORCIONAL,
  pesoDeTema,
  repartirProporcional,
  totalesDelDisco,
  contratosDeRolas,
} from "./contrato-borrador.ts";

// ── Qué proyectos nacen con contrato, y de qué tipo ──

test("un EP y un álbum nacen con un contrato por rola, de producción a la medida", () => {
  assert.equal(contratoAlNacer("ep"), "produccion");
  assert.equal(contratoAlNacer("album"), "produccion");
  assert.equal(contratoAlNacer("  Album "), "produccion");
});

test("el beat personalizado conserva su contrato al concluir; el resto no nace con contrato", () => {
  assert.equal(contratoAlNacer("beat_personalizado"), null);
  assert.equal(contratoAlNacer("grabacion"), null);
  assert.equal(contratoAlNacer("mezcla_master"), null);
  assert.equal(contratoAlNacer(null), null);
  assert.equal(contratoAlNacer(undefined), null);
});

// ── Cómo se nombra la rola en el contrato (igual que el SQL de TRiP MX) ──

test("el concepto es 'rola (tema de disco)' y no lleva la bandera del título", () => {
  assert.equal(conceptoDeRola("TRiP MX 🇲🇽", "LA KHABALAH", 0), "LA KHABALAH (tema de TRiP MX)");
  assert.equal(conceptoDeRola("TRiP MX", "  EFÍMERO ", 1), "EFÍMERO (tema de TRiP MX)");
});

test("un tema sin nombre sale como Canción N, y sin título el disco es EP / Álbum", () => {
  assert.equal(conceptoDeRola("Maquetas", "", 1), "Canción 2 (tema de Maquetas)");
  assert.equal(conceptoDeRola(null, "Uno", 0), "Uno (tema de EP / Álbum)");
  assert.equal(conceptoDeRola("🇲🇽", "Uno", 0), "Uno (tema de EP / Álbum)");
});

test("de un concepto de rola se saca el nombre de la rola, sin importar cómo se llame el disco", () => {
  assert.equal(nombreDeRola("LA KHABALAH (tema de TRiP MX)"), "LA KHABALAH");
  assert.equal(nombreDeRola("LA KHABALAH (tema de Paquete Tumbes)"), "LA KHABALAH");
  assert.equal(nombreDeRola("Canción 2 (tema de EP (vol. 1))"), "Canción 2");
  assert.equal(nombreDeRola("Beat suelto"), "Beat suelto");
});

test("sólo los conceptos 'rola (tema de disco)' cuentan como de rola", () => {
  assert.equal(esConceptoDeRola("LA KHABALAH (tema de TRiP MX)"), true);
  assert.equal(esConceptoDeRola("TRiP MX"), false);
  assert.equal(esConceptoDeRola("Paquete (de prueba)"), false);
  assert.equal(esConceptoDeRola(null), false);
});

test("al renombrar el disco cambia sólo el disco; la rola se conserva", () => {
  assert.equal(reetiquetarRola("LA KHABALAH (tema de Paquete Tumbes)", "TRiP MX 🇲🇽"), "LA KHABALAH (tema de TRiP MX)");
  assert.equal(reetiquetarRola("EFÍMERO (tema de TRiP MX)", "TRiP MX"), "EFÍMERO (tema de TRiP MX)");
  assert.equal(reetiquetarRola("Contrato cualquiera", "TRiP MX"), null, "lo que no es de rola no se toca");
});

// ── Cuánto vale cada rola ──

const ITEMS = [
  { label: "Paquete Tumbes", qty: 3, unitPrice: 5000 },
  { label: "Tololoche", qty: 3, unitPrice: 1500 },
  { label: "Trombón", qty: 2, unitPrice: 1200 },
  { label: "Charchetas", qty: 2, unitPrice: 800 },
  { label: "Mezcla de voces", qty: 3, unitPrice: 1000 },
];
const TEMAS = [
  { nombre: "LA KHABALAH", conceptos: ["Paquete Tumbes", "Tololoche", "Trombón", "Mezcla de voces"] },
  { nombre: "EFÍMERO", conceptos: ["Paquete Tumbes", "Tololoche", "Charchetas", "Trombón", "Mezcla de voces"] },
  { nombre: "PROFECÍA", conceptos: ["Paquete Tumbes", "Tololoche", "Charchetas", "Mezcla de voces"] },
];

test("el peso de un tema es lo cotizado para lo que lleva (precio unitario, una vez por tema)", () => {
  assert.equal(pesoDeTema(ITEMS, TEMAS[0].conceptos), 8700);
  assert.equal(pesoDeTema(ITEMS, TEMAS[1].conceptos), 9500);
  assert.equal(pesoDeTema(ITEMS, TEMAS[2].conceptos), 8300);
  assert.equal(pesoDeTema(ITEMS, []), 0);
  assert.equal(pesoDeTema(ITEMS, ["Algo que no se cotizó"]), 0);
});

test("repartir el total en proporción a los pesos suma exactamente el total", () => {
  assert.deepEqual(repartirProporcional(25175, [8700, 9500, 8300]), [8265, 9025, 7885]);
  const r = repartirProporcional(100, [1, 1, 1]);
  assert.deepEqual(r, [33.33, 33.33, 33.34]); // el último absorbe el redondeo
  assert.equal(Math.round(r.reduce((a, x) => a + x, 0) * 100) / 100, 100);
});

test("sin pesos (nada cotizado por tema) reparte parejo, y sin temas no reparte", () => {
  assert.deepEqual(repartirProporcional(90, [0, 0, 0]), [30, 30, 30]);
  assert.deepEqual(repartirProporcional(90, []), []);
  assert.deepEqual(repartirProporcional(0, [1, 2]), [0, 0]);
});

// ── De dónde sale el total del disco ──

test("el total es lo pactado en la cotización, con su moneda y tipo de cambio", () => {
  assert.deepEqual(
    totalesDelDisco({ id: "c", moneda: "USD", total: 1500, tipo_cambio: 17.5, total_mxn: 26250 }, null),
    { moneda: "USD", total: 1500, tipo_cambio: 17.5, total_mxn: 26250 },
  );
  assert.deepEqual(
    totalesDelDisco({ id: "c", moneda: "MXN", total: 45000, tipo_cambio: null, total_mxn: null }, null),
    { moneda: "MXN", total: 45000, tipo_cambio: null, total_mxn: 45000 },
  );
});

test("sin cotización sale de la venta; en dólares sin lo cobrado queda en pesos", () => {
  assert.deepEqual(
    totalesDelDisco(null, { moneda: "MXN", monto_cobrado: null, total_mxn: 30000 }),
    { moneda: "MXN", total: 30000, tipo_cambio: null, total_mxn: 30000 },
  );
  assert.deepEqual(
    totalesDelDisco(null, { moneda: "USD", monto_cobrado: 1800, total_mxn: 31500 }),
    { moneda: "USD", total: 1800, tipo_cambio: null, total_mxn: 31500 },
  );
  for (const cobrado of [null, 0, undefined]) {
    assert.deepEqual(
      totalesDelDisco(null, { moneda: "USD", monto_cobrado: cobrado, total_mxn: 31500 }),
      { moneda: "MXN", total: 31500, tipo_cambio: null, total_mxn: 31500 },
    );
  }
  assert.deepEqual(totalesDelDisco(null, null), { moneda: "MXN", total: 0, tipo_cambio: null, total_mxn: null });
});

// ── Los contratos de las rolas ──

const proyecto = { id: "p-1", titulo: "TRiP MX 🇲🇽", contacto_id: "c-1", venta_id: "v-1", cotizacion_id: "cot-1" };
const contacto = { nombre: "Juanjo Pemberthy", email: "Juanjo@Correo.com", telefono: "8180000000", direccion: "Calle 1, Monterrey" };
const cotizacion = { id: "cot-1", moneda: "MXN", total: 25175, tipo_cambio: null, total_mxn: 25175, items: ITEMS };

test("sale un borrador por rola, ligado a todo y con el monto proporcional", () => {
  const filas = contratosDeRolas({ proyecto, contacto, cotizacion, venta: null, temas: TEMAS });
  assert.equal(filas.length, 3);
  assert.deepEqual(filas.map((f) => f.concepto), [
    "LA KHABALAH (tema de TRiP MX)", "EFÍMERO (tema de TRiP MX)", "PROFECÍA (tema de TRiP MX)",
  ]);
  assert.deepEqual(filas.map((f) => f.monto), [8265, 9025, 7885]);
  assert.deepEqual(filas.map((f) => f.monto_mxn), [8265, 9025, 7885]);
  const f = filas[0];
  assert.equal(f.tipo, "produccion");
  assert.equal(f.estado, "borrador");
  assert.equal(f.creado_por, "auto");
  assert.equal(f.proyecto_id, "p-1");
  assert.equal(f.venta_id, "v-1");
  assert.equal(f.cotizacion_id, "cot-1");
  assert.equal(f.contacto_id, "c-1");
  assert.equal(f.cliente_nombre, "Juanjo Pemberthy");
  assert.equal(f.cliente_email, "juanjo@correo.com");
  assert.equal(f.cliente_direccion, "Calle 1, Monterrey");
  assert.equal(f.moneda, "MXN");
});

test("en dólares cada rola conserva USD, el tipo de cambio pactado y su espejo en pesos", () => {
  const filas = contratosDeRolas({
    proyecto, contacto, venta: null, temas: TEMAS,
    cotizacion: { ...cotizacion, moneda: "USD", total: 1500, tipo_cambio: 17.5, total_mxn: 26250 },
  });
  assert.deepEqual(filas.map((f) => f.moneda), ["USD", "USD", "USD"]);
  assert.deepEqual(filas.map((f) => f.tipo_cambio), [17.5, 17.5, 17.5]);
  const usd = filas.reduce((a, f) => a + f.monto, 0);
  const mxn = filas.reduce((a, f) => a + f.monto_mxn, 0);
  assert.equal(Math.round(usd * 100) / 100, 1500);
  assert.equal(Math.round(mxn * 100) / 100, 26250);
  assert.equal(filas[0].monto, 492.45);
});

test("sin conceptos por tema (canciones escritas a mano) reparte parejo el total", () => {
  const filas = contratosDeRolas({
    proyecto, contacto, venta: null,
    cotizacion: { ...cotizacion, total: 9000, total_mxn: 9000 },
    temas: [{ nombre: "Uno", conceptos: [] }, { nombre: "Dos", conceptos: [] }, { nombre: "Tres", conceptos: [] }],
  });
  assert.deepEqual(filas.map((f) => f.monto), [3000, 3000, 3000]);
});

test("sin cotización toma el total de la venta; sin nada nace en cero para capturarlo", () => {
  const conVenta = contratosDeRolas({
    proyecto, contacto, cotizacion: null, temas: TEMAS.slice(0, 2),
    venta: { moneda: "MXN", monto_cobrado: null, total_mxn: 30000 },
  });
  assert.deepEqual(conVenta.map((f) => f.monto), [15000, 15000]);

  const nada = contratosDeRolas({ proyecto, contacto, cotizacion: null, venta: null, temas: TEMAS.slice(0, 1) });
  assert.equal(nada[0].monto, 0);
  assert.equal(nada[0].moneda, "MXN");
});

test("sin contacto toma los datos del cliente de la cotización", () => {
  const [f] = contratosDeRolas({
    proyecto: { ...proyecto, contacto_id: null }, contacto: null, venta: null, temas: TEMAS.slice(0, 1),
    cotizacion: { ...cotizacion, cliente_nombre: "Juanjo", cliente_email: "JUANJO@Correo.com", cliente_telefono: "81" },
  });
  assert.equal(f.contacto_id, null);
  assert.equal(f.cliente_nombre, "Juanjo");
  assert.equal(f.cliente_email, "juanjo@correo.com");
  assert.equal(f.cliente_telefono, "81");
  assert.equal(f.cliente_direccion, null);
});

test("una rola sin conceptos cotizados no nace en $0: lleva el promedio de las demás y avisa", () => {
  const filas = contratosDeRolas({
    proyecto, contacto, venta: null,
    cotizacion: { ...cotizacion, total: 27300, total_mxn: 27300 },
    temas: [TEMAS[0], TEMAS[1], { nombre: "A mano", conceptos: [] }],
  });
  // pesos 8700 + 9500 + (promedio 9100) = 27300 = el total
  assert.deepEqual(filas.map((f) => f.monto), [8700, 9500, 9100]);
  assert.equal(filas[2].notas, NOTA_ESTIMADO);
  assert.equal(filas[0].notas, NOTA_PROPORCIONAL);
});

test("cada borrador lleva una nota que dice de dónde salió el monto", () => {
  const normal = contratosDeRolas({ proyecto, contacto, cotizacion, venta: null, temas: TEMAS });
  assert.ok(normal.every((f) => f.notas === NOTA_PROPORCIONAL));

  const parejo = contratosDeRolas({
    proyecto, contacto, venta: null, cotizacion: { ...cotizacion, total: 90, total_mxn: 90 },
    temas: [{ nombre: "Uno", conceptos: [] }, { nombre: "Dos", conceptos: [] }],
  });
  assert.ok(parejo.every((f) => f.notas === NOTA_PAREJO));

  const sinMonto = contratosDeRolas({ proyecto, contacto, cotizacion: null, venta: null, temas: TEMAS.slice(0, 1) });
  assert.equal(sinMonto[0].notas, NOTA_SIN_MONTO);
});

test("en dólares sin total en pesos pero con tipo de cambio, el espejo en pesos se calcula", () => {
  assert.deepEqual(
    totalesDelDisco({ id: "c", moneda: "USD", total: 1000, tipo_cambio: 17.5, total_mxn: 0 }, null),
    { moneda: "USD", total: 1000, tipo_cambio: 17.5, total_mxn: 17500 },
  );
  assert.deepEqual(
    totalesDelDisco({ id: "c", moneda: "USD", total: 1000, tipo_cambio: null, total_mxn: 0 }, null),
    { moneda: "USD", total: 1000, tipo_cambio: null, total_mxn: null },
  );
});

test("sin temas no hay contratos que crear", () => {
  assert.deepEqual(contratosDeRolas({ proyecto, contacto, cotizacion, venta: null, temas: [] }), []);
});

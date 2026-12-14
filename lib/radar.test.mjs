// Pruebas del radar de la pantalla Hoy. Lo que NO debe pasar:
//  · avisar de algo viejo que ya se perdió (fuera de la ventana de 30 días);
//  · avisar de pagar a un músico que todavía no graba;
//  · repetir una cotización que ya tiene seguimiento agendado;
//  · contar un proyecto pausado como atrasado o quieto;
//  · que lo pospuesto regrese antes de tiempo (o nunca).
// Correr con: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  diasEntre, sumarDias, fechaMexico, cuantoTiempo, esTablaFaltante,
  senalesCobrar, senalesMusicos, senalesCotizaciones, senalesSeguimientos, senalesLeads,
  senalesQuietos, senalesAtrasados, sinPospuestos, armarRadar, claveValida, posponerValido,
  VENTANA_DIAS, QUIETO_DESDE,
} from "./radar.ts";
import { estaAtrasado } from "./vencimientos.ts";

const HOY = "2026-12-13";

test("fechas: días entre, sumar y el día en México de un timestamp", () => {
  assert.equal(diasEntre("2026-12-10", HOY), 3);
  assert.equal(sumarDias(HOY, 1), "2026-12-14");
  assert.equal(sumarDias("2026-12-31", 1), "2027-01-01");
  // 11:30 pm en CDMX ya es el día siguiente en UTC: debe contar como el 13.
  assert.equal(fechaMexico("2026-12-14T05:30:00Z"), "2026-12-13");
  assert.equal(cuantoTiempo(0), "hoy");
  assert.equal(cuantoTiempo(1), "1 día");
  assert.equal(cuantoTiempo(22), "22 días");
});

test("cobrar: sólo saldos a los que ya les toca toque, el de más dinero primero", () => {
  const base = { concepto: "Beat personalizado", nombre: "Ana", siguiente: 1, bloqueo: null };
  const ss = senalesCobrar([
    { ...base, ventaId: "a", folio: "I0139", saldo: 3250, diasSinContacto: 22, listo: true },
    { ...base, ventaId: "b", folio: "I0150", saldo: 4400, diasSinContacto: 2, listo: false },
    { ...base, ventaId: "c", folio: "I0100", saldo: 900, diasSinContacto: 30, listo: true, bloqueo: "Sin correo" },
    { ...base, ventaId: "d", folio: "I0101", saldo: 5000, diasSinContacto: 40, listo: true, siguiente: null },
    { ...base, ventaId: "e", folio: "I0102", saldo: 8000, diasSinContacto: 8, listo: true },
  ]);
  assert.deepEqual(ss.map((s) => s.clave), ["cobrar:e", "cobrar:a"]);
  assert.equal(ss[1].ambar, true);   // 22 días sin escribirle
  assert.equal(ss[0].ambar, false);  // 8 días
  assert.equal(ss[0].monto, 8000);
});

test("músicos: sólo quien ya grabó y se le debe algo, agrupado por persona", () => {
  const ss = senalesMusicos([
    { id: "1", musico: "Martín Montijo", porPagar: 1000, grabado: true, grabadoEl: "2026-12-12", proyecto: "Sigo aquí" },
    { id: "2", musico: "martín montijo ", porPagar: 1000, grabado: true, grabadoEl: "2026-12-12", proyecto: "GLOSS DIOR" },
    { id: "3", musico: "Charly", porPagar: 3500, grabado: false, grabadoEl: null, proyecto: "Otro" },
    { id: "4", musico: "Adal", porPagar: 0, grabado: true, grabadoEl: "2026-11-01", proyecto: "Pagado con abonos" },
  ], HOY);
  assert.equal(ss.length, 1);
  assert.equal(ss[0].clave, "musicos:martin-montijo");
  assert.equal(ss[0].monto, 2000);
  assert.equal(ss[0].detalle, "en Sigo aquí y GLOSS DIOR");
  assert.equal(ss[0].diasTexto, "grabó ayer");
  assert.equal(ss[0].ambar, false);
});

test("músicos: a los 7 días de grabado se pinta en ámbar", () => {
  const [s] = senalesMusicos([{ id: "1", musico: "Jorge", porPagar: 1200, grabado: true, grabadoEl: "2026-12-05", proyecto: null }], HOY);
  assert.equal(s.dias, 8);
  assert.equal(s.ambar, true);
});

test("cotizaciones: ventana de 3 a 30 días y sin las que ya tienen seguimiento", () => {
  const c = (id, actualizada, conSeguimiento = false) => ({ id, folio: id, cliente: null, monto: 5000, actualizada, conSeguimiento });
  const ss = senalesCotizaciones([
    c("muy-nueva", "2026-12-12"),          // 1 día: todavía es pronto
    c("justa", "2026-12-10"),              // 3 días: entra
    c("vieja", "2026-11-13"),              // 30 días: entra (borde)
    c("perdida", "2026-11-12"),            // 31 días: ya es limpieza
    c("atendida", "2026-12-01", true),     // alguien ya la trae agendada
  ], HOY);
  assert.deepEqual(ss.map((s) => s.titulo), ["vieja", "justa"]);
});

test("seguimientos: vencidos de 30 días o menos y los de hoy; nunca a quien pidió no contacto", () => {
  const c = (id, proximaFecha, extra = {}) => ({ id, nombre: id, etapa: "cliente", origen: null, creado: "2026-01-01", proximaFecha, proximaAccion: "Llamar", noContactar: false, ...extra });
  const ss = senalesSeguimientos([
    c("hoy", HOY), c("ayer", "2026-12-12"), c("viejo", "2026-10-01"), c("futuro", "2026-12-20"),
    c("bloqueado", "2026-12-12", { noContactar: true }),
  ], HOY);
  assert.deepEqual(ss.map((s) => s.titulo).sort(), ["ayer", "hoy"]);
  assert.equal(ss.find((s) => s.titulo === "hoy").diasTexto, "toca hoy");
  assert.equal(ss[0].contactoId, ss[0].titulo);
});

test("leads: del último mes, sin nada agendado", () => {
  const c = (id, etapa, creado, proximaFecha = null) => ({ id, nombre: id, etapa, origen: "instagram", creado, proximaFecha, proximaAccion: null, noContactar: false });
  const ss = senalesLeads([
    c("nuevo", "lead", "2026-12-10"),
    c("negociando", "negociacion", "2026-11-20"),
    c("agendado", "lead", "2026-12-10", "2026-12-15"),
    c("viejo", "lead", "2026-10-01"),
    c("cliente", "cliente", "2026-12-10"),
  ], HOY);
  assert.deepEqual(ss.map((s) => s.titulo), ["negociando", "nuevo"]);
  assert.equal(ss[1].detalle, "llegó por instagram");
});

test("quietos: activos sin avance en 10 días; ni pausados ni recién creados", () => {
  const p = (id, estado, creado, ultimoAvance) => ({ id, folio: id, titulo: id, estado, fechaEntrega: null, creado, ultimoAvance });
  const ss = senalesQuietos([
    p("P1", "produccion", "2026-10-01", "2026-11-27"),   // 16 días: quieto
    p("P2", "produccion", "2026-10-01", "2026-12-10"),   // 3 días: se mueve
    p("P3", "pausado", "2026-08-01", null),              // pausa a propósito
    p("P4", "cola", "2026-12-08", null),                 // nuevo
    p("P5", "revision", "2026-11-01", "2026-12-01"),     // 12 días esperando al cliente
  ], HOY);
  assert.deepEqual(ss.map((s) => s.titulo), ["P1 · P1", "P5 · P5"]);
  assert.equal(ss[0].dias, 16);
  assert.ok(ss[0].dias >= QUIETO_DESDE);
  assert.equal(ss[1].detalle, "en revisión con el cliente");
});

test("quietos: un EP no se mide (avanza por subtareas sin fecha) y lo viejo sin avances dice 'más de 60 días'", () => {
  const p = (id, creado, ultimoAvance, extra = {}) => ({ id, folio: id, titulo: id, estado: "produccion", fechaEntrega: null, creado, ultimoAvance, ...extra });
  const ss = senalesQuietos([
    p("EP", "2026-09-01", null, { esAlbum: true }),
    p("VIEJO", "2026-08-01", null),        // nada en la ventana de 60 días
    p("NUEVO", "2026-11-20", null),        // 23 días desde su alta, sin palomear nada
  ], HOY);
  assert.deepEqual(ss.map((s) => [s.titulo, s.diasTexto]), [
    ["VIEJO · VIEJO", "más de 60 días sin avance"],
    ["NUEVO · NUEVO", "23 días sin avance"],
  ]);
});

test("atrasados: usa la regla de vencimientos (los pausados no cuentan)", () => {
  const p = (id, estado, fechaEntrega) => ({ id, folio: null, titulo: id, estado, fechaEntrega, creado: "2026-01-01", ultimoAvance: null });
  const ss = senalesAtrasados([
    p("tarde", "produccion", "2026-12-10"), p("pausado", "pausado", "2026-08-01"), p("a-tiempo", "produccion", "2026-12-20"),
  ], HOY, estaAtrasado);
  assert.deepEqual(ss.map((s) => s.titulo), ["tarde"]);
  assert.equal(ss[0].diasTexto, "3 días tarde");
  assert.equal(ss[0].detalle, "la entrega era el 10 dic");
});

test("posponer: lo pospuesto se esconde hasta el día en que vuelve", () => {
  const ss = senalesLeads([{ id: "x", nombre: "x", etapa: "lead", origen: null, creado: "2026-12-10", proximaFecha: null, proximaAccion: null, noContactar: false }], HOY);
  assert.equal(sinPospuestos(ss, new Map([["leads:x", "2026-12-16"]]), HOY).length, 0);
  assert.equal(sinPospuestos(ss, new Map([["leads:x", HOY]]), HOY).length, 1);
  assert.equal(sinPospuestos(ss, new Map(), HOY).length, 1);
});

test("armarRadar: sólo tarjetas con algo, en orden fijo y con resumen", () => {
  const cobrar = senalesCobrar([{ ventaId: "a", folio: "I0139", concepto: "Beat", saldo: 3250, nombre: "Ana", diasSinContacto: 22, listo: true, siguiente: 1, bloqueo: null }]);
  const leads = senalesLeads([{ id: "x", nombre: "x", etapa: "lead", origen: null, creado: "2026-12-10", proximaFecha: null, proximaAccion: null, noContactar: false }], HOY);
  const t = armarRadar({ leads, cobrar, musicos: [] }, new Map(), HOY);
  assert.deepEqual(t.map((x) => x.tipo), ["cobrar", "leads"]);
  assert.match(t[0].resumen, /^1 saldo · \$3,250/);
  assert.equal(t[1].resumen, "1 del último mes");
  assert.equal(t[0].accion.href, "/admin/clientes#cobranza");
});

test("validación de lo que llega al posponer", () => {
  assert.equal(claveValida("cobrar:9f1c2d4e-1111-2222-3333-444455556666"), true);
  assert.equal(claveValida("musicos:martin-montijo"), true);
  assert.equal(claveValida("musicos:martín montijo"), false);
  assert.equal(claveValida("otro:x"), false);
  assert.equal(claveValida("cobrar:"), false);
  assert.equal(claveValida("cobrar:<script>"), false);
  assert.equal(posponerValido(3), true);
  assert.equal(posponerValido(30), false);
  assert.ok(VENTANA_DIAS === 30);
});

test("falta la tabla sólo si el error lo dice; otro error no se disfraza de 'falta el SQL'", () => {
  assert.equal(esTablaFaltante({ code: "42P01", message: 'relation "radar_pospuestos" does not exist' }), true);
  assert.equal(esTablaFaltante({ code: "PGRST205", message: "Could not find the table 'public.radar_pospuestos' in the schema cache" }), true);
  assert.equal(esTablaFaltante({ code: "42703", message: 'column "hasta" does not exist' }), false);
  assert.equal(esTablaFaltante({ message: "fetch failed" }), false);
  assert.equal(esTablaFaltante(null), false);
});

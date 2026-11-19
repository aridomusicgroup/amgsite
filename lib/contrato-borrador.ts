/**
 * Los contratos en borrador que nacen junto con un EP o álbum: UNO POR ROLA.
 *
 * Hasta ahora el contrato automático sólo se generaba al CONCLUIR un beat
 * personalizado (`autogenerarContrato`, lib/proyecto-estado.ts). Un EP/álbum
 * dura meses y concluye hasta que sale el último tema, así que se entregaban
 * canciones sin un solo papel firmado (caso TRiP MX). El estudio trabaja con un
 * paso "Mandar contrato" por rola, así que cada tema nace con su propio
 * contrato en borrador, listo para revisarse y enviarse cuando toque.
 *
 * Aquí se decide qué proyectos nacen con contrato y con qué datos; el guardado
 * vive en `contrato-borrador-server.ts`. Módulo PURO (sin base de datos ni alias
 * `@/`) para poder probarlo solo.
 */

/** El tipo de contrato (`ContractTipo`) de cada rola: producción a la medida, un trabajo. */
export const TIPO_CONTRATO_ROLA = "produccion" as const;

/** Tipos de proyecto que nacen con contratos. */
const NACEN_CON_CONTRATO = new Set(["ep", "album"]);

export const contratoAlNacer = (tipoProyecto: string | null | undefined): typeof TIPO_CONTRATO_ROLA | null =>
  NACEN_CON_CONTRATO.has(String(tipoProyecto ?? "").trim().toLowerCase()) ? TIPO_CONTRATO_ROLA : null;

const DISCO_POR_DEFECTO = "EP / Álbum";
/** Los PDF sólo llevan caracteres latinos: la bandera/emoji del título se quita. */
const sinEmoji = (s: string) => s.replace(/[^ -ÿ]/g, "").trim();

/**
 * Cómo se nombra la rola en el contrato (`{{obra}}`): "LA KHABALAH (tema de TRiP MX)".
 * Es también la llave de idempotencia (un contrato por rola por proyecto), y es
 * el mismo texto que arma `supabase-contratos-trip-mx.sql`.
 */
export function conceptoDeRola(tituloDisco: string | null | undefined, nombreTema: string | null | undefined, indice: number): string {
  const disco = sinEmoji(String(tituloDisco ?? "")) || DISCO_POR_DEFECTO;
  const nombre = String(nombreTema ?? "").trim() || `Canción ${indice + 1}`;
  return `${nombre} (tema de ${disco})`;
}

const SUFIJO_DE_ROLA = /\s*\(tema de .*\)\s*$/;

/** El nombre de la rola dentro de un concepto, sin importar cómo se llame el disco. */
export const nombreDeRola = (concepto: string | null | undefined): string =>
  String(concepto ?? "").replace(SUFIJO_DE_ROLA, "").trim();

/** ¿Es un concepto "rola (tema de disco)"? Lo demás (un contrato a mano) no se toca. */
export const esConceptoDeRola = (concepto: string | null | undefined): boolean =>
  /\S\s+\(tema de .+\)\s*$/.test(String(concepto ?? ""));

/**
 * El concepto de una rola tras renombrar el disco: cambia el disco y se conserva
 * la rola. null si el concepto no es de rola (renombrar el proyecto antes pisaba
 * el concepto de todos los borradores con el mismo texto).
 */
export const reetiquetarRola = (concepto: string | null | undefined, nuevoDisco: string): string | null =>
  esConceptoDeRola(concepto) ? conceptoDeRola(nuevoDisco, nombreDeRola(concepto), 0) : null;

// ── Cuánto vale cada rola ──

export interface ItemPrecio { label?: string | null; qty?: number | null; unitPrice?: number | null }
export interface TemaCotizado { nombre: string; conceptos: string[] }

const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);
const limpio = (v: string | null | undefined): string | null => String(v ?? "").trim() || null;

/**
 * Lo cotizado para lo que lleva un tema: precio UNITARIO de cada concepto suyo.
 * (La cantidad de un concepto es en cuántos temas va, así que el precio unitario
 * cuenta una vez por tema.)
 */
export function pesoDeTema(items: ItemPrecio[], conceptos: string[]): number {
  const suyos = new Set(conceptos.map((c) => String(c ?? "").trim()));
  return items
    .filter((it) => suyos.has(String(it.label ?? "").trim()))
    .reduce((a, it) => a + Math.max(0, num(it.unitPrice)), 0);
}

/**
 * Reparte `total` en proporción a `pesos` (centavos exactos; el ÚLTIMO absorbe el
 * redondeo, igual que los tramos de pago). Sin pesos, parejo.
 */
export function repartirProporcional(total: number, pesos: number[]): number[] {
  if (!pesos.length) return [];
  const centavos = Math.round(Math.max(0, num(total)) * 100);
  const base = pesos.map((p) => Math.max(0, num(p)));
  const suma = base.reduce((a, p) => a + p, 0);
  const w = suma > 0 ? base : base.map(() => 1);
  const wSuma = suma > 0 ? suma : w.length;
  const partes: number[] = [];
  let acum = 0;
  for (let i = 0; i < w.length - 1; i++) {
    const c = Math.round((centavos * w[i]) / wSuma);
    partes.push(c);
    acum += c;
  }
  partes.push(Math.max(0, centavos - acum));
  return partes.map((c) => c / 100);
}

// ── De dónde sale el total del disco ──

export interface CotizacionParaContrato {
  id: string;
  moneda?: string | null;
  total?: number | null;
  tipo_cambio?: number | null;
  total_mxn?: number | null;
  items?: ItemPrecio[] | null;
  cliente_nombre?: string | null;
  cliente_email?: string | null;
  cliente_telefono?: string | null;
}

export interface VentaParaContrato {
  moneda?: string | null;
  monto_cobrado?: number | null;
  total_mxn?: number | null;
}

export interface Totales { moneda: string; total: number; tipo_cambio: number | null; total_mxn: number | null }

/** Lo pactado en la cotización (moneda y tipo de cambio incluidos); sin ella, lo de la venta. */
export function totalesDelDisco(cot: CotizacionParaContrato | null, venta: VentaParaContrato | null): Totales {
  if (cot) {
    const moneda = String(cot.moneda || "MXN").toUpperCase();
    const total = num(cot.total);
    const tc = num(cot.tipo_cambio);
    const mxn = num(cot.total_mxn);
    const espejo = mxn > 0 ? mxn : moneda === "MXN" ? total : tc > 0 ? Math.round(total * tc * 100) / 100 : null;
    return { moneda, total, tipo_cambio: tc > 0 ? tc : null, total_mxn: espejo };
  }
  if (venta) {
    const mxn = num(venta.total_mxn);
    const cobrado = num(venta.monto_cobrado);
    const enDolares = String(venta.moneda || "MXN").toUpperCase() !== "MXN" && cobrado > 0;
    // Sin lo cobrado en la moneda original sólo se conoce el total en pesos: el
    // contrato queda en pesos antes que decir "USD 31,500" de una venta de 1,800.
    return {
      moneda: enDolares ? String(venta.moneda).toUpperCase() : "MXN",
      total: enDolares ? cobrado : mxn,
      tipo_cambio: null,
      total_mxn: mxn > 0 ? mxn : null,
    };
  }
  return { moneda: "MXN", total: 0, tipo_cambio: null, total_mxn: null };
}

// ── Los contratos de las rolas ──

export interface ProyectoParaContrato {
  id: string;
  titulo?: string | null;
  contacto_id?: string | null;
  venta_id?: string | null;
  cotizacion_id?: string | null;
}

export interface ContactoParaContrato {
  nombre?: string | null;
  email?: string | null;
  telefono?: string | null;
  direccion?: string | null;
}

export interface EntradaContratos {
  proyecto: ProyectoParaContrato;
  contacto: ContactoParaContrato | null;
  cotizacion: CotizacionParaContrato | null;
  venta: VentaParaContrato | null;
  /** Los temas del proyecto, en orden. */
  temas: TemaCotizado[];
}

// Lo que dice la nota de cada borrador: de dónde salió el monto, para que nadie
// mande un contrato legal con una cifra que nadie revisó.
export const NOTA_PROPORCIONAL = "Monto = parte proporcional del total de la cotización según lo cotizado para esta rola. Revísalo antes de enviar.";
export const NOTA_ESTIMADO = "Monto estimado: esta rola no traía conceptos cotizados y se le asignó el promedio de las demás. Revísalo antes de enviar.";
export const NOTA_PAREJO = "Monto repartido parejo entre las rolas (la cotización no detalla conceptos por tema). Revísalo antes de enviar.";
export const NOTA_SIN_MONTO = "Sin monto: captúralo antes de enviar.";

/**
 * Pesos para repartir el total. Una rola sin conceptos cotizados, cuando las
 * demás sí los tienen, lleva el promedio de las demás (antes nacía en $0). Si
 * ninguna tiene, todas pesan 0 y el reparto sale parejo.
 */
function pesosDeRolas(items: ItemPrecio[], temas: TemaCotizado[]) {
  const base = temas.map((t) => pesoDeTema(items, t.conceptos));
  const positivos = base.filter((p) => p > 0);
  const promedio = positivos.length ? positivos.reduce((a, p) => a + p, 0) / positivos.length : 0;
  return {
    pesos: base.map((p) => (p > 0 ? p : promedio)),
    estimada: base.map((p) => p === 0 && positivos.length > 0),
    parejo: positivos.length === 0,
  };
}

/** La fila de `contratos` (sin folio: lo asigna quien la guarda). Siempre en borrador. */
export function contratosDeRolas(e: EntradaContratos) {
  const { proyecto, contacto, cotizacion, venta, temas } = e;
  if (!temas.length) return [];

  const tot = totalesDelDisco(cotizacion, venta);
  const { pesos, estimada, parejo } = pesosDeRolas(cotizacion?.items ?? [], temas);
  const montos = repartirProporcional(tot.total, pesos);
  const montosMxn = tot.total_mxn != null ? repartirProporcional(tot.total_mxn, pesos) : null;
  const nota = (i: number) =>
    tot.total <= 0 ? NOTA_SIN_MONTO : parejo ? NOTA_PAREJO : estimada[i] ? NOTA_ESTIMADO : NOTA_PROPORCIONAL;

  return temas.map((t, i) => ({
    tipo: TIPO_CONTRATO_ROLA,
    cotizacion_id: proyecto.cotizacion_id || cotizacion?.id || null,
    venta_id: proyecto.venta_id || null,
    proyecto_id: proyecto.id,
    contacto_id: proyecto.contacto_id || null,
    cliente_nombre: limpio(contacto?.nombre) ?? limpio(cotizacion?.cliente_nombre),
    cliente_email: (limpio(contacto?.email) ?? limpio(cotizacion?.cliente_email))?.toLowerCase() ?? null,
    cliente_telefono: limpio(contacto?.telefono) ?? limpio(cotizacion?.cliente_telefono),
    cliente_direccion: limpio(contacto?.direccion),
    moneda: tot.moneda,
    monto: montos[i],
    tipo_cambio: tot.tipo_cambio,
    monto_mxn: montosMxn ? montosMxn[i] : null,
    concepto: conceptoDeRola(proyecto.titulo, t.nombre, i),
    notas: nota(i),
    estado: "borrador" as const,
    creado_por: "auto",
  }));
}

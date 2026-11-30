/**
 * Fidelidad por pago completo.
 *
 * Cualquier compra pagada de una sola vez —licencia de BeatStars, tienda,
 * WhatsApp/Instagram sin anticipo, o una cotización "de contado"— suma un
 * escalón permanente. El escalón decide el % de descuento en la SIGUIENTE
 * cotización de contado; nunca baja, ni aunque un crédito individual caduque.
 *
 * Arrancó en cero para todos el 2026-08-07 — sin retroactivo, solo lo que pase
 * de ahí en adelante.
 *
 * Módulo PURO: sin base de datos, para poder probarlo solo.
 */

export interface Nivel {
  nivel: number;
  descuentoPct: number;
  /** Compras que le faltan para el siguiente escalón. null = ya está en el tope. */
  faltanParaSubir: number | null;
}

/** [mínimo de compras pagadas de contado, % de descuento], de menor a mayor. */
const ESCALONES: Array<[minimo: number, pct: number]> = [
  [0, 8],
  [1, 10],
  [3, 12],
  [6, 15], // tope — protege el margen en proyectos grandes
];

export function nivelDe(pagosContadoTotal: number): Nivel {
  const n = Math.max(0, Math.floor(Number(pagosContadoTotal) || 0));
  let actual = ESCALONES[0];
  let idx = 0;
  for (let i = 0; i < ESCALONES.length; i++) {
    if (n >= ESCALONES[i][0]) {
      actual = ESCALONES[i];
      idx = i;
    }
  }
  const siguiente = ESCALONES[idx + 1] ?? null;
  return {
    nivel: idx,
    descuentoPct: actual[1],
    faltanParaSubir: siguiente ? siguiente[0] - n : null,
  };
}

/** Del ahorro que tuvo por el descuento, cuánto se convierte en crédito gastable a futuro. */
export const PCT_CREDITO_DE_AHORRO = 50;

/** Cuántos días dura vivo un crédito antes de caducar. */
export const DIAS_VIGENCIA_CREDITO = 180;

export function creditoDeAhorro(ahorro: number): number {
  return Math.round(Math.max(0, ahorro) * (PCT_CREDITO_DE_AHORRO / 100) * 100) / 100;
}

/**
 * ¿Este tipo de servicio puede llevar descuento por fidelidad?
 *
 * Las licencias de catálogo ya son baratas e instantáneas — SUMAN nivel, pero
 * no llevan descuento aparte. El descuento es el premio para cuando pidan algo
 * grande, no un 8% extra sobre un beat de $834.
 */
export function aplicaDescuentoFidelidad(tipo: string | null | undefined): boolean {
  // `diseno` también (decisión 18-sep): el descuento sale de la parte de ARIDO,
  // al diseñador se le paga completo, y aun con el 15% el margen es positivo.
  return tipo === "beat_personalizado" || tipo === "servicio" || tipo === "produccion" || tipo === "ep_album" || tipo === "diseno";
}

/** ¿Esta venta cuenta como "pagada de una sola vez"? Mismo criterio que erp-data.ts. */
export function esPagoDeContado(anticipo: number, total: number): boolean {
  const a = Number(anticipo) || 0;
  const t = Number(total) || 0;
  return a === 0 || a >= t;
}

/** El renglón de `pagos` que nace al registrar una venta. */
export interface PagoAlRegistrar {
  monto_mxn: number;
  tipo: "anticipo" | "completo";
  fecha: string;
  medio_pago: string | null;
  notas: string | null;
}

/**
 * Qué pago hay que ESCRIBIR al registrar una venta (null = ninguno).
 *
 * "Sin anticipo" quiere decir que el cliente pagó todo en ese momento — es la
 * misma regla de `esPagoDeContado`, con la que ya se le suma su nivel de
 * fidelidad. Pero antes sólo se escribía el anticipo parcial: una venta pagada
 * completa quedaba SIN ningún renglón en `pagos`, y como el resto del panel da
 * por cobrada una venta sin pagos, nadie lo notaba… hasta que la entrega, que
 * pide un pago real, le dijo a Gabriel (mezcla de voces, I0138, $1,500 por
 * Zelle) que debía los $1,500 completos.
 *
 * Por eso lo que se da por pagado queda ESCRITO: el saldo, la entrega y la
 * cobranza leen lo mismo. El monto de un pago completo es el TOTAL, no el
 * anticipo que se haya tecleado de más.
 */
export function pagoAlRegistrar(
  d: { anticipo: number; total: number; fecha: string; medio: string | null },
): PagoAlRegistrar | null {
  const total = Number(d.total) || 0;
  if (!(total > 0)) return null;
  // Un anticipo negativo es un dato roto: ni un pago de −$100 ni "pagó todo".
  if ((Number(d.anticipo) || 0) < 0) return null;
  const medio_pago = d.medio || null;
  if (esPagoDeContado(d.anticipo, total)) {
    return { monto_mxn: total, tipo: "completo", fecha: d.fecha, medio_pago, notas: NOTA_PAGO_AL_REGISTRAR };
  }
  return { monto_mxn: Number(d.anticipo), tipo: "anticipo", fecha: d.fecha, medio_pago, notas: null };
}

/**
 * La nota con la que nace el pago "completo" del alta. Es también cómo el PATCH
 * de ventas distingue ESE pago —el que sólo dice "pagó todo"— de uno que alguien
 * capturó a mano: si se corrige el precio, el automático se ajusta al total nuevo
 * y no deja un saldo fantasma; el capturado a mano no se toca.
 */
export const NOTA_PAGO_AL_REGISTRAR = "Pagada completa al registrar la venta";

/**
 * ¿La venta nació de un Checkout de Stripe? El webhook la crea con el folio
 * `WEB-<id de la sesión>` (`WEB-cs_live_…`), y un Checkout cobra el 100% en el
 * momento: no hay anticipo en ese flujo. Esa venta no lleva renglón en `pagos`
 * (su comisión vive en la venta), así que la entrega la tomaba por impaga.
 */
export const esVentaDeCheckout = (folio: string | null | undefined): boolean => /^WEB-cs_/.test(String(folio ?? ""));

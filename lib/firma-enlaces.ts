import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Firma de los enlaces que mandamos por correo y no caducan: pago de saldo
 * (`pago-token.ts`) y descarga de beats (`beat-descarga.ts`).
 *
 * Antes cada enlace se firmaba con una llave PRESTADA: el de pago con
 * `STRIPE_SECRET_KEY` y el de descarga con `SUPABASE_SERVICE_ROLE_KEY`. Rotar
 * cualquiera de las dos (que es justo lo recomendable) dejaba muertos todos los
 * enlaces ya enviados. Ahora hay un secreto propio, `LINK_SIGNING_SECRET`, y las
 * llaves de antes quedan sólo para VERIFICAR.
 *
 * Quién firma y quién verifica:
 *  - Firma:      `LINK_SIGNING_SECRET`; si aún no existe, la llave de antes (así
 *                nada cambia hasta que se configure el secreto propio).
 *  - Verifica:   el secreto propio, los `LINK_SIGNING_SECRET_PREVIOUS` (separados
 *                por comas) y la llave de antes.
 *
 * Para rotar sin romper enlaces: pasa el valor viejo a `..._PREVIOUS` y pon el
 * nuevo en `LINK_SIGNING_SECRET`. Antes de rotar Stripe o Supabase, copia su
 * valor actual a `..._PREVIOUS`.
 *
 * Es un módulo PURO (recibe el entorno por parámetro) para poder probarlo con
 * `npm test`. La lectura de `process.env` vive en los módulos que lo usan.
 */

/** Un secreto propio más corto que esto se ignora: no vale una llave débil. */
export const MIN_LARGO_SECRETO = 32;

/** Largo de un HMAC-SHA256 en base64url: no se puede pedir una firma más larga. */
const LARGO_MAX_FIRMA = 43;
const LARGO_MIN_FIRMA = 16;

export interface LlavesEnlace {
  /** Secreto propio vigente: firma y verifica. `null` si no está configurado. */
  readonly actual: string | null;
  /** Secretos viejos: sólo verifican (rotación). */
  readonly anteriores: readonly string[];
  /** Llaves prestadas de antes (Stripe / Supabase): verifican; firman si no hay `actual`. */
  readonly heredadas: readonly string[];
}

type EntornoLeible = Readonly<Record<string, string | undefined>>;

const hayTexto = (s: string | null | undefined): s is string => typeof s === "string" && s.trim() !== "";

/**
 * Arma las llaves a partir del entorno. `heredadas` son las llaves con que se
 * firmaba antes ese tipo de enlace; las que vengan vacías se descartan.
 */
export function llavesDeEntorno(
  env: EntornoLeible,
  heredadas: ReadonlyArray<string | null | undefined>,
): LlavesEnlace {
  const propio = env.LINK_SIGNING_SECRET?.trim();
  const anteriores = (env.LINK_SIGNING_SECRET_PREVIOUS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(hayTexto);
  return Object.freeze({
    actual: propio && propio.length >= MIN_LARGO_SECRETO ? propio : null,
    anteriores: Object.freeze(anteriores),
    heredadas: Object.freeze(heredadas.filter(hayTexto)),
  });
}

const calcular = (proposito: string, llave: string, datos: string, largo: number): string =>
  createHmac("sha256", `${proposito}:${llave}`).update(datos).digest("base64url").slice(0, largo);

const largoValido = (largo: number): boolean =>
  Number.isInteger(largo) && largo >= LARGO_MIN_FIRMA && largo <= LARGO_MAX_FIRMA;

/** Firma `datos` para un uso concreto (`proposito`). `null` si no hay ninguna llave. */
export function firmarEnlace(proposito: string, datos: string, llaves: LlavesEnlace, largo: number): string | null {
  if (!largoValido(largo)) return null;
  const llave = llaves.actual ?? llaves.heredadas[0] ?? null;
  return llave ? calcular(proposito, llave, datos, largo) : null;
}

/** ¿La firma corresponde a `datos` con alguna de las llaves vigentes, viejas o heredadas? */
export function verificarEnlace(
  proposito: string,
  datos: string,
  firma: string,
  llaves: LlavesEnlace,
  largo: number,
): boolean {
  if (!largoValido(largo) || typeof firma !== "string" || firma.length !== largo) return false;
  const recibida = Buffer.from(firma);
  const candidatas = [llaves.actual, ...llaves.anteriores, ...llaves.heredadas].filter(hayTexto);
  // Se prueban todas (sin cortar al primer acierto) para no filtrar cuál sirvió.
  let valida = false;
  for (const llave of candidatas) {
    const esperada = Buffer.from(calcular(proposito, llave, datos, largo));
    if (esperada.length === recibida.length && timingSafeEqual(esperada, recibida)) valida = true;
  }
  return valida;
}

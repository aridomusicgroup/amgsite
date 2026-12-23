import "server-only";
import { firmarEnlace, llavesDeEntorno, verificarEnlace } from "@/lib/firma-enlaces";

/**
 * Enlace de pago del saldo que NO caduca.
 *
 * Un link de Stripe Checkout vive 24 horas. Si el correo de "tu producción ya
 * está lista" trajera el link directo, el cliente que lo abre al segundo día se
 * encontraría una página muerta — justo el cliente que ya decidió pagar.
 *
 * Así que el correo lleva un enlace del sitio, firmado, y el cobro se arma en el
 * momento del clic (`/api/pagar-saldo/[token]`), siempre por el saldo de ese
 * instante. Tampoco pide iniciar sesión: quien tiene el correo puede pagar.
 *
 * La firma es un HMAC del id de la venta. Sólo sirve para PAGAR el saldo de esa
 * venta, que es inofensivo; no abre nada más.
 *
 * Se firma con `LINK_SIGNING_SECRET` (ver `firma-enlaces.ts`). La llave de Stripe
 * ya sólo se usa para reconocer los enlaces enviados antes de que existiera.
 */
const PROPOSITO = "arido-pago-saldo";
const LARGO_FIRMA = 32;

const llaves = () => llavesDeEntorno(process.env, [process.env.STRIPE_SECRET_KEY]);

export function tokenDePago(ventaId: string): string | null {
  const firma = firmarEnlace(PROPOSITO, ventaId, llaves(), LARGO_FIRMA);
  return firma ? `${ventaId}.${firma}` : null;
}

export function ventaDeToken(token: string): string | null {
  const [ventaId, firma] = String(token || "").split(".");
  if (!ventaId || !firma || !/^[0-9a-f-]{36}$/i.test(ventaId)) return null;
  return verificarEnlace(PROPOSITO, ventaId, firma, llaves(), LARGO_FIRMA) ? ventaId : null;
}

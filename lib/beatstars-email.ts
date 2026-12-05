// Lectura del correo de BeatStars que reenvía el Apps Script a
// /api/admin/beatstars-email.
//
// Aquí vive SOLO el análisis del texto y la decisión de "¿esto es una venta?".
// Módulo PURO (sin red ni base de datos) para poder probarlo con `npm test`.
//
// Por qué existe `esVentaReal`: el Apps Script reenvía TODO lo que llega de
// BeatStars, no solo los avisos de venta. Los correos de marketing (planes con
// descuento, "Projects (Beta)", Black Friday) traen precios en dólares, y con
// solo pedir `total > 0` se registraban como ventas "Licencia (BeatStars)" de
// $179.88 USD sin comprador. Un aviso de venta de verdad SIEMPRE trae el correo
// del comprador, así que ese es el candado.

export interface CorreoBeatStars {
  email: string | null;
  total: number;
  /** El total vino con su etiqueta ("Total $ 25.00"), no es el primer precio suelto. */
  totalEtiquetado: boolean;
  beat: string | null;
  licencia: string | null;
  nombre: string | null;
  tipo: string;
  direccion: string | null;
  telefono: string | null;
}

export const TIPO_GENERICO = "Licencia (BeatStars)";

export function parseEmail(body: string): CorreoBeatStars {
  const text = (body || "").replace(/\r/g, "");

  // Email del comprador: el primero que NO sea de beatstars
  const emails = (text.match(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g) || []).filter((e) => !/beatstars/i.test(e));
  const email = emails[0] ? emails[0].toLowerCase() : null;

  // Total: "Total $ 50.00" o, si no hay etiqueta, el primer monto con centavos
  const tEtiquetado = text.match(/total[^\d$]*\$?\s*([\d,]+\.\d{2})/i);
  const tM = tEtiquetado || text.match(/\$\s*([\d,]+\.\d{2})/);
  const total = tM ? parseFloat(tM[1].replace(/,/g, "")) : 0;

  // Nombre del beat: lo que va entre comillas (ej. "CULPABLE$")
  const qM = text.match(/["“]([^"”]{2,})["”]/);
  const beat = qM ? qM[1].trim() : null;

  // Licencia: la línea que menciona "License/Licencia"
  const lM =
    text.match(/((?:basic|premium|unlimited|trackout|exclusive|pro)[^\n]*licen[^\n]*)/i) ||
    text.match(/(licen[^\n]*)/i);
  const licencia = lM ? lM[1].trim() : null;

  // Nombre del comprador: la línea no vacía justo antes del email
  let nombre: string | null = null;
  let direccion: string | null = null;
  if (email) {
    const idx = text.toLowerCase().indexOf(email);
    const prev = text.slice(0, idx).split("\n").map((s) => s.trim()).filter(Boolean);
    const cand = prev[prev.length - 1];
    if (cand && !/cliente|customer/i.test(cand) && cand.length < 60) nombre = cand;

    // Dirección: primera línea "de domicilio" justo DESPUÉS del email (bloque Cliente).
    const after = text.slice(idx + email.length).split("\n").map((s) => s.trim()).filter(Boolean);
    for (const line of after.slice(0, 3)) {
      if (/@/.test(line)) continue;                                  // otro correo
      if (/phone|tel[eé]?fono|celular|mobile|whats/i.test(line)) continue; // línea de teléfono
      if (/^\$|total|licen|order|receipt|beatstars|thank/i.test(line)) continue; // pie/venta
      if (/\d/.test(line) && /[a-záéíóúñ]/i.test(line) && line.length >= 8 && line.length <= 120) {
        direccion = line; break;
      }
    }
  }

  // Teléfono: solo si viene etiquetado o en formato internacional (+52…), para no
  // confundirlo con el CP ni con el número de la casa en la dirección.
  let telefono: string | null = null;
  const telM = text.match(/(?:phone|tel[eé]?fono|tel|celular|mobile|whats\w*)[^\d+]{0,12}([+]?\d[\d\s().-]{6,}\d)/i);
  if (telM) telefono = telM[1].replace(/[^\d+]/g, "");
  if (!telefono) {
    const intl = text.match(/\+\d[\d\s().-]{7,}\d/);
    if (intl) telefono = intl[0].replace(/[^\d+]/g, "");
  }

  // Tipo de venta (mapeado al estilo del sheet)
  let tipo = TIPO_GENERICO;
  if (licencia) {
    if (/exclusiv/i.test(licencia)) tipo = "Exclusividad";
    else if (/basic/i.test(licencia)) tipo = "Licencia básica";
    else if (/premium/i.test(licencia)) tipo = "Licencia premium";
    else tipo = licencia;
  }

  return { email, total, totalEtiquetado: !!tEtiquetado, beat, licencia, nombre, tipo, direccion, telefono };
}

/**
 * ¿El correo es el aviso de una venta real?
 *
 *  1. Tiene que haber un monto (total > 0).
 *  2. Tiene que traer el correo del comprador: el aviso de venta siempre lo trae
 *     (incluso en compras de invitado); un correo de marketing no.
 *  3. Y además una segunda señal de "esto es un recibo": el total con su
 *     etiqueta ("Total $ 25.00"), o bien beat + licencia juntos. Así un correo
 *     promocional que mencione algún contacto y un precio tampoco pasa.
 */
export function esVentaReal(p: Pick<CorreoBeatStars, "email" | "total" | "totalEtiquetado" | "beat" | "licencia">): boolean {
  if (!(p.total > 0)) return false;
  if (!p.email) return false;
  return p.totalEtiquetado || (!!p.beat && !!p.licencia);
}

/** Texto de por qué se descartó un correo (para la respuesta del endpoint). */
export function motivoDescarte(p: Pick<CorreoBeatStars, "email" | "total" | "totalEtiquetado" | "beat" | "licencia">): string {
  if (!(p.total > 0)) return "sin total (no es venta)";
  if (!p.email) return "sin correo del comprador (parece un correo de marketing, no una venta)";
  return "sin el recibo completo (total etiquetado o beat + licencia)";
}

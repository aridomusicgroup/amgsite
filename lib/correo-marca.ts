import { SOCIALS, DOMAINS } from "./site";

/**
 * Marca de los correos de Arido Studios: remitentes, logo y marco.
 * La compra de beats usa la suya (Latino Gang Beats), en `emails-beats.ts`.
 */

export const REMITENTE = {
  pedidos: "Arido Studios <pedidos@aridomusicgroup.com>",
  acceso: "Arido Studios <acceso@aridomusicgroup.com>",
  cursos: "Arido Studios <cursos@aridomusicgroup.com>",
} as const;

export const REMITENTE_BEATS = "Latino Gang Beats <pedidos@aridomusicgroup.com>";

/**
 * URL absoluta y pública: el cliente de correo la descarga desde fuera del sitio.
 * Es PNG porque Outlook no abre WebP, y las medidas van también como atributos
 * HTML porque Outlook ignora el CSS.
 * Va en carmesí: Gmail en modo oscuro aclara el fondo del correo pero no toca
 * las imágenes, y el logo blanco se perdía. Este se lee sobre negro y sobre blanco.
 */
const LOGO_URL = `${DOMAINS.main}/studios/logo-correo-rojo.png`;
const LOGO_ANCHO = 140;
const LOGO_ALTO = 63;

const logoHtml = `<a href="${DOMAINS.main}" style="text-decoration:none;">
    <img src="${LOGO_URL}" alt="Arido Studios" width="${LOGO_ANCHO}" height="${LOGO_ALTO}"
         style="display:block;border:0;outline:none;width:${LOGO_ANCHO}px;height:${LOGO_ALTO}px;max-width:100%;color:#fff6e7;font-size:22px;font-weight:bold;-ms-interpolation-mode:bicubic;" />
  </a>`;

/** Escapa texto libre (mensajes que escribe el equipo) antes de meterlo al HTML. */
export const escHtml = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Texto que Gmail/Apple Mail muestran en gris junto al asunto ANTES de abrir.
 * Si no se manda, el cliente de correo agarra lo primero que encuentre en el
 * HTML (normalmente el logo, inútil). Va oculto y con relleno para
 * que no se cuele el inicio del cuerpo.
 */
const preheaderHtml = (texto: string) => `
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;height:0;width:0;">
    ${escHtml(texto)}${"&#8199;&#65279;&#847; ".repeat(60)}
  </div>`;

/** Marco de marca (logo y pie) de TODA plantilla; lo reusan las de Cursos y la invitación. */
export const wrap = (content: string, preheader?: string): string => `
<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:0;background:#0f0e0e;font-family:Arial,Helvetica,sans-serif;">
  ${preheader ? preheaderHtml(preheader) : ""}
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0f0e0e;padding:40px 20px;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;">
        <tr><td align="left" style="padding-bottom:40px;">
          ${logoHtml}
        </td></tr>
        ${content}
        <tr><td style="padding-top:40px;">
          <p style="border-top:1px solid #38322d;color:#aba398;font-size:13px;line-height:1.6;margin:0;padding-top:20px;">
            Arido Studios by. Arido Music Group<br />
            <a href="${SOCIALS.whatsapp}" style="color:#fff6e7;">WhatsApp ${SOCIALS.whatsappDisplay}</a><br />
            <a href="mailto:${SOCIALS.email}" style="color:#fff6e7;">${SOCIALS.email}</a>
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

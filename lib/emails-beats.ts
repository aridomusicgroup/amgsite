import { SOCIALS, DOMAINS } from "./site";

/**
 * Correos de la TIENDA DE BEATS. Conservan la marca Latino Gang Beats: la tienda
 * no entró al cambio a Arido Studios. Todo lo demás vive en `emails.ts`.
 */

const LOGO_URL = `${DOMAINS.main}/logos/lgb-email.png`;
const LOGO_ANCHO = 170;
const LOGO_ALTO = 49;

function logoEmailHtml(ancho = LOGO_ANCHO): string {
  const alto = Math.round((ancho / LOGO_ANCHO) * LOGO_ALTO);
  return `<a href="${DOMAINS.main}" style="text-decoration:none;">
    <img src="${LOGO_URL}" alt="Latino Gang Beats" width="${ancho}" height="${alto}"
         style="display:block;border:0;outline:none;width:${ancho}px;height:${alto}px;max-width:100%;color:#ffffff;font-size:24px;font-weight:bold;letter-spacing:2px;-ms-interpolation-mode:bicubic;" />
  </a>`;
}

const wrap = (content: string) => `
<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:0;background:#0a0a0a;font-family:Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0a0a0a;padding:32px 16px;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;">
        <tr><td align="center" style="padding-bottom:28px;">
          ${logoEmailHtml()}
        </td></tr>
        ${content}
        <tr><td align="center" style="padding-top:32px;border-top:1px solid #222;">
          <p style="color:#666;font-size:12px;margin:16px 0 4px;">Latino Gang Beats · Árido Music Group 🌵</p>
          <p style="color:#666;font-size:12px;margin:0;">
            <a href="${SOCIALS.whatsapp}" style="color:#25D366;text-decoration:none;">WhatsApp ${SOCIALS.whatsappDisplay}</a>
            &nbsp;·&nbsp;
            <a href="mailto:${SOCIALS.email}" style="color:#c42f42;text-decoration:none;">${SOCIALS.email}</a>
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

const fmtMoney = (n: number, cur: string) =>
  `$${n.toLocaleString("es-MX")} ${cur.toUpperCase()}`;

interface CompraBeat {
  customerName: string | null;
  items: { description: string; amount: number }[];
  total: number;
  currency: string;
  downloads: { title: string; url: string }[];
}

export function compraBeatEmail(d: CompraBeat): { subject: string; html: string } {
  const itemsRows = d.items
    .map(
      (i) => `
      <tr>
        <td style="color:#ccc;font-size:14px;padding:8px 0;border-bottom:1px solid #1d1d1d;">${i.description}</td>
        <td align="right" style="color:#fff;font-size:14px;padding:8px 0;border-bottom:1px solid #1d1d1d;white-space:nowrap;">${fmtMoney(i.amount, d.currency)}</td>
      </tr>`
    )
    .join("");

  const downloadsBlock =
    d.downloads.length > 0
      ? `
      <tr><td style="padding-top:24px;">
        <p style="color:#fff;font-size:16px;font-weight:bold;margin:0 0 12px;">📥 Descarga tus beats:</p>
        ${d.downloads
          .map(
            (dl) => `
          <a href="${dl.url}" style="display:block;background:#c42f42;color:#fff;text-decoration:none;text-align:center;padding:13px;border-radius:30px;font-size:14px;font-weight:bold;margin-bottom:10px;">${dl.title}</a>`
          )
          .join("")}
        <p style="color:#888;font-size:12px;margin:8px 0 0;">Guarda este correo: tus enlaces seguirán funcionando. Tu certificado de licencia va adjunto en este correo (PDF). 📄</p>
        <p style="color:#888;font-size:12px;line-height:1.6;margin:12px 0 0;">También los tienes en tu portal: <a href="https://aridomusicgroup.com/cuenta" style="color:#c42f42;">aridomusicgroup.com/cuenta</a>. Si es tu primera vez, pide ahí el enlace para crear tu contraseña con este mismo correo.</p>
      </td></tr>`
      : "";

  const content = `
    <tr><td>
      <h1 style="color:#fff;font-size:24px;margin:0 0 6px;">¡Gracias por tu compra${d.customerName ? `, ${d.customerName}` : ""}! 🌵</h1>
      <p style="color:#999;font-size:14px;margin:0 0 24px;">Tu pago se procesó correctamente. Aquí está el detalle:</p>
      <table width="100%" cellpadding="0" cellspacing="0">
        ${itemsRows}
        <tr>
          <td style="color:#fff;font-size:16px;font-weight:bold;padding:14px 0 0;">Total</td>
          <td align="right" style="color:#fff;font-size:20px;font-weight:bold;padding:14px 0 0;white-space:nowrap;">${fmtMoney(d.total, d.currency)}</td>
        </tr>
      </table>
    </td></tr>
    ${downloadsBlock}
    `;

  return {
    subject: "🎵 Tu compra en Latino Gang Beats — descarga adentro",
    html: wrap(content),
  };
}

export function customerContractEmail(d: {
  customerName: string | null;
  beatTitle: string;
}): { subject: string; html: string } {
  const content = `
    <tr><td>
      <h1 style="color:#fff;font-size:24px;margin:0 0 6px;">Tu contrato de exclusividad 📄</h1>
      <p style="color:#999;font-size:14px;margin:0 0 18px;">${d.customerName ? `${d.customerName}, adjuntamos` : "Adjuntamos"} el <b style="color:#fff;">Acuerdo de Producción Musical</b> de la instrumental <b style="color:#fff;">${d.beatTitle}</b>, con todos tus datos.</p>
      <table width="100%" cellpadding="0" cellspacing="0" style="background:#141414;border:1px solid #222;border-radius:14px;">
        <tr><td style="padding:18px;">
          <p style="color:#c42f42;font-size:12px;font-weight:bold;letter-spacing:2px;margin:0 0 10px;">QUÉ SIGUE:</p>
          <p style="color:#ccc;font-size:14px;margin:0 0 8px;">1. Revisa el contrato adjunto (PDF).</p>
          <p style="color:#ccc;font-size:14px;margin:0 0 8px;">2. Fírmalo y respóndenos este correo con tu copia firmada.</p>
          <p style="color:#ccc;font-size:14px;margin:0;">3. El beat queda retirado de la venta pública: es 100% tuyo. 🌵</p>
        </td></tr>
      </table>
      <p style="color:#777;font-size:12px;margin:16px 0 0;">¿Dudas con el contrato? Respóndenos este correo o escríbenos por WhatsApp.</p>
    </td></tr>`;

  return {
    subject: `📄 Contrato de exclusividad — ${d.beatTitle}`,
    html: wrap(content),
  };
}

export function internalContractEmail(d: {
  name: string | null;
  email: string;
  beatTitle: string;
}): { subject: string; html: string } {
  const content = `
    <tr><td>
      <table width="100%" cellpadding="0" cellspacing="0" style="background:#3a1414;border:1px solid #c42f42;border-radius:14px;margin-bottom:18px;">
        <tr><td style="padding:16px;">
          <p style="color:#ff6b6b;font-size:14px;font-weight:bold;margin:0 0 6px;">⚠️ RETIRA ESTE BEAT DE LA VENTA</p>
          <p style="color:#ddd;font-size:13px;margin:0;">Se vendió la <b style="color:#fff;">exclusiva</b> de "<b style="color:#fff;">${d.beatTitle}</b>". Quítalo de <b style="color:#fff;">BeatStars</b> y de la tienda para que no se vuelva a vender.</p>
        </td></tr>
      </table>
      <h1 style="color:#fff;font-size:20px;margin:0 0 8px;">📄 Contrato enviado al cliente</h1>
      <p style="color:#ccc;font-size:14px;margin:0 0 6px;"><b style="color:#fff;">Cliente:</b> ${d.name ?? "—"} · ${d.email}</p>
      <p style="color:#999;font-size:13px;margin:6px 0 0;">Adjunta va la copia del Acuerdo de Producción Musical (exclusividad) con todos sus datos.</p>
    </td></tr>`;

  return {
    subject: `📄 ⚠️ Exclusiva vendida — RETIRA "${d.beatTitle}" de venta`,
    html: wrap(content),
  };
}

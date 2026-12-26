import { NextRequest, NextResponse, after } from "next/server";
import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import {
  customerOrderEmail,
  internalOrderEmail,
  customerContractEmail,
  internalContractEmail,
} from "@/lib/emails";
import { SOCIALS, DOMAINS } from "@/lib/site";
import rawLicenses from "@/data/licenses.json";
import { cleanTitle } from "@/lib/beatstars";
import { generateExclusiveContract } from "@/lib/contract";
import { generateLicenseCertificate } from "@/lib/license";
import { getBeatMeta } from "@/lib/beat-drive";
import { descargasDeBeat, itemsOrdenados, type Formato } from "@/lib/beat-descarga";
import { registrarPagoDeContado, sincronizarFidelidadVenta } from "@/lib/fidelidad-server";
import { adminEmails, crmEmails } from "@/lib/supabase/auth-server";
import { pushAEmails } from "@/lib/push";
import { tramosConEstado, siguientePendiente } from "@/lib/cotizacion-pagos";
import { esEsquemaValido, type EsquemaPago } from "@/lib/esquema-pago";
import { crearVentaDesdeCotizacionPagada } from "@/lib/venta-desde-cotizacion";
import { comisionStripeMxn, registrarComisionStripeEgreso } from "@/lib/stripe-comision";
import { comisionIntlDeMeta, registrarComisionIntlIngreso } from "@/lib/comision-intl-server";
import { liberarEntregas } from "@/lib/entrega";
import { handleCursoPago } from "@/lib/curso-venta";
import { REMITENTE, REMITENTE_BEATS } from "@/lib/correo-marca";

/**
 * Webhook de Stripe (Fase A del Sistema ARIDO):
 * checkout.session.completed → guarda cliente+pedido en Supabase y manda
 * correo de confirmación al cliente + aviso interno.
 *
 * Env vars necesarias (cada pieza se activa al existir su llave):
 *  STRIPE_WEBHOOK_SECRET, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY
 */

// Con `after`, la ruta sigue viva tras responder: sin esto los PDFs y correos
// del pedido quedarían sujetos al tope por defecto de la plataforma.
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  const whSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secretKey || !whSecret) {
    return NextResponse.json({ error: "Webhook not configured." }, { status: 503 });
  }

  const stripe = new Stripe(secretKey);
  const payload = await req.text();
  const signature = req.headers.get("stripe-signature") ?? "";

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(payload, signature, whSecret);
  } catch {
    return NextResponse.json({ error: "Invalid signature." }, { status: 400 });
  }

  if (event.type !== "checkout.session.completed") {
    return NextResponse.json({ received: true });
  }

  const session = event.data.object as Stripe.Checkout.Session;
  if (session.payment_status !== "paid") {
    return NextResponse.json({ received: true });
  }

  // ── Pago de un tramo de cotización (plan de pagos por link de Stripe) ──
  // Nada que ver con el flujo de pedidos del sitio (beats/servicios) de aquí
  // abajo: registra el pago en su propio ledger y crea/actualiza la venta
  // sola, desde el primer tramo que llegue (ver handleCotizacionPago).
  if (session.metadata?.tipo === "cotizacion_pago") {
    return handleCotizacionPago(stripe, session);
  }

  // ── Pago del SALDO de una venta que ya existe (cobranza) ──
  // Distinto del de arriba: aquí no hay tramos ni venta que crear, sólo un
  // pago más sobre una venta viva. Ver /api/admin/ventas/[id]/link-saldo.
  if (session.metadata?.tipo === "saldo_venta") {
    return handleSaldoVenta(stripe, session);
  }

  // ── Curso o mes de mentoría (checkout-curso): venta + acceso al curso ──
  if (session.metadata?.tipo === "curso" || session.metadata?.tipo === "mentoria_mes") {
    return handleCursoPago(stripe, session);
  }

  // Conceptos del pedido. El producto viene expandido para leer QUÉ beat y QUÉ
  // licencia es cada renglón (lo pone /api/checkout en su metadata): con precios
  // por beat, la licencia ya no se puede deducir del monto.
  const lineItems = await stripe.checkout.sessions.listLineItems(session.id, {
    limit: 30,
    expand: ["data.price.product"],
  });
  const items = lineItems.data.map((li) => {
    const prod = li.price?.product;
    const md = prod && typeof prod === "object" && !("deleted" in prod && prod.deleted) ? (prod as Stripe.Product).metadata : {};
    return {
      description: li.description ?? "Concepto",
      amount: (li.amount_total ?? 0) / 100,
      quantity: li.quantity ?? 1,
      beat_id: md?.beat_id || null,
      license_id: md?.license_id || null,
    };
  });

  const meta = session.metadata ?? {};
  const lang: "es" | "en" = meta.lang === "en" ? "en" : "es";
  const type: "beat" | "servicio" = meta.tipo === "servicios" ? "servicio" : "beat";
  // Normalizado a minúsculas: el login y "Mis compras" buscan por email en minúsculas
  const email = (session.customer_details?.email ?? "").toLowerCase();
  const name = session.customer_details?.name ?? null;
  const phone = session.customer_details?.phone ?? null;
  // Lo que pagó el cliente incluye la comisión internacional (7%): se separa
  // para que la VENTA valga el precio del producto y la comisión se registre
  // como otro ingreso (ver registrarComisionIntlIngreso).
  const comisionIntl = comisionIntlDeMeta(meta);
  const pagado = (session.amount_total ?? 0) / 100;
  const total = Math.round((pagado - comisionIntl) * 100) / 100;
  const currency = session.currency ?? "mxn";
  const note = meta.nota || null;
  const summary =
    meta.resumen || (meta.order ? items.map((i) => i.description).join(" | ") : null);

  // El correo firma sus enlaces de descarga con el id del pedido guardado.
  let orderId: string | null = null;

  // ── 1) Guardar en Supabase ──────────────────────────────────
  const sbUrl = process.env.SUPABASE_URL;
  const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (sbUrl && sbKey && email) {
    try {
      const sb = createClient(sbUrl, sbKey);

      const { data: customer } = await sb
        .from("customers")
        .upsert(
          { email, name: name ?? undefined, phone: phone ?? undefined },
          { onConflict: "email" }
        )
        .select("id")
        .single();

      const { data: order } = await sb
        .from("orders")
        .upsert(
          {
            stripe_session_id: session.id,
            customer_id: customer?.id ?? null,
            type,
            // Un beat se entrega en este mismo momento (el correo trae la
            // descarga): nace entregado y no se queda como pendiente en Pedidos
            // ni como "Recibido" en el panel del cliente.
            status: type === "beat" ? "entregado" : "nuevo",
            // El pedido guarda lo que de verdad se le cobró al cliente.
            total: pagado,
            currency: currency.toUpperCase(),
            summary,
            note,
            utm_source: meta.utm_source || null,
            utm_medium: meta.utm_medium || null,
            utm_campaign: meta.utm_campaign || null,
            referrer: meta.referrer || null,
            landing: meta.landing || null,
            lang: meta.lang || "es",
          },
          { onConflict: "stripe_session_id" }
        )
        .select("id")
        .single();

      orderId = order?.id ?? null;
      if (order?.id) {
        await sb.from("order_items").delete().eq("order_id", order.id);
        const renglones = items.map((i) => ({
          order_id: order.id,
          description: i.description,
          amount: i.amount,
          quantity: i.quantity,
          beat_id: i.beat_id,
          license_id: i.license_id,
        }));
        const { error: errItems } = await sb.from("order_items").insert(renglones);
        if (errItems) {
          // Lo normal es que aún no corra supabase-beat-ficha.sql (sin beat_id /
          // license_id): se guarda como antes y la licencia se lee por monto.
          // Cualquier OTRO error se deja en el log para que no pase escondido.
          if (!/(beat_id|license_id)/i.test(errItems.message)) console.error("order_items insert failed:", errItems.message);
          await sb.from("order_items").insert(
            renglones.map((r) => ({ order_id: r.order_id, description: r.description, amount: r.amount, quantity: r.quantity })),
          );
        }
      }

      // ── ERP: contacto + venta (CRM / Dashboard / reparto) ───────
      // Aditivo y aislado: las ventas del sitio caen en las tablas nuevas
      // igual que WhatsApp/BeatStars. Idempotente por el ID de sesión de Stripe.
      try {
        const { data: ex } = await sb
          .from("contactos")
          .select("id, nombre, telefono")
          .eq("email", email)
          .is("merged_into", null)
          .limit(1);
        let contactoId = ex?.[0]?.id ?? null;
        if (contactoId) {
          const patch: Record<string, string> = {};
          if (name && !ex![0].nombre) patch.nombre = name;
          if (phone && !ex![0].telefono) patch.telefono = phone;
          if (Object.keys(patch).length) await sb.from("contactos").update(patch).eq("id", contactoId);
        } else {
          const { data: nuevo } = await sb
            .from("contactos")
            .insert({ nombre: name, email, telefono: phone, etapa: "cliente", origen: "sitio" })
            .select("id")
            .single();
          contactoId = nuevo?.id ?? null;
        }

        const FX = 18; // USD→MXN aprox, para unificar métricas con el resto del ERP
        const totalMxn = currency.toLowerCase() === "usd" ? total * FX : total;
        // Best-effort: nunca bloquea la venta si Stripe no responde a tiempo.
        const comisionMxn = await comisionStripeMxn(stripe, typeof session.payment_intent === "string" ? session.payment_intent : null, FX);
        // Stripe puede reintentar el webhook — se pregunta ANTES del upsert si
        // esta venta ya existía, para no sumarle el escalón de fidelidad dos
        // veces por el mismo pago (el upsert en sí sí es idempotente).
        const ventaFolio = `WEB-${session.id}`;
        const { data: ventaYaExistia } = await sb.from("ventas").select("id").eq("folio", ventaFolio).maybeSingle();
        const camposVenta = {
          folio: ventaFolio,
          fecha: new Date((session.created ?? Date.now() / 1000) * 1000).toISOString().slice(0, 10),
          contacto_id: contactoId,
          tipo: type === "servicio" ? "Servicio" : "Licencia (sitio)",
          beat_nombre: summary,
          canal: "sitio",
          moneda: currency.toUpperCase(),
          monto_cobrado: total,
          tipo_cambio: currency.toLowerCase() === "usd" ? FX : null,
          total_mxn: totalMxn,
          medio_pago: "Stripe",
          quien_cerro: "Sitio",
          comision_stripe_mxn: comisionMxn,
        };
        let ventaRes = await sb.from("ventas").upsert(camposVenta, { onConflict: "folio" }).select("id").single();
        if (ventaRes.error) {
          // Probablemente falta la columna (SQL de comisión Stripe sin correr) — reintenta sin ella.
          const { comision_stripe_mxn: _omit, ...sinComision } = camposVenta;
          ventaRes = await sb.from("ventas").upsert(sinComision, { onConflict: "folio" }).select("id").single();
        }
        const ventaId = ventaRes.data?.id ?? null;

        // ── Fidelidad: el checkout de Stripe SIEMPRE cobra el 100% al momento
        //    (no existe anticipo en este flujo) → toda venta NUEVA suma un
        //    escalón. Sin descuento propio ni crédito — eso es solo para
        //    cotizaciones "de contado" (fase B/C).
        if (!ventaYaExistia) {
          await registrarPagoDeContado(sb, contactoId, totalMxn, { ventaId });
          if (ventaId) await registrarComisionStripeEgreso(sb, ventaId, ventaFolio, camposVenta.fecha, comisionMxn);
          await registrarComisionIntlIngreso(sb, {
            sessionId: session.id, monto: comisionIntl, monedaPago: currency.toUpperCase(),
            fx: FX, folio: ventaFolio, fecha: camposVenta.fecha,
          });
        }

        if (contactoId) {
          const { data: vts } = await sb.from("ventas").select("total_mxn").eq("contacto_id", contactoId);
          const sum = (vts ?? []).reduce((a, v) => a + (Number(v.total_mxn) || 0), 0);
          const n = (vts ?? []).length;
          await sb
            .from("contactos")
            .update({ ltv: sum, etapa: n > 1 ? "recurrente" : "cliente", updated_at: new Date().toISOString() })
            .eq("id", contactoId);
        }

        // ── Producción: crea un proyecto para los SERVICIOS del sitio (los beats se
        //    entregan solos y no requieren producción). Idempotente por order_id.
        if (type === "servicio" && order?.id) {
          try {
            const { data: exP } = await sb.from("proyectos").select("id").eq("order_id", order.id).limit(1);
            if (!exP || !exP[0]) {
              const { data: ult } = await sb.from("proyectos").select("folio").like("folio", "P%").order("folio", { ascending: false }).limit(1);
              let pn = 0;
              const pv = ult?.[0]?.folio as string | undefined;
              if (pv) { const m = parseInt(pv.replace(/\D/g, ""), 10); if (!isNaN(m)) pn = m; }
              await sb.from("proyectos").insert({
                folio: "P" + String(pn + 1).padStart(4, "0"),
                clase: "produccion", titulo: summary || "Pedido del sitio", tipo: "grabacion",
                estado: "cola", prioridad: "media",
                contacto_id: contactoId, venta_id: ventaId, order_id: order.id, creado_por: "sitio",
              });
            }
          } catch (e) {
            console.error("Proyecto auto (sitio) failed:", e);
          }
        }
      } catch (e) {
        console.error("ERP venta/contacto failed:", e);
      }
    } catch (e) {
      console.error("Supabase insert failed:", e);
    }
  }

  // ── 2) Correos vía Resend, DESPUÉS de responder ─────────────
  // Armar los PDFs y mandar 2–4 correos tarda segundos; Stripe espera la
  // respuesta y, si tarda, reintenta el webhook (y el cliente recibiría los
  // correos repetidos: la base aguanta el reintento por sus upserts, los
  // correos no). Lo ya guardado arriba basta para contestar 200 de inmediato;
  // `after` deja correr esto hasta el `maxDuration` de la ruta.
  after(() =>
    enviarCorreosPedido({
      session, items, email, name, phone, meta, lang, type, total, currency, note, summary, orderId,
    }).catch((e) => console.error("Correos del pedido failed:", e)),
  );

  return NextResponse.json({ received: true });
}

type ItemPedido = {
  description: string;
  amount: number;
  quantity: number;
  beat_id: string | null;
  license_id: string | null;
};

interface CorreosPedido {
  session: Stripe.Checkout.Session;
  items: ItemPedido[];
  email: string;
  name: string | null;
  phone: string | null;
  meta: Stripe.Metadata;
  lang: "es" | "en";
  type: "beat" | "servicio";
  total: number;
  currency: string;
  note: string | null;
  summary: string | null;
  orderId: string | null;
}

/**
 * Correo de confirmación al cliente (con descargas y certificados de licencia),
 * aviso interno y, si el pedido trae una exclusiva, el contrato en PDF para
 * ambos. Best-effort: cada fallo se registra y no tumba lo demás.
 */
async function enviarCorreosPedido(c: CorreosPedido): Promise<void> {
  const { session, items, email, name, phone, meta, lang, type, total, currency, note, summary, orderId } = c;
  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey && email) {
    try {
      const resend = new Resend(resendKey);
      const from = type === "beat" ? REMITENTE_BEATS : REMITENTE.pedidos;

      // Links de descarga + certificados de licencia (licencias NO exclusivas)
      const downloads: { title: string; url: string }[] = [];
      const certs: { filename: string; content: Buffer }[] = [];
      const lics = rawLicenses as Array<{
        id: string; badge: string; price: number | null; exclusive: boolean;
        files: string[]; name: { es: string; en: string };
        features: { es: string[]; en: string[] }; notIncluded: { es: string[]; en: string[] };
      }>;
      if (type === "beat" && meta.order) {
        try {
          const order: { beatId: string; licenseId: string }[] = JSON.parse(meta.order);
          let n = 0;
          for (const it of order) {
            const beatMeta = await getBeatMeta(it.beatId);
            const license = lics.find((l) => l.id === it.licenseId);
            const bt = beatMeta ? cleanTitle(beatMeta.title) : "";
            if (beatMeta?.driveFolderId && bt) {
              // Sólo los formatos de la licencia comprada (Basic=MP3, Premium=WAV+MP3…):
              // MP3/WAV bajan directo, STEMS abre su carpeta (ver lib/beat-descarga).
              // La posición del renglón es la misma que usa el panel del cliente.
              const ordenados = itemsOrdenados(items);
              const idx = ordenados.findIndex((i) => i.description.toLowerCase() === bt.toLowerCase());
              const linea = idx >= 0 ? ordenados[idx] : null;
              const botones = descargasDeBeat({
                orderId: idx >= 0 ? orderId : null,
                idx: Math.max(idx, 0),
                carpeta: { driveFolderId: beatMeta.driveFolderId, subfolders: beatMeta.subfolders },
                monto: linea?.amount ?? license?.price ?? 0,
                base: DOMAINS.main,
                licencia: license
                  ? { files: license.exclusive ? null : (license.files as Formato[]), exclusive: license.exclusive }
                  : undefined,
              });
              for (const b of botones) {
                const etiqueta = b.label === "Todo" ? "Todos los archivos" : b.label;
                downloads.push({ title: `⬇ ${etiqueta} — ${bt.slice(0, 42)}`, url: b.url });
              }
            }
            // Certificado de licencia para las licencias no exclusivas
            if (bt && license && !license.exclusive) {
              try {
                const exLine = items.find((i) => i.description === bt);
                const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, "");
                const folio = `LIC-${ymd}-${session.id.slice(-6).toUpperCase()}${n > 0 ? `-${n + 1}` : ""}`;
                const pdf = await generateLicenseCertificate({
                  buyerName: name ?? email,
                  buyerEmail: email,
                  beatTitle: bt,
                  licenseLabel: license.name[lang],
                  badge: license.badge,
                  price: exLine?.amount ?? license.price ?? 0,
                  currency,
                  features: license.features[lang],
                  notIncluded: license.notIncluded[lang],
                  files: license.files,
                  folio,
                  lang,
                });
                certs.push({
                  filename: `Licencia ${license.name[lang]} - ${bt}.pdf`.replace(/[\\/:*?"<>|]/g, ""),
                  content: Buffer.from(pdf),
                });
                n++;
              } catch (e) {
                console.error("License cert failed:", e);
              }
            }
          }
        } catch {
          /* metadata.order inválida */
        }
      }

      const customerMail = customerOrderEmail({
        customerName: name ? name.split(" ")[0] : null,
        items,
        total,
        currency,
        type,
        downloads,
        note,
      });
      await resend.emails.send({
        from,
        to: email,
        subject: customerMail.subject,
        html: customerMail.html,
        ...(certs.length ? { attachments: certs } : {}),
      });

      const internalMail = internalOrderEmail({
        email,
        phone,
        name,
        items,
        total,
        currency,
        type,
        note,
        source: meta.utm_source || null,
      });
      await resend.emails.send({
        from,
        to: SOCIALS.email,
        subject: internalMail.subject,
        html: internalMail.html,
      });

      // ── 3) Contrato de exclusividad (solo licencia "exclusive") ──
      try {
        const order: { beatId: string; licenseId: string }[] = meta.order
          ? JSON.parse(meta.order)
          : [];
        const ex = order.find((o) => o.licenseId === "exclusive");
        if (ex) {
          // getBeatMeta también encuentra los beats agregados desde el panel —
          // que son justo los de exclusiva directa. Antes se buscaba sólo en el
          // JSON y el contrato salía con el resumen del pedido como título y el
          // total del pedido (con comisión y otros beats) como precio.
          const beatMeta = await getBeatMeta(ex.beatId);
          const beatTitle = beatMeta?.title ? cleanTitle(beatMeta.title) : summary ?? "Instrumental";
          const exLine =
            items.find((i) => i.beat_id === ex.beatId && i.license_id === "exclusive") ??
            items.find((i) => i.description === beatTitle);
          const price = exLine?.amount ?? total;
          const a = session.customer_details?.address;
          const buyerAddress = a
            ? [a.line1, a.line2, a.city, a.state, a.postal_code, a.country]
                .filter(Boolean)
                .join(", ")
            : "—";

          const pdfBytes = await generateExclusiveContract({
            buyerName: name ?? email,
            buyerAddress,
            buyerPhone: phone ?? "—",
            buyerEmail: email,
            beatTitle,
            price,
            currency,
          });
          const attachment = {
            filename: `Contrato Exclusividad - ${beatTitle}.pdf`.replace(
              /[\\/:*?"<>|]/g,
              ""
            ),
            content: Buffer.from(pdfBytes),
          };
          const contractMail = customerContractEmail({
            customerName: name ? name.split(" ")[0] : null,
            beatTitle,
          });
          await resend.emails.send({
            from,
            to: email,
            subject: contractMail.subject,
            html: contractMail.html,
            attachments: [attachment],
          });
          const internalContract = internalContractEmail({ name, email, beatTitle });
          await resend.emails.send({
            from,
            to: SOCIALS.email,
            subject: internalContract.subject,
            html: internalContract.html,
            attachments: [attachment],
          });
        }
      } catch (e) {
        console.error("Contract generation/send failed:", e);
      }
    } catch (e) {
      console.error("Resend send failed:", e);
    }
  }
}

/**
 * Registra el pago de un tramo de cotización, crea/actualiza la venta sola
 * (ver crearVentaDesdeCotizacionPagada) y avisa al staff. Idempotente por
 * `stripe_session_id` (Stripe reintenta el webhook) — si ya está registrado,
 * no vuelve a insertar ni a mandar el push.
 */
/**
 * Registra el pago del saldo de una venta.
 *
 * Un solo renglón en `pagos`. No crea venta ni proyecto: los dos ya existen —
 * este link se genera desde una venta viva con saldo.
 *
 * **Idempotente por `stripe_session_id`**, que es lo único que evita acreditar
 * dos veces cuando Stripe reintenta el webhook (lo hace, y con dinero de un
 * cliente eso no se arregla con un "ups"). Si la columna todavía no existe
 * —`supabase-pagos-stripe.sql` sin correr— se responde 200 sin escribir, en vez
 * de insertar un pago que después no se puede deduplicar.
 */
async function handleSaldoVenta(stripe: Stripe, session: Stripe.Checkout.Session): Promise<NextResponse> {
  const sbUrl = process.env.SUPABASE_URL;
  const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const ventaId = session.metadata?.venta_id;
  if (!sbUrl || !sbKey || !ventaId) return NextResponse.json({ received: true });

  try {
    const sb = createClient(sbUrl, sbKey);

    const { data: yaRegistrado, error: errBusca } = await sb
      .from("pagos")
      .select("id")
      .eq("stripe_session_id", session.id)
      .maybeSingle();
    if (errBusca) {
      // Falta la columna: mejor no cobrar que cobrar sin poder deduplicar.
      console.error("saldo_venta: falta pagos.stripe_session_id — corre supabase-pagos-stripe.sql", errBusca.message);
      return NextResponse.json({ received: true, omitido: "sin columna de idempotencia" });
    }
    if (yaRegistrado) return NextResponse.json({ received: true });

    // El link de saldo de un cliente de fuera cobra el saldo + 7%: al ledger
    // sólo entra el saldo (la comisión va como otro ingreso).
    const comisionIntl = comisionIntlDeMeta(session.metadata);
    const monto = Math.round(((session.amount_total ?? 0) / 100 - comisionIntl) * 100) / 100;
    if (!(monto > 0)) return NextResponse.json({ received: true });

    const { data: venta } = await sb.from("ventas").select("folio, total_mxn, beat_nombre").eq("id", ventaId).single();
    const { data: prev } = await sb.from("pagos").select("monto_mxn").eq("venta_id", ventaId);
    const cobradoPrev = (prev ?? []).reduce((a: number, p: { monto_mxn: number }) => a + (Number(p.monto_mxn) || 0), 0);
    const total = Number(venta?.total_mxn) || 0;
    const saldoAntes = Math.max(0, total - cobradoPrev);
    // Mismo criterio de etiqueta que /api/admin/pagos y registrarTramoPagado.
    const tipo = monto >= saldoAntes - 0.5 ? "finiquito" : "abono";

    const comisionMxn = await comisionStripeMxn(
      stripe,
      typeof session.payment_intent === "string" ? session.payment_intent : null,
      18,
    );

    const campos = {
      venta_id: ventaId,
      fecha: new Date().toISOString().slice(0, 10),
      monto_mxn: monto,
      tipo,
      medio_pago: "Stripe",
      notas: "Saldo pagado por link de Stripe",
      stripe_session_id: session.id,
      comision_stripe_mxn: comisionMxn,
    };
    const { error } = await sb.from("pagos").insert(campos);
    if (error) {
      // Falta la columna de comisión (su SQL sin correr): reintenta sin ella,
      // pero NUNCA sin `stripe_session_id` — ahí se pierde la idempotencia.
      const { comision_stripe_mxn: _omit, ...sinComision } = campos;
      const { error: e2 } = await sb.from("pagos").insert(sinComision);
      if (e2) {
        console.error("saldo_venta: no se pudo registrar el pago:", e2.message);
        return NextResponse.json({ received: true, omitido: e2.message });
      }
    }

    await registrarComisionStripeEgreso(
      sb, ventaId, (venta?.folio as string) ?? "", new Date().toISOString().slice(0, 10), comisionMxn, "Saldo",
    );
    await registrarComisionIntlIngreso(sb, {
      sessionId: session.id, monto: comisionIntl, monedaPago: (session.currency ?? "mxn").toUpperCase(),
      fx: 18, folio: (venta?.folio as string) ?? "Saldo", fecha: new Date().toISOString().slice(0, 10),
    });
    await sincronizarFidelidadVenta(sb, ventaId);

    const saldoDespues = Math.max(0, saldoAntes - monto);
    const peso = (n: number) => `$${Math.round(n).toLocaleString("es-MX")}`;
    // El pago ya quedó escrito: avisos y entregas salen DESPUÉS de responderle
    // a Stripe (liberar comparte archivos y manda correos, tarda).
    after(async () => {
      await pushAEmails(sb, [...new Set([...adminEmails(), ...crmEmails()])], {
        titulo: saldoDespues <= 0.5 ? "💵 Saldo liquidado" : "💵 Abono al saldo",
        cuerpo: `${venta?.folio ?? "Una venta"} · ${peso(monto)} por Stripe${saldoDespues > 0.5 ? ` · falta ${peso(saldoDespues)}` : " — queda en cero"}`,
        url: "/admin/ventas",
      });

      // Quedó en cero: lo que estaba retenido se le muestra y le llega el correo.
      if (saldoDespues <= 0.5) {
        try { await liberarEntregas(sb, ventaId); } catch (e) { console.error("liberar-entregas:", e); }
      }
    });

    return NextResponse.json({ received: true, saldo: saldoDespues });
  } catch (e) {
    console.error("saldo_venta webhook failed:", e);
    return NextResponse.json({ received: true });
  }
}

async function handleCotizacionPago(stripe: Stripe, session: Stripe.Checkout.Session): Promise<NextResponse> {
  const sbUrl = process.env.SUPABASE_URL;
  const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const meta = session.metadata ?? {};
  const cotizacionId = meta.cotizacion_id;
  if (!sbUrl || !sbKey || !cotizacionId) return NextResponse.json({ received: true });

  try {
    const sb = createClient(sbUrl, sbKey);

    const { data: yaRegistrado } = await sb
      .from("cotizacion_pagos")
      .select("id")
      .eq("stripe_session_id", session.id)
      .maybeSingle();
    if (yaRegistrado) return NextResponse.json({ received: true });

    // Cotización en dólares: el link cobra el tramo + 7%. El tramo se registra
    // por su monto real; la comisión, como otro ingreso.
    const comisionIntl = comisionIntlDeMeta(meta);
    const monto = Math.round(((session.amount_total ?? 0) / 100 - comisionIntl) * 100) / 100;
    const tramoIndex = Number(meta.tramo_index);
    // Best-effort: la cuenta de Stripe liquida en MXN casi siempre, así que el
    // fallback de tipo de cambio (18) rara vez se usa de verdad — ver comisionStripeMxn.
    const comisionMxn = await comisionStripeMxn(stripe, typeof session.payment_intent === "string" ? session.payment_intent : null, 18);

    const { data: cot } = await sb
      .from("cotizaciones")
      .select("folio, cliente_nombre, esquema_pago, total, num_canciones")
      .eq("id", cotizacionId)
      .single();

    await sb.from("cotizacion_pagos").insert({
      cotizacion_id: cotizacionId,
      tramo_index: Number.isFinite(tramoIndex) ? tramoIndex : 0,
      tramo_label: meta.tramo_label || null,
      monto,
      moneda: (session.currency ?? "mxn").toUpperCase(),
      stripe_session_id: session.id,
      pagado_at: new Date().toISOString(),
    });

    const quien = cot?.cliente_nombre ? `${cot.cliente_nombre} · ` : "";
    const folio = (cot?.folio as string | null) ?? "";
    const correos = [...new Set([...adminEmails(), ...crmEmails()])];

    // Con cuánto se pagó de más queda la cotización DESPUÉS de este tramo —
    // solo para elegir el texto del aviso, no para decidir si se crea la venta.
    let yaEstaCompleta = false;
    if (cot) {
      const esquema: EsquemaPago = esEsquemaValido(cot.esquema_pago) ? cot.esquema_pago : "estandar";
      const tramos = await tramosConEstado(sb, cotizacionId, esquema, Number(cot.total) || 0, cot.num_canciones);
      yaEstaCompleta = !siguientePendiente(tramos);
    }

    // Cualquier tramo pagado (aunque sea solo el anticipo) crea la venta sola
    // — ver crearVentaDesdeCotizacionPagada. Es idempotente: en tramos
    // posteriores solo suma el pago a la venta que ya existe.
    const resultado = await crearVentaDesdeCotizacionPagada(sb, cotizacionId, monto, comisionMxn, session.id);
    await registrarComisionIntlIngreso(sb, {
      sessionId: session.id, monto: comisionIntl, monedaPago: (session.currency ?? "mxn").toUpperCase(),
      fx: 18, folio: folio || "Cotización", fecha: new Date().toISOString().slice(0, 10),
    });
    if (resultado) {
      await registrarComisionStripeEgreso(sb, resultado.ventaId, resultado.ventaFolio, new Date().toISOString().slice(0, 10), comisionMxn, meta.tramo_label || null);
    }

    // Todo lo del dinero ya quedó escrito: entregas, correos y avisos salen
    // DESPUÉS de responderle a Stripe.
    after(async () => {
      // Si con este tramo quedó liquidada y había archivos retenidos, se le
      // muestran y le llega el correo. `liberarEntregas` revisa el saldo sola.
      if (resultado) {
        try { await liberarEntregas(sb, resultado.ventaId); } catch (e) { console.error("liberar-entregas:", e); }
      }

      if (resultado && !resultado.yaExistia) {
        const detalleProyecto = resultado.proyectoCreado
          ? `Proyecto ${resultado.proyectoFolio} creado.`
          : "Falta armar el proyecto a mano.";
        const detallePago = yaEstaCompleta
          ? "Se pagó de una sola vez."
          : `Fue ${meta.tramo_label || "el primer tramo"}; falta el resto por cobrar.`;
        await pushAEmails(sb, correos, {
          titulo: `✅ Venta creada sola — ${resultado.ventaFolio}`,
          cuerpo: `${quien}${folio} generó venta. ${detallePago} ${detalleProyecto}`,
          url: `https://admin.aridomusicgroup.com/admin/ventas`,
        });
      } else if (resultado && yaEstaCompleta) {
        await pushAEmails(sb, correos, {
          titulo: `🎉 Cotización pagada por completo — ${folio}`,
          cuerpo: `${quien}se terminó de cobrar ${resultado.ventaFolio}.`,
          url: `https://admin.aridomusicgroup.com/admin/ventas`,
        });
      } else if (resultado) {
        await pushAEmails(sb, correos, {
          titulo: `💰 Pago recibido — ${folio}`,
          cuerpo: `${quien}${meta.tramo_label || "un tramo"} · $${monto.toLocaleString("es-MX")} ${(session.currency ?? "mxn").toUpperCase()}. Falta el resto de los tramos.`,
          url: `https://admin.aridomusicgroup.com/admin/cotizaciones`,
        });
      } else {
        // No se pudo crear/registrar la venta sola (dato faltante, error) —
        // mismo aviso de siempre para que el staff la convierta a mano.
        await pushAEmails(sb, correos, {
          titulo: `💰 Pago recibido — ${folio}`,
          cuerpo: `${quien}se recibió un pago pero no se pudo crear/actualizar la venta sola. Revísalo a mano.`,
          url: `https://admin.aridomusicgroup.com/admin/cotizaciones`,
        });
      }
    });
  } catch (e) {
    console.error("cotizacion_pago webhook failed:", e);
  }

  return NextResponse.json({ received: true });
}

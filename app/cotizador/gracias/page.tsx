import type { Metadata } from "next";
import Stripe from "stripe";
import { CotizadorPurchaseTracker } from "@/components/cotizador/CotizadorPurchaseTracker";
import { Accion } from "@/components/studios/Accion";
import { SUBTITULO, TEXTO } from "@/components/studios/estilos";
import { Encabezado, StudiosMarco } from "@/components/studios/Marco";
import { ORILLA } from "@/components/studios/textos";
import { SOCIALS } from "@/lib/site";
import { metaStudios } from "@/lib/studios-meta";

export const metadata: Metadata = metaStudios({ titulo: "Pedido recibido", indexar: false });

async function getOrder(sessionId: string) {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) return null;
  try {
    const stripe = new Stripe(secretKey);
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.payment_status !== "paid") return null;
    return {
      resumen: session.metadata?.resumen ?? "",
      total: session.amount_total ? session.amount_total / 100 : null,
    };
  } catch {
    return null;
  }
}

export default async function GraciasServiciosPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string }>;
}) {
  const { session_id } = await searchParams;
  const order = session_id ? await getOrder(session_id) : null;

  return (
    <StudiosMarco>
      {order && session_id && (
        <CotizadorPurchaseTracker sessionId={session_id} total={order.total} resumen={order.resumen} />
      )}
      <Encabezado
        titulo="Pedido recibido"
        texto="Tu pago se procesó correctamente. Te contactamos en menos de 24 horas para arrancar tu proyecto."
      />
      <div className={`${ORILLA} grid gap-16 pb-28 md:grid-cols-2 md:gap-[6vw]`}>
        {order && (
          <section>
            <h2 className={SUBTITULO}>Tu pedido</h2>
            <ul className={`${TEXTO} mt-5 grid gap-1.5`}>
              {order.resumen.split(" | ").filter(Boolean).map((x) => <li key={x}>{x}</li>)}
            </ul>
            {order.total !== null && (
              <p className="precio mt-6 text-[2.75rem] leading-none">
                ${order.total.toLocaleString("es-MX")} <span className="text-base tracking-normal text-st-crema/65">MXN</span>
              </p>
            )}
          </section>
        )}
        <section>
          <h2 className={SUBTITULO}>Mientras tanto, ve preparando</h2>
          <ul className={`${TEXTO} mt-5 grid gap-2.5`}>
            <li>Tu letra, o la idea del tema.</li>
            <li>2 o 3 canciones de referencia del estilo que buscas.</li>
            <li>La tonalidad si la sabes, o una nota de voz cantando.</li>
          </ul>
          <Accion href={SOCIALS.whatsapp} className="mt-5">Mandarlo por WhatsApp</Accion>
          <p className="mt-8 max-w-[52ch] text-base leading-snug text-st-crema/65">
            Tu servicio incluye 2 rondas de revisiones; ajustes adicionales se cotizan aparte. El tiempo de entrega se confirma al arrancar.
          </p>
        </section>
      </div>
    </StudiosMarco>
  );
}

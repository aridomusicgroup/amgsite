import { NextRequest, NextResponse } from "next/server";
import { getCustomerEmail } from "@/lib/cuenta-auth";
import { rendersEnCursoDelPedido } from "@/lib/cuenta-cliente";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Qué renders le están haciendo ahora mismo a este cliente (previo,
 * entregables, stems). Lo consulta su pantalla de pedido cada pocos segundos
 * mientras hay algo corriendo, para animar el avance y refrescarse sola cuando
 * termina.
 *
 * El dueño del pedido se verifica adentro (`proyectoDelPedido`): un pedido
 * ajeno responde igual que uno sin renders, sin delatar que existe.
 */
export async function GET(_req: NextRequest, { params }: Props) {
  const email = await getCustomerEmail();
  if (!email) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Pedido no encontrado." }, { status: 404 });

  // Cada 10 s son 6 por minuto; el tope deja sitio a varias pestañas abiertas.
  if (!rateLimit(`renders-en-curso:${email}`, 40, 60_000)) {
    return NextResponse.json({ error: "Demasiadas consultas." }, { status: 429 });
  }

  const jobs = await rendersEnCursoDelPedido(email, id);
  // Un fallo NO se responde como lista vacía: la pantalla lo leería como "ya
  // terminó todo" y borraría las tarjetas. Con 503 las deja como estaban.
  if (jobs === null) return NextResponse.json({ error: "No se pudo consultar." }, { status: 503 });
  return NextResponse.json({ jobs }, { headers: { "Cache-Control": "no-store" } });
}

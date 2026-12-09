import { NextRequest, NextResponse } from "next/server";
import { getCustomerEmail } from "@/lib/cuenta-auth";
import { rateLimit } from "@/lib/rate-limit";
import { guardarDetallesDelCliente } from "@/lib/detalles-cliente-server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

/**
 * El cliente llena los detalles de su proyecto: tonalidad, BPM y compás (solo lo
 * que el estudio no haya puesto) y sus comentarios; en un EP/álbum, por canción.
 *
 * Aquí solo se decide quién es y se limita el ritmo. De quién es el pedido y qué
 * campos puede tocar lo resuelve `guardarDetallesDelCliente`, y cada campo que no
 * puede tocar vuelve en `rechazados` sin tumbar el resto.
 */
export async function PATCH(req: NextRequest, { params }: Props) {
  const email = await getCustomerEmail();
  if (!email) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  if (!rateLimit(`detalles-cliente:${email}`, 30, 10 * 60_000)) {
    return NextResponse.json({ error: "Muchos guardados seguidos. Espera unos minutos." }, { status: 429 });
  }

  const { id } = await params;
  // Un cuerpo ilegible o literalmente `null` se trata como vacío (no como error 500).
  const b = (await req.json().catch(() => null)) ?? {};
  const r = await guardarDetallesDelCliente({ email, orderId: id, proyecto: b.proyecto, temas: b.temas });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, vista: r.vista, rechazados: r.rechazados, guardados: r.guardados });
}

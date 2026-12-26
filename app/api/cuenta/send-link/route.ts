import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { makeToken } from "@/lib/cuenta-auth";
import { clienteElegible } from "@/lib/cuenta-cliente";
import { DOMAINS } from "@/lib/site";
import { claveCuentaEmail } from "@/lib/emails";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { REMITENTE } from "@/lib/correo-marca";

/**
 * Envía el enlace para CREAR o RESTABLECER la contraseña de un cliente.
 * Por privacidad respondemos siempre OK (no revelamos si el correo existe),
 * pero solo enviamos si el correo tiene al menos una compra o un contrato.
 */
export async function POST(req: NextRequest) {
  // Máx 5 solicitudes por IP cada 10 min (anti-spam de correos)
  if (!rateLimit(`sendlink:${clientIp(req)}`, 5, 10 * 60_000)) {
    return NextResponse.json(
      { error: "Demasiados intentos. Espera unos minutos." },
      { status: 429 }
    );
  }

  const { email } = await req.json().catch(() => ({}));
  const clean = String(email ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) {
    return NextResponse.json({ error: "Correo inválido" }, { status: 400 });
  }

  // ¿Cliente existente? (compra O contrato) — solo a ellos les llega el enlace.
  const elegible = await clienteElegible(clean);

  if (elegible && process.env.RESEND_API_KEY) {
    // Dominio FIJO: nunca usar el header Origin (spoofable) para un enlace que
    // fija la contraseña — evitaría desviar el token a un dominio del atacante.
    const link = `${DOMAINS.main}/cuenta/clave?token=${makeToken(clean)}`;
    try {
      const resend = new Resend(process.env.RESEND_API_KEY);
      await resend.emails.send({
        from: REMITENTE.acceso,
        to: clean,
        ...claveCuentaEmail(link),
      });
    } catch {
      /* no romper el flujo si el correo falla */
    }
  }

  return NextResponse.json({ ok: true });
}

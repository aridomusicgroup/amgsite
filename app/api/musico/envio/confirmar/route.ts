import { NextRequest } from "next/server";
import { confirmarSubidaMusico } from "@/lib/musico-subida";
import { autenticarEnvio, resolverPistaDeEnvio, jsonEnvio } from "@/lib/musico-envio-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Paso 3 del envío desde REAPER: el script avisa que la pista ya está en Drive.
 *
 * Es `/api/musico/asignacion/[id]/subida-confirmada` —la misma función: archivo
 * registrado, pista anterior retirada, tarea palomeada, avisos y pregunta del pago—
 * con una exigencia más: aquí el `driveId` NO se acepta por su palabra. El servidor
 * le pregunta a Drive y sólo registra un archivo que esté en la carpeta MUSICOS de esa
 * canción, con el nombre que puso este mismo servidor y el tamaño declarado.
 *
 * Body: { pista: "TROMBON 1", nombre: "TROMBON 1.wav", driveId: "…", bytes: 12345678 }
 */
export async function POST(req: NextRequest) {
  const aut = await autenticarEnvio(req);
  if (!aut.ok) return jsonEnvio({ error: aut.error }, aut.status);

  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const pista = await resolverPistaDeEnvio(aut, b.pista);
  if (!pista.ok) return jsonEnvio({ error: pista.error }, pista.status);

  const r = await confirmarSubidaMusico({
    musicoId: aut.musicoId,
    asignacionId: aut.asignacionId,
    body: { clase: "stem", nombre: b.nombre, driveId: b.driveId, bytes: b.bytes, slot: pista.slot },
    verificarEnDrive: true,
    canal: pista.canal,
  });
  return jsonEnvio(r.body, r.status);
}

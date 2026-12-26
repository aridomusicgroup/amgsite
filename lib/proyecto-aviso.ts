import "server-only";
import { Resend } from "resend";
import { proyectoCreadoEmail } from "@/lib/emails";
import { esProyectoDeCliente } from "@/lib/pedido-sync";
import { tipoLlevaMusica } from "@/lib/detalles-cliente";
import { registrarActividad } from "@/lib/actividad";
import { REMITENTE } from "@/lib/correo-marca";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = any;

const SITE = "https://aridomusicgroup.com";
const TERMINADOS = ["entregado", "cerrado", "cancelado"];

export type ResultadoAvisoProyecto =
  | "enviado"
  /** Ya se le avisó antes (y no se pidió reenviar). */
  | "ya_avisado"
  /** No es un proyecto de cliente, no tiene pedido en su panel, o ya terminó. */
  | "no_aplica"
  | "sin_correo"
  /** Falta correr supabase-detalles-cliente.sql: sin la marca no se puede evitar el doble envío. */
  | "sin_sql"
  | "error";

/**
 * Le avisa al cliente que su proyecto ya existe y que puede agregar sus detalles
 * en su panel (tonalidad, BPM, compás y comentarios; en un EP/álbum, por canción).
 *
 * Se llama justo después de crear el proyecto y su pedido. Nunca lanza: un proyecto
 * bien creado no debe verse como fallo porque un correo no salió.
 *
 * Se marca `detalles_avisado_at` ANTES de mandar (como el aviso de renders): más
 * vale un correo de menos que tres iguales. Si no salió, el equipo lo reenvía con
 * `forzar` desde la ficha del proyecto. Sin la columna (SQL sin correr) no se manda
 * nada: no habría cómo saber si ya se mandó.
 */
export async function avisarProyectoCreado(
  sb: SB,
  proyectoId: string,
  opciones: { forzar?: boolean; actor?: string | null } = {},
): Promise<ResultadoAvisoProyecto> {
  try {
    const { data: p, error } = await sb
      .from("proyectos")
      .select("id, titulo, tipo, clase, estado, order_id, detalles_avisado_at, contactos(nombre, email)")
      .eq("id", proyectoId)
      .maybeSingle();
    if (error) return "sin_sql";
    if (!p || !esProyectoDeCliente(p) || !p.order_id || TERMINADOS.includes(String(p.estado))) return "no_aplica";
    if (p.detalles_avisado_at && !opciones.forzar) return "ya_avisado";

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ct = (p.contactos as any) ?? null;
    const correo = String(ct?.email || "").trim().toLowerCase();
    if (!correo) return "sin_correo";
    const key = process.env.RESEND_API_KEY;
    if (!key) return "error";

    // Reclamar el envío: si dos caminos llegan a la vez, solo uno lo consigue.
    let reclamo = sb.from("proyectos").update({ detalles_avisado_at: new Date().toISOString() }).eq("id", proyectoId);
    if (!opciones.forzar) reclamo = reclamo.is("detalles_avisado_at", null);
    const { data: reclamado, error: errReclamo } = await reclamo.select("id");
    if (errReclamo) return "sin_sql";
    if (!reclamado?.length) return "ya_avisado";

    const mail = proyectoCreadoEmail({
      customerName: (ct?.nombre as string | null)?.split(" ")[0] ?? null,
      titulo: (p.titulo as string) || "tu producción",
      esAlbum: p.tipo === "ep" || p.tipo === "album",
      llevaMusica: tipoLlevaMusica(p.tipo as string | null),
      url: `${SITE}/cuenta/pedido/${p.order_id}`,
    });

    // Resend no lanza en errores de la API (dominio sin verificar, llave mala…): devuelve `error`.
    const { error: errEnvio } = await new Resend(key).emails.send({
      from: REMITENTE.acceso,
      to: correo,
      subject: mail.subject,
      html: mail.html,
    });
    if (errEnvio) {
      console.error("[proyecto-aviso] Resend rechazó el envío", { proyectoId, error: errEnvio.message });
      return "error";
    }

    await registrarActividad(sb, {
      tipo: "cliente_detalles",
      titulo: `Se le avisó al cliente por correo que ya creamos “${p.titulo}” y puede agregar sus detalles`,
      actor: opciones.actor ?? null,
      proyecto_id: proyectoId,
      meta: { aviso_detalles: true, reenvio: Boolean(opciones.forzar) },
    });
    return "enviado";
  } catch (e) {
    console.error("[proyecto-aviso]", e);
    return "error";
  }
}

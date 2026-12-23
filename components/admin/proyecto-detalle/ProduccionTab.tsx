"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, FileAudio, Send, Check, Loader2, UserPlus, Mic } from "lucide-react";
import type { ProyectoDetalle, RenderJobResumen, RenderInventarioItem } from "@/lib/erp-data";
import { toast } from "@/lib/toast";
import { MusicosProyecto } from "./MusicosProyecto";
import { PortalMusicos } from "./PortalMusicos";
import { CorreccionesMusico } from "./CorreccionesMusico";
import { MandarPrevioMusico } from "./MandarPrevioMusico";
import type { MusicoLite } from "@/lib/render-jobs";
import { EdicionProyecto } from "./EdicionProyecto";

const TIPO_LABEL: Record<string, string> = { previo: "Previo", entregables: "Entregables", stems: "Stems", musico: "Previo p/ músico" };
const ESTADO_COLOR: Record<string, string> = {
  pendiente: "bg-white/8 text-white/50", procesando: "bg-amber-500/15 text-amber-300",
  listo: "bg-green-500/15 text-green-300", error: "bg-red-500/15 text-red-300",
};

/**
 * Los renders de este proyecto y el estado de lo que mandaron los músicos.
 *
 * Pedir un render nuevo sigue siendo cosa de REAPER. Lo único que sí se decide
 * aquí es COMPARTIR uno ya terminado con el cliente: la casilla de avisar viene
 * desmarcada al lanzarlo, así que sin este botón un previo que salió sin marcar
 * se quedaría interno para siempre y habría que volver a renderizarlo.
 */
export function ProduccionTab({ proyecto, miId, musicos }: {
  proyecto: ProyectoDetalle;
  miId?: string | null;
  musicos: MusicoLite[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  /** Qué previo se está reenviando. */
  const [mandando, setMandando] = useState<RenderJobResumen | null>(null);

  // A quién se le mandó ya CADA archivo de Drive, para poder avisar "ya lo tiene"
  // antes de que le pique. La llave es el id del archivo, no el del trabajo:
  // un reenvío es una fila distinta apuntando al mismo mp3.
  const yaLoTienen = new Map<string, Map<string, string>>();
  for (const r of proyecto.renderJobs) {
    const archivo = r.drive_urls?.[0]?.id;
    if (!archivo || !r.musico_id) continue;
    const porMusico = yaLoTienen.get(archivo) ?? new Map<string, string>();
    if (!porMusico.has(r.musico_id)) porMusico.set(r.musico_id, r.created_at);
    yaLoTienen.set(archivo, porMusico);
  }
  const sinRenders = !proyecto.renderJobs.length && !proyecto.renderInventario.length;

  const compartir = async (r: RenderJobResumen) => {
    const que = (TIPO_LABEL[r.tipo] ?? r.tipo).toLowerCase();
    // Se pregunta porque no hay marcha atrás: le llega el correo y le queda el
    // archivo en su cuenta. Apagar el booleano después no deshace nada de eso.
    if (!confirm(`¿Compartir este ${que} con el cliente? Le llega un correo y le queda en su cuenta.`)) return;
    setBusy(r.id);
    try {
      const res = await fetch("/api/admin/render", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: r.id }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast(`⚠️ ${d.error || "No se pudo compartir"}`); return; }
      toast(d.avisado ? `✓ Compartido — se le avisó a ${d.avisado}` : `✓ Compartido${d.omitido ? ` (sin correo: ${d.omitido})` : ""}`);
      router.refresh();
    } catch {
      toast("⚠️ No se pudo compartir");
    } finally {
      setBusy(null);
    }
  };

  /** Stems ya hechos → de trabajo: el cliente los ve para grabar aunque deba. */
  const liberarTrabajo = async (r: RenderJobResumen) => {
    const aviso = r.avisado_en ? "" : " Le llega un correo.";
    if (!confirm(`¿Darle estos stems al cliente para que grabe? Los verá en su cuenta aunque deba saldo.${aviso}`)) return;
    setBusy(r.id);
    try {
      const res = await fetch("/api/admin/render", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: r.id, trabajo: true }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast(`⚠️ ${d.error || "No se pudieron liberar"}`); return; }
      toast(d.avisado ? `✓ Ya los ve — se le avisó a ${d.avisado}` : "✓ Ya los ve en su cuenta");
      router.refresh();
    } catch {
      toast("⚠️ No se pudieron liberar");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      {sinRenders && (
        <p className="text-sm text-white/30">Sin renders todavía — se generan desde REAPER (reaper-sync).</p>
      )}

      <EdicionProyecto proyectoId={proyecto.id} miId={miId ?? null} />

      <PortalMusicos proyectoId={proyecto.id} />

      <CorreccionesMusico proyectoId={proyecto.id} />

      <MusicosProyecto proyectoId={proyecto.id} />

      {proyecto.renderJobs.length > 0 && (
        <div>
          <p className="text-[11px] text-white/35 uppercase tracking-wider mb-2">Renders</p>
          <div className="space-y-1.5">
            {proyecto.renderJobs.map((r) => {
              const enDrive = r.drive_urls?.[0]?.url ?? null;
              // Un render con músico va PARA él, por enlace privado; no es algo
              // que se le comparta al cliente desde aquí. El previo que el músico
              // sube y aprobamos también trae músico, y ya nace compartido.
              const paraMusico = Boolean(r.musico_id);
              const compartible = r.estado === "listo" && !r.compartir && !paraMusico && Boolean(enDrive);
              // Sólo los previos de músico: son los que llevan bpm y tonalidad en
              // el nombre del archivo, que es lo que necesita quien graba encima.
              const reenviable = r.tipo === "musico" && r.estado === "listo" && Boolean(enDrive);
              const deTrabajo = r.tipo === "stems" && r.opciones?.trabajo === true;
              const liberable = r.tipo === "stems" && !deTrabajo && r.estado === "listo" && !paraMusico && Boolean(enDrive);
              return (
                <div key={r.id} className="flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-white/[0.03] px-3 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileAudio size={14} className="text-white/30 shrink-0" />
                    <span className="text-sm text-white/75">{TIPO_LABEL[r.tipo] ?? r.tipo}</span>
                    <span className="text-xs text-white/30">{new Date(r.created_at).toLocaleDateString("es-MX", { day: "2-digit", month: "short" })}</span>
                    {/* A quién fue. Sin esto, dos previos de músico del mismo día
                        son indistinguibles y hay que abrir la base para saberlo. */}
                    {r.musico_nombre && (
                      <span className="text-xs text-white/45 truncate">→ {r.musico_nombre}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {r.compartir ? (
                      <span className="flex items-center gap-1 text-[11px] text-green-300/70" title={r.avisado_en ? `Se le avisó el ${new Date(r.avisado_en).toLocaleDateString("es-MX")}` : "Lo ve en su cuenta, sin correo"}>
                        <Check size={11} /> Con el cliente
                      </span>
                    ) : compartible ? (
                      <button
                        onClick={() => compartir(r)}
                        disabled={busy === r.id}
                        title="Compartirlo con el cliente y avisarle por correo"
                        className="flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-white/8 text-white/60 hover:bg-lgb-red/20 hover:text-white transition-colors disabled:opacity-50"
                      >
                        {busy === r.id ? <Loader2 size={11} className="animate-spin" /> : <Send size={11} />} Compartir
                      </button>
                    ) : r.estado === "listo" && !paraMusico ? (
                      <span className="text-[11px] text-white/25" title="No llegó a subirse a Drive">Solo interno</span>
                    ) : null}
                    {deTrabajo && (
                      <span className="flex items-center gap-1 text-[11px] text-white/45" title="El cliente los ve aunque deba saldo">
                        <Mic size={11} /> Para grabar
                      </span>
                    )}
                    {liberable && (
                      <button
                        onClick={() => liberarTrabajo(r)}
                        disabled={busy === r.id}
                        title="Son para que el cliente grabe encima: los verá aunque deba saldo"
                        className="flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-white/8 text-white/60 hover:bg-lgb-red/20 hover:text-white transition-colors disabled:opacity-50"
                      >
                        {busy === r.id ? <Loader2 size={11} className="animate-spin" /> : <Mic size={11} />} Para grabar
                      </button>
                    )}
                    {reenviable && (
                      <button
                        onClick={() => setMandando(r)}
                        title="Mandarle este mismo archivo a otro músico de la producción, sin volver a renderizar"
                        className="flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-white/8 text-white/60 hover:bg-lgb-red/20 hover:text-white transition-colors"
                      >
                        <UserPlus size={11} /> Mandar a otro
                      </button>
                    )}
                    <span className={`text-[11px] px-2 py-0.5 rounded-full ${ESTADO_COLOR[r.estado] ?? "bg-white/8 text-white/50"}`}>{r.estado}</span>
                    {enDrive && (
                      <a href={enDrive} target="_blank" rel="noopener noreferrer" className="text-white/40 hover:text-white"><ExternalLink size={13} /></a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <InventarioResumen inventario={proyecto.renderInventario} />

      {mandando && (
        <MandarPrevioMusico
          job={mandando}
          proyectoId={proyecto.id}
          musicos={musicos}
          yaLoTienen={yaLoTienen.get(mandando.drive_urls?.[0]?.id ?? "") ?? new Map()}
          onCerrar={() => setMandando(null)}
        />
      )}
    </div>
  );
}

/**
 * Qué vio el script local en la carpeta de disco.
 *
 * Antes esto decía "N pista(s) escaneada(s)" contando FILAS del inventario, que
 * son una por carpeta (el proyecto, o cada canción de un EP) — nunca pistas. Y
 * daba igual, porque la consulta pedía columnas inexistentes y la lista llegaba
 * siempre vacía, así que el renglón no se mostraba jamás.
 */
function InventarioResumen({ inventario }: { inventario: RenderInventarioItem[] }) {
  if (!inventario.length) return null;

  const conError = inventario.filter((i) => i.error);
  const rpps = inventario.reduce((a, i) => a + (i.proyectos?.length ?? 0), 0);
  const pistas = inventario.reduce(
    (a, i) => a + (i.proyectos ?? []).reduce((b, p) => b + (p.pistas?.length ?? 0), 0),
    0,
  );
  // El más reciente de todos: en un EP hay una fila por canción y cada una se
  // escanea cuando le toca.
  const ultimo = inventario
    .map((i) => i.escaneado_en)
    .filter(Boolean)
    .sort()
    .at(-1);

  return (
    <div className="text-xs text-white/30 space-y-0.5">
      {rpps > 0 && (
        <p>
          En el disco: {rpps} proyecto(s) de REAPER, {pistas} pista(s)
          {ultimo && <> · escaneado {new Date(ultimo).toLocaleString("es-MX", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</>}
        </p>
      )}
      {conError.map((i) => (
        <p key={i.clave} className="text-amber-300/60">⚠ {i.error}</p>
      ))}
    </div>
  );
}

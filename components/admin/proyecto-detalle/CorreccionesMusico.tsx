"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Send, Wrench } from "lucide-react";
import { toast } from "@/lib/toast";
import { formatoMinuto, type ComentarioPrevio } from "@/lib/previo-comentarios";
import { tituloDeRonda, MAX_TEXTO_CORRECCION, type AvanceCorreccion } from "@/lib/musico-correccion";

export interface OpcionCorreccion {
  asignacionId: string;
  musico: string;
  instrumento: string;
  cancion: string | null;
  deQuien: string[];
  pistas: string[];
  portal: boolean;
  correo: boolean;
  correccion: null | {
    id: string; ronda: number; texto: string; huecos: number[];
    fechaLimite: string | null; intento: number; avance: AvanceCorreccion;
  };
}

const AVANCE: Record<AvanceCorreccion, { texto: string; clase: string }> = {
  pedida: { texto: "Esperando su toma", clase: "text-amber-300 border-amber-500/25 bg-amber-500/10" },
  recibida: { texto: "Recibida · falta entrar a REAPER", clase: "text-blue-300 border-blue-400/25 bg-blue-400/10" },
  en_reaper: { texto: "Ya está en REAPER", clase: "text-green-300 border-green-500/25 bg-green-500/10" },
};

/**
 * Pedirle cambios a un músico externo y decidir sobre lo que manda.
 *
 * Vive en Producción y también dentro de la tarea del cambio (`tareaId`), donde
 * el texto arranca con lo que escribió el cliente.
 */
export function CorreccionesMusico({ proyectoId, tareaId }: { proyectoId: string; tareaId?: string }) {
  const router = useRouter();
  const [opciones, setOpciones] = useState<OpcionCorreccion[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [huecos, setHuecos] = useState<number[]>([]);
  const [fecha, setFecha] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const r = await fetch(`/api/admin/musico-correcciones?proyecto_id=${proyectoId}`, { cache: "no-store" });
      if (!r.ok) return;
      const d = await r.json();
      setOpciones(d.opciones ?? []);
      setAviso(d.aviso ?? null);
    } catch { /* sin conexión: la sección simplemente no sale */ }
  }, [proyectoId]);

  useEffect(() => { void Promise.resolve().then(cargar); }, [cargar]);

  const abrir = async (o: OpcionCorreccion) => {
    setAbierta(o.asignacionId);
    setHuecos(o.correccion?.huecos ?? []);
    setFecha(o.correccion?.fechaLimite ?? "");
    setTexto(o.correccion?.texto ?? "");
    if (o.correccion || !tareaId) return;
    try {
      const r = await fetch(`/api/admin/previo-comentarios?tarea_id=${encodeURIComponent(tareaId)}`, { cache: "no-store" });
      const lista = ((await r.json()).comentarios ?? []) as ComentarioPrevio[];
      const pedido = lista
        .map((c) => (c.segundo === null ? c.texto : `Minuto ${formatoMinuto(c.segundo)}: ${c.texto}`))
        .join("\n");
      // Sólo si todavía no ha escrito nada.
      setTexto((t) => t || pedido.slice(0, MAX_TEXTO_CORRECCION));
    } catch { /* se escribe a mano */ }
  };

  const enviar = async (o: OpcionCorreccion) => {
    setOcupado(true);
    try {
      const r = await fetch("/api/admin/musico-correcciones", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ asignacion_id: o.asignacionId, tarea_id: tareaId, texto, huecos, fecha }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(`⚠️ ${d.error || "No se pudo"}`); return; }
      toast(d.avisado
        ? `✓ Pedida — se le avisó a ${d.avisado}`
        : "✓ Pedida y ya está en su portal, pero no salió el correo: avísale tú");
      setAbierta(null);
      await cargar();
      router.refresh();
    } catch { toast("⚠️ Sin conexión, no se envió"); }
    finally { setOcupado(false); }
  };

  const cerrar = async (o: OpcionCorreccion, accion: "aprobar" | "cancelar") => {
    if (accion === "cancelar" && !window.confirm(`¿Cancelar la corrección de ${o.musico}? La tarea se queda en el tablero.`)) return;
    setOcupado(true);
    try {
      const r = await fetch("/api/admin/musico-correcciones", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: o.correccion!.id, accion }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(`⚠️ ${d.error || "No se pudo"}`); return; }
      toast(accion === "aprobar" ? "✓ Aprobada. Ya puedes mandar el previo nuevo al cliente" : "Corrección cancelada");
      await cargar();
      router.refresh();
    } catch { toast("⚠️ Sin conexión, no se guardó"); }
    finally { setOcupado(false); }
  };

  if (aviso) return <p className="text-xs text-amber-300/80 mb-4">{aviso}</p>;
  if (!opciones.length) return null;

  const boton = "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs disabled:opacity-40 cursor-pointer";

  return (
    <section aria-label="Correcciones a músicos" className="mb-4">
      <p className="text-[11px] text-white/35 uppercase tracking-wider mb-2">Correcciones a músicos</p>
      <div className="space-y-1.5">
        {opciones.map((o) => (
          <div key={o.asignacionId} className="rounded-lg border border-white/8 bg-white/[0.03] px-3 py-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
              <span className="text-sm text-white/75 basis-full min-w-0 break-words">
                {o.musico}
                <span className="text-white/35">
                  {" · "}{o.instrumento}
                  {o.cancion && ` · ${o.cancion}`}
                  {o.deQuien.length > 0 && ` · graba a ${o.deQuien.join(" y ")}`}
                </span>
              </span>
              {o.correccion && (
                <span className={`text-[11px] rounded-full border px-2 py-0.5 ${AVANCE[o.correccion.avance].clase}`}>
                  {tituloDeRonda(o.correccion.ronda)} · {AVANCE[o.correccion.avance].texto}
                </span>
              )}
              {!o.portal && <span className="text-[11px] text-amber-300/70">Sin portal</span>}
              {o.portal && abierta !== o.asignacionId && (
                <>
                  {o.correccion && o.correccion.avance !== "pedida" && (
                    <button type="button" onClick={() => cerrar(o, "aprobar")} disabled={ocupado}
                      className={`${boton} bg-green-600 text-white hover:bg-green-700`}>
                      <Check size={12} /> Aprobar
                    </button>
                  )}
                  <button type="button" onClick={() => abrir(o)} disabled={ocupado}
                    className={`${boton} border border-white/12 text-white/70 hover:text-white`}>
                    <Wrench size={12} />
                    {!o.correccion ? "Pedir corrección" : o.correccion.avance === "pedida" ? "Editar y reenviar" : "Pedir otra vez"}
                  </button>
                </>
              )}
              {o.correccion && abierta !== o.asignacionId && (
                <button type="button" onClick={() => cerrar(o, "cancelar")} disabled={ocupado}
                  className="text-[11px] text-white/30 hover:text-red-300 cursor-pointer">
                  Cancelar
                </button>
              )}
            </div>

            {o.correccion && abierta !== o.asignacionId && (
              <p className="text-xs text-white/45 mt-1 whitespace-pre-line break-words">{o.correccion.texto}</p>
            )}

            {abierta === o.asignacionId && (
              <div className="mt-2 space-y-2">
                <label className="block text-[11px] text-white/45">
                  Qué cambiar (lo lee el músico: sin datos del cliente)
                  <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3}
                    maxLength={MAX_TEXTO_CORRECCION} autoFocus
                    placeholder="Del 1:10 a 1:25 el remate va más corto…"
                    className="mt-1 w-full rounded-lg bg-black/30 border border-white/10 px-2.5 py-2 text-sm text-white outline-none focus:border-lgb-red" />
                </label>
                {o.pistas.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Qué pistas">
                    {o.pistas.map((p, i) => (
                      <button key={p} type="button" aria-pressed={huecos.includes(i)}
                        onClick={() => setHuecos((h) => (h.includes(i) ? h.filter((x) => x !== i) : [...h, i]))}
                        className={`${boton} border ${huecos.includes(i)
                          ? "border-lgb-red bg-lgb-red/20 text-white"
                          : "border-white/12 text-white/55"}`}>
                        {p}
                      </button>
                    ))}
                    <span className="text-[11px] text-white/30">{huecos.length ? "" : "cualquiera"}</span>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <label className="text-[11px] text-white/45">
                    Para el{" "}
                    <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)}
                      className="rounded-lg bg-black/30 border border-white/10 px-2 py-1 text-xs text-white" />
                  </label>
                  <span className="flex-1" />
                  <button type="button" onClick={() => setAbierta(null)} className="text-xs text-white/40 cursor-pointer">
                    No enviar
                  </button>
                  <button type="button" onClick={() => enviar(o)} disabled={ocupado || !texto.trim()}
                    className={`${boton} bg-lgb-red text-white hover:bg-red-700`}>
                    {ocupado ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />} Enviar al músico
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

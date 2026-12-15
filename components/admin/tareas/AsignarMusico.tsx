"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { UserPlus, X, Loader2, Check, Mail, MailX } from "lucide-react";
import { toast } from "@/lib/toast";
import { inp, lblS } from "./estilos";

export type MusicoLite = { id: string; nombre: string; instrumentos: string[] };

export type Asignacion = {
  id: string;
  musico_id: string;
  tarea_id: string | null;
  instrumento: string;
  nota: string | null;
  estado: string;
  musicos: { nombre: string; email: string | null; portal_activo?: boolean | null } | null;
};

/** Contratado en la venta de este proyecto, con lo que va a tocar ahí. */
export type DeVenta = { id: string; nombre: string; instrumento: string; tienePortal: boolean };

export const ESTADO_LABEL: Record<string, string> = {
  pendiente: "esperando su grabación",
  entregado: "ya mandó su pista",
  aceptado: "listo",
};
/** El estado como píldora: a 10px y sin fondo se perdía junto al nombre. */
export const PILDORA = "text-[11px] leading-none rounded-full px-2 py-1 shrink-0 whitespace-nowrap";
export const ESTADO_COLOR: Record<string, string> = {
  pendiente: "bg-white/5 text-white/50",
  entregado: "bg-green-500/10 text-green-300",
  aceptado: "bg-green-500/10 text-green-300",
};

/**
 * Las asignaciones de TODO el proyecto y quién se contrató en su venta.
 *
 * Una sola carga por ventana: en un tema de EP cada subtarea "Grabar X" pinta a
 * sus músicos, y pedirlo por subtarea eran doce llamadas para lo mismo.
 * Sin `proyectoId` no pide nada (la ventana del tablero no trae proyecto).
 */
export function useAsignaciones(proyectoId: string | null) {
  const [asignaciones, setAsignaciones] = useState<Asignacion[]>([]);
  /**
   * Quién se contrató para este proyecto, según su venta.
   *
   * El catálogo no puede decir quién toca el tololoche —hay dos registrados, y
   * dos trombones—, pero la venta sí: ahí quedó a quién se le va a pagar y por
   * qué instrumento. Se preselecciona de ahí en vez de adivinar.
   */
  const [deVenta, setDeVenta] = useState<DeVenta[]>([]);

  const recargar = useCallback(async () => {
    if (!proyectoId) return;
    try {
      const r = await fetch(`/api/admin/musico-asignaciones?proyecto_id=${proyectoId}`, { cache: "no-store" });
      if (!r.ok) return;
      const d = await r.json();
      setAsignaciones(d.asignaciones ?? []);
    } catch { /* la ventana sigue sirviendo sin esto */ }
  }, [proyectoId]);

  useEffect(() => { void recargar(); }, [recargar]);

  useEffect(() => {
    if (!proyectoId) return;
    let vivo = true;
    fetch(`/api/admin/musicos-de-venta?proyecto_id=${proyectoId}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { musicos: [] }))
      // Todos los contratados, con o sin portal: sin portal sólo queda anotado quién graba.
      .then((d) => { if (vivo) setDeVenta(d.musicos ?? []); })
      .catch(() => { /* se sigue con el catálogo completo */ });
    return () => { vivo = false; };
  }, [proyectoId]);

  return { asignaciones, deVenta, recargar };
}

/** Quitarle a un músico lo que le tocaba. Pregunta antes; true si se quitó. */
export async function quitarAsignacion(a: Asignacion): Promise<boolean> {
  if (!confirm(`¿Quitarle ${a.instrumento} a ${a.musicos?.nombre ?? "ese músico"}?`)) return false;
  try {
    const r = await fetch(`/api/admin/musico-asignaciones?id=${a.id}`, { method: "DELETE" });
    if (!r.ok) { toast("⚠️ No se pudo quitar"); return false; }
    return true;
  } catch {
    toast("⚠️ No se pudo quitar");
    return false;
  }
}

/**
 * Cómo va ese músico. Sin portal no puede grabar ahí: "esperando su
 * grabación" engañaba, así que se dice tal cual.
 */
export function EstadoAsignacion({ a, corto }: { a: Asignacion; corto?: boolean }) {
  if (a.musicos?.portal_activo === false) {
    return <span className={`${PILDORA} bg-amber-400/10 text-amber-300`}>Sin portal</span>;
  }
  const label = corto && a.estado === "pendiente" ? "por grabar" : ESTADO_LABEL[a.estado] ?? a.estado;
  return <span className={`${PILDORA} ${ESTADO_COLOR[a.estado] ?? "bg-white/5 text-white/50"}`}>{label}</span>;
}

/** Un músico asignado: nombre, instrumento, cómo va, si tiene correo, y quitar. */
export function AsignacionFila({ a, busy, onQuitar }: { a: Asignacion; busy: boolean; onQuitar: (a: Asignacion) => void }) {
  return (
    <div className="flex items-center gap-2 rounded-lg bg-white/[0.03] border border-white/8 px-2.5 py-2">
      <UserPlus size={13} className="text-lgb-red shrink-0" />
      <span className="text-sm min-w-0 flex-1 truncate">
        {a.musicos?.nombre ?? "—"}
        <span className="text-white/35"> · {a.instrumento}</span>
      </span>
      <EstadoAsignacion a={a} />
      {a.musicos?.email
        ? <Mail size={11} className="text-white/25 shrink-0" aria-label="Tiene correo" />
        : <MailX size={11} className="text-amber-300/70 shrink-0" aria-label="Sin correo: no se le puede avisar" />}
      <button onClick={() => onQuitar(a)} disabled={busy} aria-label={`Quitar a ${a.musicos?.nombre ?? "este músico"}`}
        className="text-white/25 hover:text-red-300 shrink-0 cursor-pointer"><X size={13} /></button>
    </div>
  );
}

/**
 * Asignarle esta tarea a un músico externo.
 *
 * Es la única forma que hay de decirle a alguien de fuera qué le toca grabar:
 * antes de esto, ningún renglón de la base ligaba un músico con un proyecto
 * (los responsables de tarea apuntan todos a `equipo`, que es el equipo interno).
 *
 * El instrumento se guarda EN LA ASIGNACIÓN, no se hereda del catálogo del
 * músico: ahí hay dos tololoches y dos trombones registrados, así que heredarlo
 * sería ambiguo. Se precarga, en este orden:
 *   1. Lo que dice la VENTA de este proyecto (`pagos_musico`), que es donde
 *      quedó a quién se contrató y por qué instrumento.
 *   2. El título de la tarea ("Grabar Charchetas" → "Charchetas").
 */
export function AsignarMusico({ proyectoId, tareaId, tituloTarea, musicos }: {
  proyectoId: string;
  tareaId: string;
  tituloTarea: string;
  musicos: MusicoLite[];
}) {
  const router = useRouter();
  const { asignaciones: todas, deVenta, recargar } = useAsignaciones(proyectoId);
  const asignaciones = todas.filter((a) => a.tarea_id === tareaId);
  const [abierto, setAbierto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [musicoId, setMusicoId] = useState("");
  const [instrumento, setInstrumento] = useState(() => tituloTarea.replace(/^grabar\s+/i, "").trim());
  const [nota, setNota] = useState("");
  const [avisar, setAvisar] = useState(true);

  // Contratado en la venta pero sin portal: se anota en la tarea, sin correo.
  const sinPortal = !!musicoId && deVenta.some((x) => x.id === musicoId && !x.tienePortal);

  const asignar = async () => {
    if (!musicoId) { toast("⚠️ Elige a quién"); return; }
    setBusy(true);
    try {
      const r = await fetch("/api/admin/musico-asignaciones", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ musico_id: musicoId, proyecto_id: proyectoId, tarea_id: tareaId, instrumento, nota, avisar: avisar && !sinPortal }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(`⚠️ ${d.error || "No se pudo asignar"}`); return; }
      // A Charly lo graba Diego: la API lo agrega solo y aquí se dice.
      const conGrabador = d.grabador ? ` · lo graba ${d.grabador}` : "";
      toast((d.sinPortal ? "✓ Anotado en la tarea (sin portal: no lo ve en línea)"
        : d.avisado ? `✓ Asignado — le llegó el enlace a ${d.avisado}` : "✓ Asignado (sin correo)") + conGrabador);
      setAbierto(false); setMusicoId(""); setNota("");
      await recargar();
      router.refresh();
    } finally { setBusy(false); }
  };

  const quitar = async (a: Asignacion) => {
    setBusy(true);
    try {
      if (!(await quitarAsignacion(a))) return;
      await recargar();
      router.refresh();
    } finally { setBusy(false); }
  };

  return (
    <div className="mt-4">
      <p className="text-[11px] font-medium text-white/45 uppercase tracking-wider mb-2">Músico externo</p>

      {asignaciones.length > 0 && (
        <div className="space-y-1.5 mb-2">
          {asignaciones.map((a) => <AsignacionFila key={a.id} a={a} busy={busy} onQuitar={quitar} />)}
        </div>
      )}

      {!abierto ? (
        musicos.length === 0 && deVenta.length === 0 ? (
          <p className="text-[11px] text-white/25">
            Nadie tiene el portal prendido todavía. Se activa por músico en Ajustes → Músicos.
          </p>
        ) : (
          <button onClick={() => setAbierto(true)}
            className="flex items-center gap-1.5 text-sm text-white/50 hover:text-white transition-colors cursor-pointer">
            <UserPlus size={14} /> Asignar a un músico
          </button>
        )
      ) : (
        <div className="rounded-xl border border-white/10 p-3 space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={lblS}>Quién graba</label>
              <select
                value={musicoId}
                onChange={(e) => {
                  setMusicoId(e.target.value);
                  // Lo que dice la venta manda sobre el catálogo; si no está
                  // ahí, se deja lo que ya venía del título de la tarea.
                  const v = deVenta.find((x) => x.id === e.target.value);
                  if (v?.instrumento) setInstrumento(v.instrumento);
                }}
                className={inp}
              >
                <option value="" className="bg-lgb-dark">— elige —</option>
                {deVenta.length > 0 && (
                  <optgroup label="Contratados en esta venta" className="bg-lgb-dark">
                    {deVenta.map((m) => (
                      <option key={m.id} value={m.id} className="bg-lgb-dark">
                        {m.nombre}{m.instrumento ? ` — ${m.instrumento}` : ""}{m.tienePortal ? "" : " (sin portal)"}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label={deVenta.length ? "Todos los que tienen portal" : ""} className="bg-lgb-dark">
                  {musicos
                    .filter((m) => !deVenta.some((x) => x.id === m.id))
                    .map((m) => (
                      <option key={m.id} value={m.id} className="bg-lgb-dark">
                        {m.nombre}{m.instrumentos.length ? ` — ${m.instrumentos.join(", ")}` : ""}
                      </option>
                    ))}
                </optgroup>
              </select>
            </div>
            <div>
              <label className={lblS}>Qué toca <span className="text-white/25">(en esta canción)</span></label>
              <input value={instrumento} onChange={(e) => setInstrumento(e.target.value)} placeholder="Charchetas" className={inp} />
            </div>
          </div>

          <div>
            <label className={lblS}>Indicaciones <span className="text-white/25">(lo único que va a leer)</span></label>
            <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2}
              placeholder="Entra en el segundo coro, deja aire en los versos…" className={inp} />
          </div>

          {sinPortal ? (
            <p className="text-[11px] text-amber-300/70">
              No tiene portal: queda anotado que él graba esta tarea, pero no le llega correo ni lo ve en línea.
            </p>
          ) : (
            <label className="flex items-center gap-2 text-xs text-white/50 cursor-pointer">
              <input type="checkbox" checked={avisar} onChange={(e) => setAvisar(e.target.checked)} className="accent-lgb-red" />
              Mandarle el enlace por correo ahora
            </label>
          )}

          <div className="flex gap-2">
            <button onClick={asignar} disabled={busy || !musicoId || !instrumento.trim()}
              className="flex items-center gap-1.5 bg-lgb-red text-white px-3 py-1.5 rounded-lg text-sm hover:bg-red-700 disabled:opacity-40 cursor-pointer">
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Asignar
            </button>
            <button onClick={() => setAbierto(false)} className="text-white/50 hover:text-white text-sm px-2 cursor-pointer">Cancelar</button>
          </div>

          <p className="text-white/25 text-[11px]">
            Solo va a ver el nombre de la canción, su instrumento y estas indicaciones — nunca al cliente ni montos.
          </p>
        </div>
      )}
    </div>
  );
}

"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Plus, X } from "lucide-react";
import { toast } from "@/lib/toast";
import { asignadosA, asignacionesSueltas, mismoInstrumento, otrosTemasCon, type TemaConPasos } from "@/lib/instrumento-grabar";
import { inp, lblS } from "./estilos";
import {
  AsignacionFila, EstadoAsignacion, quitarAsignacion,
  type Asignacion, type DeVenta, type MusicoLite, type useAsignaciones,
} from "./AsignarMusico";

type Datos = ReturnType<typeof useAsignaciones>;

/**
 * El músico de una subtarea "Grabar X" de un tema de EP/álbum.
 *
 * En un proyecto normal "Grabar Trombón" es una tarea y su ventana dice quién
 * la graba. En un EP es una subtarea de cada tema, y lo único que había era el
 * responsable del EQUIPO (Eliud), así que el EP de Alfred no decía en ningún
 * lado que el trombón era de Diego y de Charly. Aquí se ve y se asigna en su
 * renglón, con los mismos músicos de Ajustes → Músicos.
 *
 * La asignación se cuelga del TEMA con su instrumento —igual que siempre—; así
 * la siguen entendiendo el portal, la subida que palomea esta subtarea y la
 * pregunta del pago. Nada de eso cambia.
 */
export function MusicoDeSubtarea({ proyectoId, temaId, instrumento, musicos, temas, datos }: {
  proyectoId: string;
  temaId: string;
  /** "Trombón", de "Grabar Trombón". */
  instrumento: string;
  /** Los que tienen portal (Ajustes → Músicos). */
  musicos: MusicoLite[];
  /** Todos los temas del disco, para "también en los otros temas". */
  temas: readonly TemaConPasos[];
  datos: Datos;
}) {
  const router = useRouter();
  const { asignaciones, deVenta, recargar } = datos;
  const suyos = asignadosA(asignaciones, temaId, instrumento);
  const [abierto, setAbierto] = useState(false);
  const [busy, setBusy] = useState(false);

  const quitar = async (a: Asignacion) => {
    setBusy(true);
    try {
      if (!(await quitarAsignacion(a))) return;
      await recargar();
      router.refresh();
    } finally { setBusy(false); }
  };

  return (
    // Alineado con el título de la subtarea: los seis puntitos + la palomita.
    <div className="pl-[2.35rem] pr-1 pb-1">
      <div className="flex flex-wrap items-center gap-1.5">
        {suyos.map((a) => (
          <span key={a.id} className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] pl-2.5 pr-1 py-0.5 max-w-full">
            <span className="text-xs text-white/80 truncate">{a.musicos?.nombre ?? "—"}</span>
            <EstadoAsignacion a={a} corto />
            <button onClick={() => quitar(a)} disabled={busy} aria-label={`Quitarle ${instrumento} a ${a.musicos?.nombre ?? "este músico"}`}
              className="text-white/30 hover:text-red-300 p-0.5 shrink-0 cursor-pointer disabled:opacity-40"><X size={12} /></button>
          </span>
        ))}
        {!abierto && (
          <button onClick={() => setAbierto(true)}
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-white/15 px-2.5 py-1 text-[11px] leading-none text-white/45 hover:text-white hover:border-white/30 transition-colors cursor-pointer">
            <Plus size={11} /> {suyos.length ? "Otro músico" : "Músico"}
          </button>
        )}
      </div>

      {abierto && (
        <FormularioMusico
          proyectoId={proyectoId} temaId={temaId} instrumento={instrumento}
          musicos={musicos} deVenta={deVenta} asignaciones={asignaciones} temas={temas}
          onCerrar={() => setAbierto(false)}
          onListo={async () => { setAbierto(false); await recargar(); router.refresh(); }}
        />
      )}
    </div>
  );
}

type Opcion = { id: string; nombre: string; detalle: string; tienePortal: boolean; yaEnTema: string | null };

/**
 * A quién se le puede dar este instrumento, en grupos: primero quien la venta
 * contrató PARA ese instrumento, luego quien lo toca según el catálogo, y al
 * final el resto (alguien puede tocar algo que no tiene anotado).
 *
 * Quien ya lo graba en este tema no sale; quien ya está en el tema por OTRO
 * instrumento sale apagado: la base no deja dos asignaciones del mismo músico
 * en el mismo tema.
 */
function opcionesPara(instrumento: string, temaId: string, musicos: MusicoLite[], deVenta: DeVenta[], asignaciones: Asignacion[]) {
  const enTema = (id: string) => asignaciones.find((a) => a.tarea_id === temaId && a.musico_id === id) ?? null;
  const vistos = new Set<string>();
  const nueva = (id: string, nombre: string, detalle: string, tienePortal: boolean): Opcion | null => {
    const ya = enTema(id);
    if (vistos.has(id) || (ya && mismoInstrumento(ya.instrumento, instrumento))) return null;
    vistos.add(id);
    return { id, nombre, detalle, tienePortal, yaEnTema: ya?.instrumento ?? null };
  };
  const limpias = (xs: (Opcion | null)[]) => xs.filter((x): x is Opcion => Boolean(x));

  const contratados = limpias(deVenta.filter((d) => mismoInstrumento(d.instrumento, instrumento))
    .map((d) => nueva(d.id, d.nombre, d.instrumento, d.tienePortal)));
  const loTocan = limpias(musicos.filter((m) => m.instrumentos.some((i) => mismoInstrumento(i, instrumento)))
    .map((m) => nueva(m.id, m.nombre, m.instrumentos.join(", "), true)));
  const otros = limpias([
    ...deVenta.map((d) => nueva(d.id, d.nombre, d.instrumento, d.tienePortal)),
    ...musicos.map((m) => nueva(m.id, m.nombre, m.instrumentos.join(", "), true)),
  ]);
  return { contratados, loTocan, otros };
}

function FormularioMusico({ proyectoId, temaId, instrumento, musicos, deVenta, asignaciones, temas, onCerrar, onListo }: {
  proyectoId: string; temaId: string; instrumento: string;
  musicos: MusicoLite[]; deVenta: DeVenta[]; asignaciones: Asignacion[];
  temas: readonly TemaConPasos[];
  onCerrar: () => void; onListo: () => Promise<void>;
}) {
  const grupos = opcionesPara(instrumento, temaId, musicos, deVenta, asignaciones);
  const todas = [...grupos.contratados, ...grupos.loTocan, ...grupos.otros];
  // Si la venta contrató a UNO solo para esto, es él; con dos (Diego y Charly) se elige.
  const [musicoId, setMusicoId] = useState(() => (grupos.contratados.length === 1 ? grupos.contratados[0].id : ""));
  const [nota, setNota] = useState("");
  const [enTodos, setEnTodos] = useState(true);
  // Ya tiene algo en este proyecto → ya le llegó el enlace; otro correo sería repetirlo.
  const yaTieneEnlace = (id: string) => asignaciones.some((a) => a.musico_id === id);
  const [avisar, setAvisar] = useState(() => !(musicoId && yaTieneEnlace(musicoId)));
  const [busy, setBusy] = useState(false);

  const elegido = todas.find((o) => o.id === musicoId) ?? null;
  const sinPortal = Boolean(elegido && !elegido.tienePortal);
  const otros = musicoId ? otrosTemasCon(temas, asignaciones, temaId, instrumento, musicoId) : [];

  const elegir = (id: string) => { setMusicoId(id); setAvisar(!yaTieneEnlace(id)); };

  const asignar = async () => {
    if (!elegido) { toast("⚠️ Elige a quién"); return; }
    setBusy(true);
    try {
      const r = await fetch("/api/admin/musico-asignaciones", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          musico_id: musicoId, proyecto_id: proyectoId, tarea_id: temaId, instrumento, nota,
          avisar: avisar && !sinPortal, en_todos_los_temas: enTodos && otros.length > 0,
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(`⚠️ ${d.error || "No se pudo asignar"}`); return; }
      const n = Array.isArray(d.temas) ? d.temas.length : 1;
      const donde = n > 1 ? ` en ${n} temas` : "";
      // A Charly lo graba Diego: la API lo agrega solo y aquí se dice.
      const conGrabador = d.grabador ? ` · lo graba ${d.grabador}` : "";
      toast((d.sinPortal ? `✓ ${elegido.nombre} graba ${instrumento}${donde} (sin portal: no lo ve en línea)`
        : d.avisado ? `✓ ${elegido.nombre} graba ${instrumento}${donde} — le llegó el enlace`
          : `✓ ${elegido.nombre} graba ${instrumento}${donde}`) + conGrabador);
      await onListo();
    } finally { setBusy(false); }
  };

  const opcion = (o: Opcion) => (
    <option key={o.id} value={o.id} disabled={Boolean(o.yaEnTema)} className="bg-lgb-dark">
      {o.nombre}{o.detalle ? ` — ${o.detalle}` : ""}{o.yaEnTema ? ` (ya va con ${o.yaEnTema})` : !o.tienePortal ? " (sin portal)" : ""}
    </option>
  );

  return (
    <div className="mt-1.5 mb-1 rounded-xl border border-white/10 bg-white/[0.02] p-2.5 space-y-2.5">
      <div>
        <label className={lblS}>Quién graba {instrumento} <span className="text-white/25">(en este tema)</span></label>
        {todas.length === 0 ? (
          <p className="text-[11px] text-white/40">
            No hay a quién darle esto: nadie de la venta ni con portal. Se activa por músico en Ajustes → Músicos.
          </p>
        ) : (
          <select value={musicoId} onChange={(e) => elegir(e.target.value)} className={inp}>
            <option value="" className="bg-lgb-dark">— elige —</option>
            {grupos.contratados.length > 0 && (
              <optgroup label={`Contratados para ${instrumento}`} className="bg-lgb-dark">{grupos.contratados.map(opcion)}</optgroup>
            )}
            {grupos.loTocan.length > 0 && (
              <optgroup label={`Tocan ${instrumento}`} className="bg-lgb-dark">{grupos.loTocan.map(opcion)}</optgroup>
            )}
            {grupos.otros.length > 0 && (
              <optgroup label="Otros músicos" className="bg-lgb-dark">{grupos.otros.map(opcion)}</optgroup>
            )}
          </select>
        )}
      </div>

      <div>
        <label className={lblS}>Indicaciones <span className="text-white/25">(lo único que va a leer)</span></label>
        <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2}
          placeholder="Entra en el segundo coro, deja aire en los versos…" className={inp} />
      </div>

      {otros.length > 0 && (
        <label className="flex items-start gap-2 text-xs text-white/60 cursor-pointer">
          <input type="checkbox" checked={enTodos} onChange={(e) => setEnTodos(e.target.checked)} className="accent-lgb-red mt-0.5" />
          <span>
            También en {otros.length === 1 ? "el otro tema" : `los otros ${otros.length} temas`} con {instrumento}
            <span className="block text-white/35 mt-0.5">{otros.map((t) => t.titulo).join(" · ")}</span>
          </span>
        </label>
      )}

      {sinPortal ? (
        <p className="text-[11px] text-amber-300/70">
          No tiene portal: queda anotado que él lo graba, pero no le llega correo ni lo ve en línea.
        </p>
      ) : musicoId ? (
        <label className="flex items-center gap-2 text-xs text-white/50 cursor-pointer">
          <input type="checkbox" checked={avisar} onChange={(e) => setAvisar(e.target.checked)} className="accent-lgb-red" />
          {yaTieneEnlace(musicoId) ? "Mandarle otra vez el enlace (ya tiene uno de este disco)" : "Mandarle el enlace por correo ahora"}
        </label>
      ) : null}

      <div className="flex gap-2">
        <button onClick={asignar} disabled={busy || !elegido}
          className="flex items-center gap-1.5 bg-lgb-red text-white px-3 py-1.5 rounded-lg text-sm hover:bg-red-700 disabled:opacity-40 cursor-pointer">
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Asignar
        </button>
        <button onClick={onCerrar} className="text-white/50 hover:text-white text-sm px-2 cursor-pointer">Cancelar</button>
      </div>
    </div>
  );
}

/**
 * Músicos del tema cuya subtarea "Grabar X" ya no existe (se renombró o se
 * borró). El portal se los sigue enseñando, así que aquí tampoco se esconden.
 */
export function MusicosSueltos({ temaId, titulosSubtareas, datos }: {
  temaId: string;
  titulosSubtareas: string[];
  datos: Datos;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const sueltos = asignacionesSueltas(datos.asignaciones, temaId, titulosSubtareas);
  if (!sueltos.length) return null;

  const quitar = async (a: Asignacion) => {
    setBusy(true);
    try {
      if (!(await quitarAsignacion(a))) return;
      await datos.recargar();
      router.refresh();
    } finally { setBusy(false); }
  };

  return (
    <div className="mt-4">
      <p className="text-[11px] font-medium text-white/45 uppercase tracking-wider mb-1">Músicos sin su subtarea</p>
      <p className="text-[11px] text-white/35 mb-2">
        Agrega la subtarea «Grabar {sueltos[0].instrumento}» y aparecen en su renglón.
      </p>
      <div className="space-y-1.5">
        {sueltos.map((a) => <AsignacionFila key={a.id} a={a} busy={busy} onQuitar={quitar} />)}
      </div>
    </div>
  );
}

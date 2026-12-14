"use client";
import { useState } from "react";
import { Check, ChevronDown, Loader2, Lock, Music2 } from "lucide-react";
import type { DetallesVista, Rechazo, UnidadVista } from "@/lib/detalles-cliente";
import { DetalleUnidad, cambiosDe, edicionDe, type Edicion } from "@/components/cuenta/DetalleUnidad";

/**
 * "Detalles de tu proyecto" en /cuenta/pedido/<id>.
 *
 * El cliente ve todo lo que sabemos de su producción y llena lo que falta
 * (tonalidad, BPM, compás y comentarios). Lo que el estudio ya definió se ve
 * bloqueado; en un EP/álbum cada canción lleva los suyos. Las reglas de quién
 * puede tocar qué viven en lib/detalles-cliente.ts y se vuelven a aplicar en el
 * servidor: aquí solo se pintan.
 */

type Ediciones = Record<string, Edicion>;

const CLAVE_PROYECTO = "proyecto";

const fechaLarga = (s: string) =>
  new Date(`${s}T12:00:00`).toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" });

const edicionesDe = (v: DetallesVista): Ediciones => ({
  [CLAVE_PROYECTO]: edicionDe(v.proyecto),
  ...Object.fromEntries(v.temas.map((t) => [t.id as string, edicionDe(t)])),
});

const NOMBRE_CAMPO: Record<string, string> = { tonalidad: "la tonalidad", bpm: "el BPM", compas: "el compás", notas: "los comentarios" };

/** Por qué no se guardó algo, en palabras del cliente. */
function explicarRechazos(rs: (Rechazo & { tema: string | null })[]): string {
  const partes = rs.map((r) => {
    const donde = r.tema ? ` de “${r.tema}”` : "";
    const que = NOMBRE_CAMPO[r.campo] ?? r.campo;
    if (r.motivo === "estudio") return `${que}${donde} ya lo definió el estudio`;
    if (r.motivo === "cerrado") return `${que}${donde} ya no se puede cambiar desde aquí`;
    return `${que}${donde} no es válido`;
  });
  const t = partes.join("; ");
  return `No se cambió: ${t}.`;
}

/** "Am · 128 BPM · 4/4" o "Faltan datos", para la cabecera de cada canción. */
function resumenDeCancion(t: UnidadVista): { texto: string; falta: boolean } {
  const v = (campo: string) => t.campos.find((c) => c.campo === campo)?.valor ?? null;
  const partes = [v("tonalidad"), v("bpm") !== null ? `${v("bpm")} BPM` : null, v("compas")].filter(Boolean);
  const falta = t.campos.some((c) => c.estado === "editable" && c.valor === null);
  return { texto: partes.length ? partes.join(" · ") : "Sin datos todavía", falta };
}

export function DetallesProyecto({ pedidoId, vista: inicial, tipoLabel }: {
  pedidoId: string;
  vista: DetallesVista;
  /** El nombre legible del tipo ("Beat personalizado", "EP"…): lo arma el servidor. */
  tipoLabel: string;
}) {
  const [vista, setVista] = useState(inicial);
  const [ediciones, setEdiciones] = useState<Ediciones>(() => edicionesDe(inicial));
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState<{ texto: string; error: boolean } | null>(null);

  const unidades: [string, UnidadVista][] = [[CLAVE_PROYECTO, vista.proyecto], ...vista.temas.map((t): [string, UnidadVista] => [t.id as string, t])];
  const cambiosProyecto = cambiosDe(vista.proyecto, ediciones[CLAVE_PROYECTO]);
  const cambiosTemas = vista.temas
    .map((t) => ({ id: t.id as string, ...cambiosDe(t, ediciones[t.id as string]) }))
    .filter((c) => Object.keys(c).length > 1);
  const hayCambios = Object.keys(cambiosProyecto).length > 0 || cambiosTemas.length > 0;

  const algoQueMostrar =
    vista.proyecto.campos.length > 0 || vista.temas.length > 0 || vista.proyecto.notasAbiertas || Boolean(vista.proyecto.notas);
  if (!algoQueMostrar) return null;

  const hayEditable = unidades.some(([, u]) => u.notasAbiertas || u.campos.some((c) => c.estado === "editable"));
  const tempoCongelado = !vista.soloLectura && vista.proyecto.notasAbiertas && vista.estado !== "cola" &&
    unidades.some(([, u]) => u.campos.some((c) => c.estado === "cerrado"));

  const cambiar = (clave: string, cambio: Partial<Edicion>) => {
    setMensaje(null);
    setEdiciones((e) => ({ ...e, [clave]: { ...e[clave], ...cambio } }));
  };

  const guardar = async () => {
    if (!hayCambios || guardando) return;
    setGuardando(true);
    setMensaje(null);
    try {
      const r = await fetch(`/api/cuenta/pedido/${pedidoId}/detalles`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(Object.keys(cambiosProyecto).length ? { proyecto: cambiosProyecto } : {}),
          ...(cambiosTemas.length ? { temas: cambiosTemas } : {}),
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No pudimos guardar tus detalles.");
      const nueva = d.vista as DetallesVista;
      setVista(nueva);
      setEdiciones(edicionesDe(nueva));
      const rechazados = (d.rechazados ?? []) as (Rechazo & { tema: string | null })[];
      setMensaje(rechazados.length
        ? { texto: `${d.guardados ? "✓ Guardamos el resto. " : ""}${explicarRechazos(rechazados)}`, error: d.guardados === 0 }
        : { texto: "✓ Listo, el equipo ya lo ve.", error: false });
    } catch (e) {
      setMensaje({ texto: e instanceof Error ? e.message : "No pudimos guardar tus detalles.", error: true });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <section aria-labelledby="detalles-titulo" className="mt-6 rounded-3xl border border-white/8 bg-white/[0.02] p-5 sm:p-7">
      <div className="flex items-start justify-between gap-3 mb-1">
        <h2 id="detalles-titulo" className="font-coolvetica text-xl text-white">Detalles de tu proyecto</h2>
        {vista.faltan > 0 && (
          <span className="shrink-0 rounded-full bg-amber-400/15 border border-amber-400/30 text-amber-300 text-[11px] px-2.5 py-1">
            {vista.faltan === 1 ? "Te falta 1 dato" : `Te faltan ${vista.faltan} datos`}
          </span>
        )}
      </div>
      <p className="text-white/50 text-sm mb-5 leading-relaxed">
        {hayEditable
          ? "Cuéntanos lo que ya sepas de tu producción. Nada es obligatorio: lo que no sepas lo definimos contigo."
          : "Esto es lo que tenemos de tu producción."}
      </p>

      <dl className="grid grid-cols-2 gap-3 mb-5 text-sm">
        <div>
          <dt className="text-[11px] font-medium text-white/40 mb-1">Tipo de producción</dt>
          <dd className="text-white/85">{tipoLabel}</dd>
        </div>
        {vista.mostrarEntrega && (
          <div>
            <dt className="text-[11px] font-medium text-white/40 mb-1">Entrega estimada</dt>
            <dd className={vista.fechaEntrega ? "text-white/85" : "text-white/30"}>
              {vista.fechaEntrega ? fechaLarga(vista.fechaEntrega) : "Por definir"}
            </dd>
          </div>
        )}
      </dl>

      {tempoCongelado && (
        <p className="flex items-start gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs text-white/55 leading-relaxed mb-5">
          <Lock size={13} className="mt-0.5 shrink-0" aria-hidden />
          Tu producción ya arrancó, así que el tempo ya no se cambia desde aquí. Si algo debe ajustarse, cuéntanoslo en los comentarios.
        </p>
      )}

      <DetalleUnidad
        unidad={vista.proyecto}
        edicion={ediciones[CLAVE_PROYECTO]}
        onChange={(c) => cambiar(CLAVE_PROYECTO, c)}
        etiquetaNotas={vista.esAlbum ? "Comentarios generales del disco" : "Comentarios y referencias"}
        placeholderNotas={vista.esAlbum
          ? "Ej. El concepto del disco, el sonido que buscas, artistas de referencia…"
          : "Ej. El sonido que buscas, canciones de referencia (puedes pegar links), la letra, lo que no quieres…"}
      />

      {vista.temas.length > 0 && (
        <div className="mt-6">
          <h3 className="flex items-center gap-2 text-sm font-medium text-white mb-1">
            <Music2 size={14} className="text-lgb-red" aria-hidden /> Tus canciones
          </h3>
          <p className="text-white/45 text-xs mb-3">Cada canción lleva sus propios datos. Abre la que quieras completar.</p>
          <div className="flex flex-col gap-2.5">
            {vista.temas.map((t, i) => {
              const r = resumenDeCancion(t);
              return (
                <details key={t.id} open={i === 0} className="group rounded-2xl border border-white/8 bg-white/[0.02]">
                  <summary className="flex items-center gap-3 px-4 py-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm text-white truncate">{t.titulo}</span>
                      <span className={`block text-[11px] ${r.falta ? "text-amber-300" : "text-white/40"}`}>
                        {r.falta && r.texto === "Sin datos todavía" ? "Faltan datos" : r.texto}
                      </span>
                    </span>
                    <ChevronDown size={16} className="shrink-0 text-white/40 transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <div className="px-4 pb-4 pt-1">
                    <DetalleUnidad
                      unidad={t}
                      edicion={ediciones[t.id as string]}
                      onChange={(c) => cambiar(t.id as string, c)}
                      etiquetaNotas="Notas de esta canción"
                      placeholderNotas="Ej. Quiero que arranque con el trombón, referencia: …"
                    />
                  </div>
                </details>
              );
            })}
          </div>
        </div>
      )}

      {hayEditable && (
        <div className="mt-6 flex items-center gap-3 flex-wrap">
          <button
            type="button"
            onClick={guardar}
            disabled={!hayCambios || guardando}
            className="inline-flex items-center gap-2 bg-lgb-red text-white px-5 py-2.5 rounded-xl text-sm font-medium hover:bg-red-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            {guardando ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Check size={14} aria-hidden />}
            Guardar detalles
          </button>
          <p role="status" aria-live="polite" className={`text-xs ${mensaje?.error ? "text-red-300" : "text-white/45"}`}>
            {mensaje?.texto ?? (hayCambios ? "Tienes cambios sin guardar." : "")}
          </p>
        </div>
      )}
    </section>
  );
}

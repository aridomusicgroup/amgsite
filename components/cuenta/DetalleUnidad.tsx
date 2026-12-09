"use client";
import { useId } from "react";
import { COMPASES } from "@/lib/compas";
import type { CampoVista, UnidadVista } from "@/lib/detalles-cliente";

/** Lo que el cliente tiene escrito en pantalla para una unidad (el proyecto o una canción). */
export type Edicion = { tonalidad: string; bpm: string; compas: string; notas: string };

const RAICES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const TONALIDADES = RAICES.flatMap((r) => [r, `${r}m`]);

const ENTRADA =
  "w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder-white/25 outline-none focus:border-lgb-red/60";

const texto = (v: string | number | null) => (v === null ? "" : String(v));

/** Un dato: editable (caja), del estudio o congelado (solo lectura con su porqué). */
function Campo({ c, valor, onChange, unidadId }: {
  c: CampoVista; valor: string; onChange: (v: string) => void; unidadId: string;
}) {
  const id = `${unidadId}-${c.campo}`;
  const rotulo = "block text-[11px] font-medium text-white/40 mb-1";
  return (
    <div className="min-w-0">
      {/* Solo una caja se puede etiquetar con <label>; el dato de solo lectura lleva un rótulo simple. */}
      {c.estado === "editable"
        ? <label htmlFor={id} className={rotulo}>{c.etiqueta}</label>
        : <p className={rotulo}>{c.etiqueta}</p>}
      {c.estado === "editable" ? (
        <>
          {c.campo === "bpm" && (
            <input id={id} type="number" inputMode="numeric" min={20} max={400} value={valor} placeholder="Ej. 128"
              onChange={(e) => onChange(e.target.value)} className={ENTRADA} />
          )}
          {c.campo === "tonalidad" && (
            <>
              <input id={id} list={`${id}-lista`} value={valor} maxLength={12} placeholder="Ej. Am"
                onChange={(e) => onChange(e.target.value)} className={ENTRADA} />
              <datalist id={`${id}-lista`}>{TONALIDADES.map((t) => <option key={t} value={t} />)}</datalist>
            </>
          )}
          {c.campo === "compas" && (
            <select id={id} value={valor} onChange={(e) => onChange(e.target.value)} className={ENTRADA}>
              <option value="" className="bg-lgb-dark">No sé / lo definimos</option>
              {COMPASES.map((x) => <option key={x} value={x} className="bg-lgb-dark">{x}</option>)}
            </select>
          )}
          {c.deCliente && <p className="text-[11px] text-white/35 mt-1">Lo pusiste tú · puedes cambiarlo</p>}
        </>
      ) : (
        <>
          <p className={`text-sm rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2.5 ${c.valor === null ? "text-white/30" : "text-white/85"}`}>
            {c.valor === null ? "Por definir" : texto(c.valor)}
          </p>
          <p className="text-[11px] text-white/35 mt-1">
            {c.estado === "del_estudio" ? "Lo definió el estudio" : c.deCliente ? "Lo pusiste tú" : "Lo definimos contigo"}
          </p>
        </>
      )}
    </div>
  );
}

/**
 * Tonalidad / BPM / compás + comentarios de UNA unidad: el proyecto entero o una
 * canción de un EP/álbum. No guarda nada: solo pinta lo que le dan y avisa
 * lo que el cliente escribe (el contenedor decide cuándo mandarlo).
 */
export function DetalleUnidad({ unidad, edicion, onChange, etiquetaNotas, placeholderNotas }: {
  unidad: UnidadVista;
  edicion: Edicion;
  onChange: (cambio: Partial<Edicion>) => void;
  etiquetaNotas: string;
  placeholderNotas: string;
}) {
  const idBase = useId();
  const idNotas = `${idBase}-notas`;
  const hayNotas = unidad.notasAbiertas || Boolean(unidad.notas);

  return (
    <div className="space-y-3.5">
      {unidad.campos.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {unidad.campos.map((c) => (
            <Campo key={c.campo} c={c} unidadId={idBase} valor={edicion[c.campo]} onChange={(v) => onChange({ [c.campo]: v })} />
          ))}
        </div>
      )}
      {hayNotas && (
        <div>
          {unidad.notasAbiertas
            ? <label htmlFor={idNotas} className="block text-[11px] font-medium text-white/40 mb-1">{etiquetaNotas}</label>
            : <p className="block text-[11px] font-medium text-white/40 mb-1">{etiquetaNotas}</p>}
          {unidad.notasAbiertas ? (
            <>
              <textarea id={idNotas} value={edicion.notas} maxLength={unidad.maxNotas} rows={3} placeholder={placeholderNotas}
                onChange={(e) => onChange({ notas: e.target.value })}
                className={`${ENTRADA} resize-y min-h-[76px]`} />
              <p className="text-[11px] text-white/30 mt-1 text-right">{edicion.notas.length}/{unidad.maxNotas}</p>
            </>
          ) : (
            <p className="text-sm text-white/70 whitespace-pre-line break-words rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2.5">
              {unidad.notas}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** Lo que muestra cada caja ahora mismo (para arrancar y para reiniciar tras guardar). */
export function edicionDe(u: UnidadVista): Edicion {
  const v = (campo: string) => texto(u.campos.find((c) => c.campo === campo)?.valor ?? null);
  return { tonalidad: v("tonalidad"), bpm: v("bpm"), compas: v("compas"), notas: u.notas ?? "" };
}

/**
 * Solo lo que el cliente cambió y todavía puede cambiar. Mandar menos reduce los
 * rechazos: un dato que el equipo acaba de definir no viaja de vuelta como si fuera suyo.
 */
export function cambiosDe(u: UnidadVista, e: Edicion): Record<string, string> {
  const base = edicionDe(u);
  const out: Record<string, string> = {};
  for (const c of u.campos) {
    if (c.estado === "editable" && e[c.campo] !== base[c.campo]) out[c.campo] = e[c.campo];
  }
  if (u.notasAbiertas && e.notas !== base.notas) out.notas = e.notas;
  return out;
}

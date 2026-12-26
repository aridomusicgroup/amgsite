import { CalendarClock, Check, Mic } from "lucide-react";
import type { AsignacionMusico } from "@/lib/musico-data";
import { SubirParte } from "@/components/musico/SubirParte";
import { ReferenciaAudio } from "@/components/musico/ReferenciaAudio";
import { ProyectoReaper } from "@/components/musico/ProyectoReaper";
import { CodigoReaper } from "@/components/musico/CodigoReaper";
import { nombreDeHueco, tituloDeRonda } from "@/lib/musico-correccion";

/**
 * Una canción en el portal del músico (/musico).
 *
 * Vive aparte de la página para que el banco de pruebas (/dev/musico) pinte la
 * MISMA tarjeta que ve el músico, y no una copia que se desfase.
 */

const fecha = (s: string) =>
  new Date(s + "T12:00:00").toLocaleDateString("es-MX", { day: "2-digit", month: "long" });

/**
 * Cuántas pistas se le piden. Con un instrumento de dos canales —Martín manda
 * primera y segunda charcheta— una sola pista todavía no es "entregado".
 */
export const piden = (a: AsignacionMusico) => Math.max(1, a.canales.length);
// Sólo los huecos que se le PIDEN: las pistas extra del trombón (2, 3, 4) son
// un bono, no deben dar "3 de 1".
export const subidas = (a: AsignacionMusico) =>
  new Set(a.archivos.filter((x) => x.clase === "stem" && x.slot < piden(a)).map((x) => x.slot)).size;
export const entregada = (a: AsignacionMusico) => !a.correccion && subidas(a) >= piden(a);

interface Props {
  a: AsignacionMusico;
  /** El código para mandar desde REAPER, si hay proyecto y le toca subir. */
  codigo: string | null;
  /**
   * Quién lo graba (a Charly, Diego guerra). Con alguien aquí la tarjeta es de
   * consulta: referencia, tempo, fecha e indicaciones, pero sin subir nada —
   * el servidor tampoco se lo aceptaría.
   */
  teGraba: string | null;
}

export function TarjetaAsignacion({ a, codigo, teGraba }: Props) {
  const c = a.correccion;
  // Con una corrección pendiente la fecha que importa es la de la corrección.
  const limite = c ? c.fechaLimite : a.fechaLimite;
  const vencida = limite && (c || !a.hecha) && limite < new Date().toISOString().slice(0, 10);
  const hechas = subidas(a);
  const total = piden(a);
  const completo = hechas >= total;

  return (
    <section className="rounded-2xl border border-white/8 bg-white/[0.03] p-5">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <p className="font-coolvetica text-lg truncate">{a.cancion}</p>
          {a.tema && <p className="text-white/35 text-xs truncate">{a.proyecto}</p>}
          <p className="text-lgb-red text-sm mt-0.5">
            {a.instrumento}
            {a.grabasA.length > 0 && (
              <span className="text-white/45"> · grabas a {a.grabasA.join(" y ")}</span>
            )}
          </p>
        </div>
        {c ? (
          <span className="text-[11px] rounded-full px-2.5 py-1 shrink-0 border text-amber-300 bg-amber-500/10 border-amber-500/25">
            {tituloDeRonda(c.ronda)}
          </span>
        ) : hechas > 0 && (
          <span className={`flex items-center gap-1 text-[11px] rounded-full px-2.5 py-1 shrink-0 border ${
            completo
              ? "text-green-300 bg-green-500/10 border-green-500/25"
              : "text-amber-300 bg-amber-500/10 border-amber-500/25"
          }`}>
            <Check size={11} /> {completo ? "Entregado" : `${hechas} de ${total}`}
          </span>
        )}
      </div>

      {c && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.07] px-3.5 py-3 mb-3">
          <p className="text-[11px] uppercase tracking-wider text-amber-200/80 mb-1">
            Qué cambiar
            {c.huecos.length > 0 && ` · ${c.huecos.map((h) => nombreDeHueco(h, a.canales)).join(", ")}`}
          </p>
          <p className="text-sm text-white/85 whitespace-pre-wrap break-words">{c.texto}</p>
          <p className="text-[11px] text-white/45 mt-2">Sube la pista completa, desde el segundo cero.</p>
          {c.hayMezcla && !teGraba && (
            <div className="mt-2.5">
              <p className="text-[11px] text-white/45 mb-1">Así va la canción ahorita:</p>
              <audio controls preload="none" aria-label={`Mezcla actual de ${a.cancion}`}
                src={`/api/musico/asignacion/${a.id}/referencia?mezcla=1`} className="w-full h-9" />
            </div>
          )}
        </div>
      )}

      {limite && (
        <p className={`flex items-center gap-1.5 text-xs mb-3 ${vencida ? "text-red-300" : "text-white/45"}`}>
          <CalendarClock size={13} />
          {vencida ? "Se pasó la fecha: " : "Para el "}{fecha(limite)}
        </p>
      )}

      {a.nota && (
        <div className="rounded-xl border border-white/8 bg-white/[0.02] px-3.5 py-3 mb-3">
          <p className="text-[11px] uppercase tracking-wider text-white/35 mb-1">Indicaciones</p>
          <p className="text-sm text-white/70 whitespace-pre-wrap break-words">{a.nota}</p>
        </div>
      )}

      {(a.bpm || a.tonalidad || a.compas) && (
        // Lo mismo que trae el correo del previo, para no tener que buscarlo.
        <dl className="grid grid-cols-3 rounded-xl border border-white/8 bg-white/[0.02] mb-3 divide-x divide-white/8 text-center">
          {[["Tempo", a.bpm ? `${a.bpm} bpm` : null], ["Tonalidad", a.tonalidad], ["Compás", a.compas]].map(([k, v]) => (
            <div key={k} className="px-2 py-2.5 min-w-0">
              <dt className="text-[11px] uppercase tracking-wider text-white/35">{k}</dt>
              <dd className={`text-sm mt-0.5 truncate ${v ? "text-white" : "text-white/25"}`}>{v ?? "Sin dato"}</dd>
            </div>
          ))}
        </dl>
      )}

      {a.referencia && (
        <ReferenciaAudio asignacionId={a.id} urlDrive={a.referencia}
          reproducible={a.referenciaReproducible} titulo={a.cancion} />
      )}

      {teGraba ? (
        // A Charly lo graba Diego: aquí sólo se prepara. El proyecto de REAPER,
        // el código y la subida son de quien lo graba.
        <p className="flex items-start gap-2 rounded-xl border border-white/8 bg-white/[0.02] px-3.5 py-3 text-sm text-white/60">
          <Mic size={14} className="shrink-0 mt-0.5 text-lgb-red" />
          <span>Te graba <b className="text-white font-medium">{teGraba}</b>: él sube tus pistas al estudio.</span>
        </p>
      ) : (
        <>
          {a.proyectoReaper && <ProyectoReaper urlDrive={a.proyectoReaper} />}
          {codigo && <CodigoReaper codigo={codigo} />}
          <SubirParte
            asignacionId={a.id}
            archivos={a.archivos}
            canales={a.canales}
            destino={a.tema ? `${a.tema} · ${a.proyecto}` : a.proyecto}
            duracionRef={a.duracionRef}
            temaRef={a.cancion}
          />
        </>
      )}
    </section>
  );
}

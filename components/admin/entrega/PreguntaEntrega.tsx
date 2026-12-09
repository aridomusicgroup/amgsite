"use client";
import { useEffect, useRef } from "react";
import { PackageCheck } from "lucide-react";

/**
 * "Esto ya está listo para entregar: ¿preparo la entrega completa?"
 *
 * Sale al picarle a "Entregables" en REAPER cuando el proyecto (o el tema de un
 * EP) ya tiene "Aprobada" palomeada y sólo falta "Subir a Drive": el mismo
 * momento en que Producción abre el cuadro de entrega.
 *
 * Tres salidas, y ninguna manda nada por sí sola:
 *   · Sí      → el cuadro de entrega (entregables → stems → aviso al cliente);
 *   · No      → el cuadro de siempre, sólo con los entregables;
 *   · Escape / clic afuera → no pasa nada.
 */
export function PreguntaEntrega({ titulo, onCompleta, onSoloEntregables, onCerrar }: {
  titulo: string;
  onCompleta: () => void;
  onSoloEntregables: () => void;
  onCerrar: () => void;
}) {
  const si = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    si.current?.focus();
    const alTeclear = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrar(); };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [onCerrar]);

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onCerrar}>
      <div role="dialog" aria-modal="true" aria-labelledby="pregunta-entrega-t"
        className="w-full max-w-md rounded-2xl bg-lgb-dark border border-white/10 p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3 mb-3">
          <span className="w-9 h-9 rounded-xl bg-lgb-red/15 text-lgb-red flex items-center justify-center shrink-0"><PackageCheck size={17} aria-hidden /></span>
          <div className="min-w-0">
            <p id="pregunta-entrega-t" className="font-coolvetica text-lg leading-tight">¿Preparas la entrega completa?</p>
            <p className="text-white/45 text-xs mt-0.5 truncate">{titulo}</p>
          </div>
        </div>

        <p className="text-sm text-white/55 leading-relaxed mb-4">
          Ya está «Aprobada» y sólo falta «Subir a Drive». La entrega va en orden: primero los
          entregables (MP3 y WAV), luego los stems, y al final el aviso al cliente.
        </p>

        <div className="flex gap-2">
          <button
            ref={si}
            onClick={onCompleta}
            className="flex-1 inline-flex items-center justify-center gap-2 bg-lgb-red text-white px-4 py-2.5 rounded-xl text-sm font-medium hover:bg-red-700 transition-colors cursor-pointer"
          >
            Sí, preparar la entrega
          </button>
          <button
            onClick={onSoloEntregables}
            className="px-4 py-2.5 rounded-xl text-sm text-white/60 hover:text-white border border-white/10 hover:border-white/20 transition-colors cursor-pointer"
          >
            Sólo entregables
          </button>
        </div>
      </div>
    </div>
  );
}

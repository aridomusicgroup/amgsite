import { Package, Download } from "lucide-react";
import { enlacesDelPrevio } from "@/lib/musico-previo-enlaces";

/**
 * El proyecto de REAPER listo para grabar, dentro de la tarjeta de una grabación.
 *
 * Es el mismo archivo que lleva el correo del previo. La descarga va directa a
 * Drive (un .zip de decenas de MB no debe pasar por una función serverless) y
 * sólo se ofrece si el estudio lo mandó con el previo. El texto repite lo que
 * dice el correo y el LEEME del zip: dónde descomprimirlo y con qué abrirlo.
 */
export function ProyectoReaper({ urlDrive }: { urlDrive: string }) {
  const { descarga } = enlacesDelPrevio({ url: urlDrive });
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.02] px-3.5 py-3 mb-4">
      <div className="flex items-center justify-between gap-3 mb-1.5">
        <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-white/30">
          <Package size={12} /> Proyecto de REAPER para grabar
        </p>
        <a href={descarga} download
          className="inline-flex items-center gap-1.5 text-xs text-blue-300 hover:underline shrink-0">
          <Download size={13} /> Descargar
        </a>
      </div>
      <p className="text-[11px] text-white/40 leading-relaxed">
        Ya trae la referencia y tus pistas armadas. Descomprímelo en{" "}
        <span className="text-white/60">Documentos\ARIDO MUSICOS</span> y ábrelo con REAPER.
        Adentro hay un LEEME y el script <span className="text-white/60">ARIDO - Exportar y enviar</span>,
        que exporta tus pistas sin efectos y deja todo listo para subir.
      </p>
    </div>
  );
}

import { Music2, Download, ExternalLink } from "lucide-react";
import { enlacesDelPrevio } from "@/lib/musico-previo-enlaces";

/**
 * La pista de referencia dentro de la tarjeta de una grabación.
 *
 * Antes era un enlace que abría el visor de Drive en otra pestaña; ahora se
 * escucha aquí mismo, junto al tempo, la tonalidad y las indicaciones, que es
 * lo que el músico tiene que mirar mientras la oye.
 *
 * No necesita JavaScript en el navegador: el `<audio>` nativo trae su propia
 * barra y pide el audio por rangos a la ruta `/referencia`, que lo baja de
 * Drive. La descarga NO pasa por esa ruta: va directo a Drive, igual que el
 * botón del correo, para no atar un archivo de decenas de MB al tiempo de una
 * función serverless.
 *
 * Sin archivo reproducible detrás (casi nunca), queda el enlace de Drive de
 * siempre: el músico nunca se queda sin poder abrir la pista.
 */
export function ReferenciaAudio({
  asignacionId,
  urlDrive,
  reproducible,
  titulo,
}: {
  asignacionId: string;
  urlDrive: string;
  reproducible: boolean;
  titulo: string;
}) {
  const { descarga, verEnDrive } = enlacesDelPrevio({ url: urlDrive });

  if (!reproducible) {
    return (
      <a href={verEnDrive} target="_blank" rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 text-sm text-blue-300 hover:underline mb-4">
        <Music2 size={14} /> Escuchar la pista de referencia <ExternalLink size={12} />
      </a>
    );
  }

  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.02] px-3.5 py-3 mb-4">
      <div className="flex items-center justify-between gap-3 mb-2">
        <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-white/30">
          <Music2 size={12} /> Pista de referencia
        </p>
        <a href={descarga} download
          className="inline-flex items-center gap-1.5 text-xs text-blue-300 hover:underline shrink-0">
          <Download size={13} /> Descargar
        </a>
      </div>
      <audio controls preload="none" aria-label={`Pista de referencia de ${titulo}`}
        src={`/api/musico/asignacion/${asignacionId}/referencia`} className="w-full h-9">
        Tu navegador no puede reproducir este audio.
      </audio>
    </div>
  );
}

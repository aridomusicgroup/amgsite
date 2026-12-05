"use client";
import { useState } from "react";
import { KeyRound, Copy, Check } from "lucide-react";

/**
 * El código que le pega el músico al script de REAPER para que suba sus pistas por él.
 *
 * Se genera en el servidor cada vez que se abre el portal (vale 48 h), así que
 * recargar la página da uno nuevo. Sólo existe dentro del portal, donde ya hay sesión.
 * Es un permiso para subir pistas de ESTA grabación y nada más; aun así se avisa que
 * no se comparta, igual que el enlace de acceso.
 */
export function CodigoReaper({ codigo }: { codigo: string }) {
  const [copiado, setCopiado] = useState(false);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(codigo);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      // Sin permiso del portapapeles: se deja el texto seleccionado para copiarlo a mano.
      document.getElementById("codigo-reaper")?.focus();
    }
  };

  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.02] px-3.5 py-3 mb-4">
      <div className="flex items-center justify-between gap-3 mb-1.5">
        <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-white/30">
          <KeyRound size={12} /> Código para enviar desde REAPER
        </p>
        <button type="button" onClick={copiar}
          className="inline-flex items-center gap-1.5 text-xs text-blue-300 hover:underline shrink-0">
          {copiado ? <Check size={13} /> : <Copy size={13} />} {copiado ? "Copiado" : "Copiar"}
        </button>
      </div>
      <input id="codigo-reaper" readOnly value={codigo} onFocus={(e) => e.currentTarget.select()}
        aria-label="Código para enviar desde REAPER"
        className="w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-[11px] text-white/60 font-mono truncate focus:outline-none focus:border-white/30" />
      <p className="text-[11px] text-white/40 leading-relaxed mt-1.5">
        Pégalo cuando el script ARIDO te lo pida y tus pistas se suben solas. Vale 48 horas
        (recarga esta página para uno nuevo) y es solo para esta grabación: no lo compartas.
      </p>
    </div>
  );
}

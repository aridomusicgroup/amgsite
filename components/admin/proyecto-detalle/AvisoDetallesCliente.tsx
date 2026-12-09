"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Mail } from "lucide-react";
import { toast } from "@/lib/toast";

const fechaHora = (iso: string) =>
  new Date(iso).toLocaleString("es-MX", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Mexico_City" });

/**
 * "Avisar al cliente": le manda el correo de "ya creamos tu proyecto, agrega tus
 * detalles". Al crear el proyecto sale solo; este botón sirve para los que ya
 * existían y para reenviarlo si no llegó.
 */
export function AvisoDetallesCliente({ proyectoId, avisadoAt }: { proyectoId: string; avisadoAt: string | null }) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);

  const enviar = async () => {
    if (avisadoAt && !window.confirm("Ya se le avisó a este cliente. ¿Mandarle el correo otra vez?")) return;
    setEnviando(true);
    try {
      const r = await fetch("/api/admin/proyectos/aviso-detalles", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: proyectoId }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { toast("✓ Se le mandó el aviso al cliente"); router.refresh(); }
      else toast(`⚠️ ${d.error || "No se pudo mandar el aviso"}`);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="flex items-center justify-between gap-3 flex-wrap rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2.5">
      <p className="text-xs text-white/50 min-w-0">
        {avisadoAt
          ? <>Aviso de “ya creamos tu proyecto”: enviado el {fechaHora(avisadoAt)}</>
          : "Al cliente aún no se le avisa que puede agregar los detalles de su proyecto."}
      </p>
      <button onClick={enviar} disabled={enviando}
        className="flex items-center gap-1.5 text-xs text-white/70 hover:text-white bg-white/5 hover:bg-white/10 px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50">
        {enviando ? <Loader2 size={12} className="animate-spin" /> : <Mail size={12} />}
        {avisadoAt ? "Reenviar aviso" : "Avisar al cliente"}
      </button>
    </div>
  );
}

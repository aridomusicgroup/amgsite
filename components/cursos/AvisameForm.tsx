"use client";
import { useState } from "react";
import { CAMPO, ERROR } from "@/components/studios/estilos";

/**
 * “Avísame”: quien llega de un Reel y todavía no compra deja su correo. Se le
 * avisa antes de que cierre la preventa y cuando abra el curso. El campo
 * `website` va oculto: si un bot lo llena, el servidor lo ignora.
 */
export function AvisameForm({ cursoId, texto, className = "" }: { cursoId: string; texto: string; className?: string }) {
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/cursos/aviso", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ curso_id: cursoId, email, website }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "No se pudo guardar.");
      setOk(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setBusy(false);
    }
  };

  if (ok) return <p role="status" className={`text-lg leading-snug ${className}`}>Listo, te avisamos a {email}.</p>;

  return (
    <form onSubmit={enviar} className={className}>
      <p className="text-lg leading-snug text-st-crema/65">{texto}</p>
      <label className="mt-5 mb-2 block text-lg" htmlFor={`aviso-${cursoId}`}>Tu correo</label>
      <input id={`aviso-${cursoId}`} type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
        placeholder="nombre@correo.com" autoComplete="email" maxLength={200} className={CAMPO} />
      {/* Trampa para bots: invisible para personas. */}
      <input type="text" name="website" value={website} onChange={(e) => setWebsite(e.target.value)}
        tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      <button type="submit" disabled={busy} className="group mt-3 inline-flex min-h-12 cursor-pointer items-center text-lg active:translate-y-px disabled:opacity-50">
        <span className="border-b border-st-crema/45 pb-1.5 transition-colors duration-300 group-hover:border-st-crema">{busy ? "Guardando" : "Avísame"}</span>
      </button>
      {err && <p role="alert" className={`${ERROR} mt-3`}>{err}</p>}
    </form>
  );
}

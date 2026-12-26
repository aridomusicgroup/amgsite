"use client";
import { useState } from "react";
import { CampoTexto } from "@/components/portal/CampoTexto";
import { BOTON } from "@/components/studios/estilos";

/**
 * "Mándame otro enlace."
 *
 * El portal no tiene contraseña y el enlace dura una semana, así que sin esto
 * cada enlace vencido obliga al músico a escribirle al estudio.
 *
 * El mensaje de éxito es a propósito ambiguo ("si ese correo tiene portal…"):
 * el servidor tampoco distingue, y decir "ese correo no existe" convertiría
 * esta pantalla en una forma de averiguar con quién trabaja el estudio.
 */
export function PedirEnlace() {
  const [email, setEmail] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(false);

  const pedir = async () => {
    if (!email.trim()) return;
    setEnviando(true);
    try {
      await fetch("/api/musico/enlace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      setListo(true);
    } catch {
      setListo(true);
    } finally {
      setEnviando(false);
    }
  };

  if (listo) {
    return <p role="status" className="text-lg leading-snug">Si ese correo tiene portal, ya va en camino. Revisa tu bandeja y la de spam.</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      <CampoTexto etiqueta="El correo que le diste al estudio" type="email" autoComplete="email" value={email}
        onChange={(e) => setEmail(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") pedir(); }}
        placeholder="nombre@correo.com" />
      <button type="button" onClick={pedir} disabled={enviando || !email.trim()} className={BOTON}>
        {enviando ? "Enviando…" : "Mandarme el enlace"}
      </button>
    </div>
  );
}

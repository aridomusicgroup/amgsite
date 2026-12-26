"use client";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Acceso } from "@/components/portal/Acceso";
import { CampoTexto } from "@/components/portal/CampoTexto";
import { BOTON, ERROR } from "@/components/studios/estilos";
import { DOMAINS } from "@/lib/site";

type Modo = "login" | "enlace";

/**
 * A dónde volver después de entrar (?siguiente=/cuenta/curso/…, lo usan los
 * correos de Cursos). Sólo rutas propias de /cuenta: nunca un dominio ajeno.
 */
function destinoTrasLogin(): string {
  if (typeof window === "undefined") return "/cuenta";
  const s = new URLSearchParams(window.location.search).get("siguiente") ?? "";
  return /^\/cuenta(\/[A-Za-z0-9/_-]*)?$/.test(s) ? s : "/cuenta";
}

export default function CuentaLogin() {
  const router = useRouter();
  const [modo, setModo] = useState<Modo>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [error, setError] = useState(
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("error")
      ? "El enlace expiró o no es válido. Pide uno nuevo."
      : ""
  );

  const entrar = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/cuenta/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error || "No se pudo entrar."); return; }
      router.push(destinoTrasLogin());
      router.refresh();
    } catch {
      setError("No se pudo conectar. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  };

  const enviarEnlace = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    await fetch("/api/cuenta/send-link", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim().toLowerCase() }),
    }).catch(() => {});
    setEnviado(true);
    setBusy(false);
  };

  const cambiarModo = (nuevo: Modo) => { setModo(nuevo); setEnviado(false); setError(""); };
  const correo = (
    <CampoTexto etiqueta="Tu correo" type="email" autoComplete="email" required value={email}
      onChange={(e) => setEmail(e.target.value)} placeholder="nombre@correo.com" />
  );
  const aviso = error && <p role="alert" className={ERROR}>{error}</p>;

  if (enviado) {
    return (
      <Acceso titulo="Revisa tu correo" pie={<VolverTienda />}
        texto={<>Si <span className="text-st-crema">{email}</span> tiene compras o contratos con nosotros, te enviamos un enlace para crear tu contraseña.</>}>
        <Enlace onClick={() => cambiarModo("login")}>Volver</Enlace>
      </Acceso>
    );
  }

  if (modo === "enlace") {
    return (
      <Acceso titulo="Tu contraseña" texto="Te enviamos un enlace por correo para crearla o restablecerla." pie={<VolverTienda />}>
        <form onSubmit={enviarEnlace} className="flex flex-col gap-6">
          {correo}
          {aviso}
          <button type="submit" disabled={busy} className={BOTON}>{busy ? "Enviando…" : "Enviarme el enlace"}</button>
          <Enlace onClick={() => cambiarModo("login")}>Ya tengo contraseña</Enlace>
        </form>
      </Acceso>
    );
  }

  return (
    <Acceso titulo="Mi cuenta" texto="Entra para ver tus beats, contratos y el avance de tus producciones." pie={<VolverTienda />}>
      <form onSubmit={entrar} className="flex flex-col gap-6">
        {correo}
        <CampoTexto etiqueta="Contraseña" type="password" autoComplete="current-password" required value={password}
          onChange={(e) => setPassword(e.target.value)} />
        {aviso}
        <button type="submit" disabled={busy} className={BOTON}>{busy ? "Entrando…" : "Entrar"}</button>
        <Enlace onClick={() => cambiarModo("enlace")}>Es mi primera vez u olvidé mi contraseña</Enlace>
      </form>
    </Acceso>
  );
}

function Enlace({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="min-h-11 cursor-pointer self-start text-left text-base text-st-crema/70 underline decoration-st-crema/40 underline-offset-4 hover:text-st-crema">
      {children}
    </button>
  );
}

function VolverTienda() {
  return <a href={DOMAINS.beats} className="self-start text-base text-st-crema/70 hover:text-st-crema">Ir a la tienda de beats</a>;
}

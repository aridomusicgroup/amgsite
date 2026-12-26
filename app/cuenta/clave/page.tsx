"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Acceso } from "@/components/portal/Acceso";
import { CampoTexto } from "@/components/portal/CampoTexto";
import { BOTON, ERROR } from "@/components/studios/estilos";

function ClaveForm() {
  const router = useRouter();
  const token = useSearchParams().get("token") || "";
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (pw.length < 8) { setError("La contraseña debe tener al menos 8 caracteres."); return; }
    if (pw !== pw2) { setError("Las contraseñas no coinciden."); return; }
    setBusy(true);
    try {
      const res = await fetch("/api/cuenta/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password: pw }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error || "No se pudo guardar."); return; }
      router.push("/cuenta");
      router.refresh();
    } catch {
      setError("No se pudo conectar. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  };

  if (!token) {
    return (
      <>
        <p className={ERROR}>El enlace no es válido o ya se usó.</p>
        <a href="/cuenta/login" className={`${BOTON} mt-8`}>Pedir uno nuevo</a>
      </>
    );
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-6">
      <CampoTexto etiqueta="Nueva contraseña (mínimo 8 caracteres)" type="password" autoComplete="new-password" required
        value={pw} onChange={(e) => setPw(e.target.value)} />
      <CampoTexto etiqueta="Repite la contraseña" type="password" autoComplete="new-password" required
        value={pw2} onChange={(e) => setPw2(e.target.value)} />
      {error && <p role="alert" className={ERROR}>{error}</p>}
      <button type="submit" disabled={busy} className={BOTON}>{busy ? "Guardando…" : "Guardar y entrar"}</button>
    </form>
  );
}

export default function CuentaClave() {
  return (
    <Acceso titulo="Crea tu contraseña" texto="Con ella entras a tu cuenta."
      pie={<a href="/cuenta/login" className="self-start text-base text-st-crema/70 hover:text-st-crema">Volver a entrar</a>}>
      <Suspense fallback={null}>
        <ClaveForm />
      </Suspense>
    </Acceso>
  );
}

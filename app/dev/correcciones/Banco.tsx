"use client";
import { useEffect, useState } from "react";
import { CorreccionesMusico, type OpcionCorreccion } from "@/components/admin/proyecto-detalle/CorreccionesMusico";

const base = { portal: true, correo: true, cancion: null, deQuien: [] as string[], correccion: null };
const OPCIONES: OpcionCorreccion[] = [
  { ...base, asignacionId: "1", musico: "Martín Montijo", instrumento: "Charchetas", pistas: ["L", "R"] },
  {
    ...base, asignacionId: "2", musico: "Diego guerra", instrumento: "Trombón", deQuien: ["Charly"], pistas: ["Pista 1", "Pista 2"],
    correccion: {
      id: "c1", ronda: 1, huecos: [], fechaLimite: "2026-12-28", intento: 1, avance: "en_reaper",
      texto: "Minuto 1:10: el remate va más corto.",
    },
  },
];

/** Respuestas de mentira: aquí no se manda ni se guarda nada. */
export function Banco() {
  const [listo, setListo] = useState(false);
  useEffect(() => {
    const real = window.fetch;
    window.fetch = async (url, init) => {
      const u = String(url);
      if (u.includes("/api/admin/musico-correcciones")) {
        return Response.json(init?.method ? { ok: true, avisado: "musico@ejemplo.test" } : { opciones: OPCIONES });
      }
      if (u.includes("/api/admin/previo-comentarios")) {
        return Response.json({ comentarios: [{ texto: "El trombón muy largo al final", segundo: 70 }] });
      }
      return real(url, init);
    };
    void Promise.resolve().then(() => setListo(true));
    return () => { window.fetch = real; };
  }, []);
  return (
    <main className="min-h-screen bg-lgb-black text-white p-4">
      <div className="max-w-md mx-auto">{listo && <CorreccionesMusico proyectoId="p" tareaId="t" />}</div>
    </main>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";
import { EntregaVisibleCliente } from "@/components/admin/proyecto-detalle/EntregaVisibleCliente";

/**
 * Banco de pruebas de EntregaVisibleCliente, pintado como el renglón "Entrega"
 * de la ficha. El PATCH a /api/admin/proyectos se contesta aquí: tarda un poco
 * y, si está activado "Que falle", responde 500 para ver que el check regresa.
 */
export function EntregaVisibleHarness() {
  const [visible, setVisible] = useState(false);
  const [falla, setFalla] = useState(false);
  // El interceptor vive en un efecto de montaje: lee "que falle" de aquí, que se actualiza al dar clic.
  const fallaRef = useRef(false);

  useEffect(() => {
    const original = window.fetch;
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (!url.endsWith("/api/admin/proyectos") || init?.method !== "PATCH") return original(input, init);
      await new Promise((r) => setTimeout(r, 600));
      if (fallaRef.current) return Response.json({ error: "Falla simulada" }, { status: 500 });
      const body = JSON.parse(String(init.body ?? "{}")) as { entrega_visible_cliente?: boolean };
      setVisible(body.entrega_visible_cliente === true);
      return Response.json({ ok: true });
    };
    return () => { window.fetch = original; };
  }, []);

  return (
    <main className="min-h-screen bg-lgb-black p-6 text-white">
      <div className="mx-auto max-w-md space-y-4">
        <p className="text-xs text-white/40">Banco de pruebas · check de la fecha de entrega (ficha del proyecto)</p>
        <label className="flex items-center gap-2 text-xs text-white/50">
          <input type="checkbox" checked={falla} onChange={(e) => { fallaRef.current = e.target.checked; setFalla(e.target.checked); }} /> Que falle el guardado
        </label>
        <div className="rounded-xl border border-white/8 bg-white/[0.03] p-4">
          <p className="text-[11px] font-medium text-white/35 mb-1">Entrega</p>
          <div className="text-sm text-white/80">
            22 dic 2026<span className="ml-2 text-xs text-white/40">· lleva 6 días abierto</span>
            <EntregaVisibleCliente proyectoId="demo" visible={visible} />
          </div>
        </div>
        <p className="text-xs text-white/40">Guardado en el servidor: {visible ? "el cliente SÍ la ve" : "oculta al cliente"}</p>
      </div>
    </main>
  );
}

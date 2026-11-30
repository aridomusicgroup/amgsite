"use client";
import { useEffect, useState } from "react";
import { EntregaModal } from "@/components/admin/entrega/EntregaModal";
import type { PistaRpp, Renderizable } from "@/lib/render-jobs";

export type EscenarioEntrega = "sinpagos" | "debe" | "liquidada";

const guid = (n: number) => `{AAAAAAAA-0000-0000-0000-${String(n).padStart(12, "0")}}`;
const pista = (n: number, nombre: string, profundidad: number): PistaRpp =>
  ({ id: guid(n), nombre, esStem: profundidad === 0, silenciada: false, profundidad, retorno: false });

const P: Renderizable = {
  key: "p1", proyectoId: "p1", tareaId: null, titulo: "Mezcla de voces — TEMA DE PRUEBA", album: null, cliente: "Cliente de prueba",
  folio: "P0000", estado: "revision", puedeAvisar: true, ultimoPrevio: 3, tonalidad: "Bbm", bpm: 127, jobs: [],
  inventario: {
    carpeta: "X:\\REAPER Media\\PRUEBA\\TEMA", error: null, escaneadoEn: new Date().toISOString(),
    proyectos: [{
      archivo: "TEMA_001.rpp", mtime: 1_730_000_000_000, bytes: 1, items: 40, bpm: 127, tonalidad: "Bbm",
      marcadores: [{ nombre: "INTRO", seg: 4 }, { nombre: "CORO", seg: 60 }],
      seleccion: { inicio: 4, fin: 150, valida: true }, error: null,
      pistas: [pista(1, "MIXBUS", 0), pista(2, "VOX GRP", 0), pista(3, "LEAD", 1)],
    }],
  },
};

const previews = {
  lista: "<p style='font-family:sans-serif'>Tu producción ya está lista (correo normal).</p>",
  retenidaConPago: "<p style='font-family:sans-serif'>Debes $1,500 — botón de pago.</p>",
  retenidaSinPago: "<p style='font-family:sans-serif'>Debes $1,500 — responde para coordinar.</p>",
};

const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

/**
 * Banco de pruebas visual del cuadro de entrega (paso 3, el aviso al cliente).
 *  - `?escenario=sinpagos` (pagada completa pero sin renglón de pago)
 *  - `?escenario=debe`     (deuda real: pagó una parte)
 *  - `?escenario=liquidada`
 * El `fetch` y `confirm` están simulados: aquí no se toca ninguna venta de verdad.
 * "Ya pagó completa" cambia el escenario a `liquidada`, como lo haría el servidor.
 */
export function EntregaHarness({ escenario = "sinpagos" }: { escenario?: EscenarioEntrega }) {
  const [listo, setListo] = useState(false);
  const [log, setLog] = useState<string[]>([]);

  useEffect(() => {
    let actual: EscenarioEntrega = escenario;
    const original = window.fetch;
    const confirmOriginal = window.confirm;
    const anota = (t: string) => setLog((l) => [...l, t]);

    window.confirm = (m) => { anota(`confirm: ${String(m).split("\n")[0]}`); return true; };
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith("/api/admin/entrega")) {
        const sinPagos = actual === "sinpagos";
        const debe = actual === "debe";
        return json({
          p: P, titulo: "Mezcla de voces — TEMA DE PRUEBA",
          saldo: debe ? { total: 8800, cobrado: 4400, saldo: 4400 }
            : sinPagos ? { total: 1500, cobrado: 0, saldo: 1500 }
              : { total: 1500, cobrado: 1500, saldo: 0 },
          sinPagos,
          ventaSinPagos: sinPagos ? { id: "v1", folio: "I0000", fecha: "2026-11-21", medioPago: "Transferencia", total: 1500 } : null,
          previews,
        });
      }
      if (url.startsWith("/api/admin/pagos") && init?.method === "POST") {
        anota(`POST pagos: ${String(init.body)}`);
        actual = "liquidada";
        return json({ ok: true, saldo: 0, liquidada: true });
      }
      if (url.startsWith("/api/")) return json({ musicos: [], onda: null });
      return original(input, init);
    };
    // El modal pide sus datos al montarse: sólo se monta cuando el `fetch` simulado ya está puesto.
    const t = setTimeout(() => setListo(true), 0);
    return () => { clearTimeout(t); window.fetch = original; window.confirm = confirmOriginal; };
  }, [escenario]);

  return (
    <div className="min-h-screen bg-lgb-black p-4 text-white">
      <pre className="text-[10px] text-white/50 whitespace-pre-wrap break-all" id="log">{log.join("\n")}</pre>
      {listo && <EntregaModal proyectoId="p1" tareaId={null} onCerrar={() => {}} />}
    </div>
  );
}

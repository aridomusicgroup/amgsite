"use client";
import { useEffect, useRef, useState } from "react";
import { DetallesProyecto } from "@/components/cuenta/DetallesProyecto";
import {
  aplicarEdicionCliente,
  armarVista,
  MAX_NOTAS_PROYECTO,
  MAX_NOTAS_TEMA,
  type FilaProyectoDetalles,
  type FilaTemaDetalles,
} from "@/lib/detalles-cliente";

/**
 * Banco de pruebas visual de "Detalles de tu proyecto" (lo que ve el cliente en
 * /cuenta/pedido/<id>). Las llamadas a /api/cuenta/pedido/<id>/detalles se
 * contestan aquí mismo con las MISMAS reglas puras que usa el servidor
 * (aplicarEdicionCliente + armarVista), así se puede probar guardar, rechazos y
 * bloqueos sin sesión y sin base. En producción no existe.
 */

interface Caso {
  id: string;
  nombre: string;
  tipoLabel: string;
  disponible: boolean;
  proyecto: FilaProyectoDetalles;
  temas: FilaTemaDetalles[];
}

const base: FilaProyectoDetalles = {
  titulo: "Mi primera rola", tipo: "beat_personalizado", estado: "cola",
  tonalidad: null, bpm: null, compas: null, brief_cliente: null, campos_cliente: [],
  fecha_entrega: "2026-12-22", detalles_cliente_at: null,
};
const tema = (id: string, titulo: string, extra: Partial<FilaTemaDetalles> = {}): FilaTemaDetalles => ({
  id, titulo, tonalidad: null, bpm: null, compas: null, notas_cliente: null, campos_cliente: [], ...extra,
});

const CASOS: Caso[] = [
  {
    id: "a", nombre: "Beat · en cola · vacío", tipoLabel: "Beat personalizado", disponible: true,
    proyecto: { ...base }, temas: [],
  },
  {
    id: "b", nombre: "Beat · el estudio ya puso el BPM · fecha visible", tipoLabel: "Beat personalizado", disponible: true,
    proyecto: { ...base, titulo: "Corrido tumbado", entrega_visible_cliente: true, bpm: 140, tonalidad: "Am", campos_cliente: ["tonalidad"], brief_cliente: "Quiero algo oscuro, tipo Peso Pluma." },
    temas: [],
  },
  {
    id: "c", nombre: "EP · 3 canciones", tipoLabel: "EP", disponible: true,
    proyecto: { ...base, titulo: "Noches de Culiacán", tipo: "ep", brief_cliente: "Disco conceptual: una noche, tres ciudades." },
    temas: [
      tema("t1", "Madrugada", { bpm: 96, compas: "4/4" }),
      tema("t2", "Sin rumbo"),
      tema("t3", "Amanecer", { bpm: 128, tonalidad: "Em", compas: "6/8", campos_cliente: ["bpm", "tonalidad", "compas"], notas_cliente: "Que arranque con el trombón." }),
    ],
  },
  {
    id: "d", nombre: "Beat · ya en producción (tempo cerrado)", tipoLabel: "Beat personalizado", disponible: true,
    proyecto: { ...base, titulo: "Rola en proceso", estado: "produccion", bpm: 132, campos_cliente: ["bpm"], brief_cliente: "Referencia: la de Junior H." },
    temas: [],
  },
  {
    id: "e", nombre: "SQL sin correr (solo lectura)", tipoLabel: "Beat personalizado", disponible: false,
    proyecto: { ...base, titulo: "Sin SQL", bpm: 120 }, temas: [],
  },
];

type Estado = Record<string, { proyecto: FilaProyectoDetalles; temas: FilaTemaDetalles[] }>;

export function DetallesHarness() {
  const [activo, setActivo] = useState(CASOS[0].id);
  const filas = useRef<Estado>(Object.fromEntries(CASOS.map((c) => [c.id, { proyecto: c.proyecto, temas: c.temas }])));

  useEffect(() => {
    const original = window.fetch;
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const m = /\/api\/cuenta\/pedido\/([^/]+)\/detalles$/.exec(url);
      if (!m || init?.method !== "PATCH") return original(input, init);
      const caso = CASOS.find((c) => c.id === decodeURIComponent(m[1]));
      if (!caso) return Response.json({ error: "No encontrado" }, { status: 404 });
      await new Promise((r) => setTimeout(r, 450));

      const body = JSON.parse(String(init.body ?? "{}")) as {
        proyecto?: Record<string, unknown>; temas?: ({ id: string } & Record<string, unknown>)[];
      };
      const fila = filas.current[caso.id];
      const rechazados: { campo: string; motivo: string; tema: string | null }[] = [];
      let guardados = 0;

      if (body.proyecto) {
        const p = fila.proyecto;
        const r = aplicarEdicionCliente({
          actual: { tonalidad: p.tonalidad, bpm: p.bpm === null ? null : Number(p.bpm), compas: p.compas, notas: p.brief_cliente, camposCliente: p.campos_cliente ?? [] },
          estado: p.estado, cambios: body.proyecto, maxNotas: MAX_NOTAS_PROYECTO,
        });
        const { notas, ...resto } = r.patch;
        fila.proyecto = { ...p, ...resto, ...(notas !== undefined ? { brief_cliente: notas as string | null } : {}), campos_cliente: r.camposCliente };
        guardados += r.cambios.length;
        rechazados.push(...r.rechazados.map((x) => ({ ...x, tema: null })));
      }
      for (const cambio of body.temas ?? []) {
        const i = fila.temas.findIndex((t) => t.id === cambio.id);
        if (i < 0) continue;
        const t = fila.temas[i];
        const r = aplicarEdicionCliente({
          actual: { tonalidad: t.tonalidad, bpm: t.bpm === null ? null : Number(t.bpm), compas: t.compas, notas: t.notas_cliente, camposCliente: t.campos_cliente ?? [] },
          estado: fila.proyecto.estado, cambios: cambio, maxNotas: MAX_NOTAS_TEMA,
        });
        const { notas, ...resto } = r.patch;
        fila.temas = fila.temas.map((x, j) => (j === i ? { ...x, ...resto, ...(notas !== undefined ? { notas_cliente: notas as string | null } : {}), campos_cliente: r.camposCliente } : x));
        guardados += r.cambios.length;
        rechazados.push(...r.rechazados.map((x) => ({ ...x, tema: t.titulo })));
      }
      if (guardados) fila.proyecto = { ...fila.proyecto, detalles_cliente_at: new Date().toISOString() };

      const vista = armarVista({ proyecto: fila.proyecto, temas: fila.temas, disponible: caso.disponible });
      return Response.json({ ok: true, vista, rechazados, guardados });
    };
    return () => { window.fetch = original; };
  }, []);

  const caso = CASOS.find((c) => c.id === activo) ?? CASOS[0];
  const fila = filas.current[caso.id];
  const vista = armarVista({ proyecto: fila.proyecto, temas: fila.temas, disponible: caso.disponible });

  return (
    <main className="min-h-screen bg-black text-white px-4 py-6 sm:py-10">
      <div className="mx-auto max-w-2xl">
        <p className="text-[11px] text-white/40 mb-2">Banco de pruebas · /cuenta/pedido/&lt;id&gt; · el guardado se simula en el navegador</p>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Escenario">
          {CASOS.map((c) => (
            <button
              key={c.id} role="tab" aria-selected={c.id === activo} onClick={() => setActivo(c.id)}
              className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${c.id === activo ? "border-lgb-red bg-lgb-red/15 text-white" : "border-white/10 text-white/55 hover:text-white"}`}
            >
              {c.nombre}
            </button>
          ))}
        </div>
        <DetallesProyecto key={caso.id} pedidoId={caso.id} vista={vista} tipoLabel={caso.tipoLabel} />
      </div>
    </main>
  );
}

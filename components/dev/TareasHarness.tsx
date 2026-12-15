"use client";
import { useState } from "react";
import { TareasTab } from "@/components/admin/proyecto-detalle/TareasTab";
import type { ProyectoDetalle, ProyectoTarea, SubTarea } from "@/lib/erp-data";
import { otrosTemasCon } from "@/lib/instrumento-grabar";

/**
 * Sólo para desarrollo (ver app/dev/tareas). Datos de ejemplo con la forma real
 * de TRiP MX y respuestas falsas para lo que la ventana pide al servidor.
 */

const equipo = [
  { id: "e-eliud", nombre: "Eliud Rocha" },
  { id: "e-luis", nombre: "Luis Rocha" },
  { id: "e-diego", nombre: "Diego" },
];
const RESP: Record<string, string> = { "e-eliud": "Eliud Rocha", "e-luis": "Luis Rocha", "e-diego": "Diego" };

const PASOS: [string, string][] = [
  ["Maqueta recibida", "e-eliud"], ["Grabar Tololoche", "e-luis"], ["Grabar Bajo", "e-eliud"],
  ["Grabar Armonía de 6", "e-eliud"], ["Grabar Requinto", "e-eliud"], ["Grabar Charchetas", "e-eliud"],
  ["Grabar Trombón", "e-luis"], ["Grabar Voces", "e-luis"], ["Editar y cuantizar", "e-diego"],
  ["Mezclar", "e-luis"], ["Masterizar", "e-luis"], ["Aprobada", "e-luis"], ["Subir a Drive", "e-luis"],
];

function tema(id: string, titulo: string, orden: number, ficha: Partial<ProyectoTarea>, hechas = 1): ProyectoTarea {
  const subtareas: SubTarea[] = PASOS.map(([t, r], i) => ({
    id: `${id}-s${i}`, titulo: t, hecho: i < hechas, orden: i, responsable_id: r, responsable: RESP[r],
    paso: t === "Aprobada" ? "aprobacion" : t === "Subir a Drive" ? "entrega" : null,
    // Algunos pasos con día (uno ya pasado) para ver cómo se pintan.
    fecha: i === hechas ? "2026-12-12" : i === hechas + 1 ? "2026-12-18" : null,
  }));
  return {
    id, titulo, hecho: false, responsable: "Eliud Rocha", responsable_id: "e-eliud", orden,
    notas: null, fecha: null, link_post: null, metricas: null, visible_cliente: true, revision: 0,
    es_cancion: true, tonalidad: null, bpm: null, compas: null, notas_cliente: null, campos_cliente: [],
    paso: null, entrega: null, subtareas, ...ficha,
  };
}

const tareas = [
  tema("t-kh", "LA KHABALAH", 0, { tonalidad: "Em", bpm: 202, compas: "3/4" }),
  tema("t-ef", "EFÍMERO", 1, {
    notas: "Referencia en el Drive", bpm: 123, campos_cliente: ["bpm"],
    notas_cliente: "Quiero que arranque solo con el trombón y que el coro sea más abierto. Referencia: Gerardo Ortiz - Hasta Que Salga el Sol.",
  }, 0),
  tema("t-pr", "PROFECÍA", 2, { fecha: "2026-09-20" }),
];

const proyecto = {
  id: "p-trip", clase: "produccion", tipo: "ep", progreso: 8, tareas,
} as unknown as ProyectoDetalle;

// Los que tienen portal (como Ajustes → Músicos).
const musicos = [
  { id: "m-diego", nombre: "Diego guerra", instrumentos: ["Trombon"] },
  { id: "m-jorge", nombre: "Jorge Orlando", instrumentos: ["Trombón"] },
  { id: "m-martin", nombre: "Martin Montijo", instrumentos: ["Charchetas"] },
];

// Los de la venta, como en el EP de Alfred: dos trombones, y Charly sin portal.
const DE_VENTA = [
  { id: "m-adal", nombre: "Adal Oche", instrumento: "Tololoche", tienePortal: false },
  { id: "m-charly", nombre: "Charly", instrumento: "Trombón", tienePortal: false },
  { id: "m-martin", nombre: "Martin Montijo", instrumento: "Charchetas", tienePortal: true },
  { id: "m-diego", nombre: "Diego guerra", instrumento: "Trombon", tienePortal: true },
];
const FICHA: Record<string, { nombre: string; email: string | null; portal_activo: boolean }> = {
  "m-adal": { nombre: "Adal Oche", email: "adal@example.com", portal_activo: false },
  "m-charly": { nombre: "Charly", email: "charly@example.com", portal_activo: false },
  "m-martin": { nombre: "Martin Montijo", email: null, portal_activo: true },
  "m-diego": { nombre: "Diego guerra", email: "diego@example.com", portal_activo: true },
  "m-jorge": { nombre: "Jorge Orlando", email: "jorge@example.com", portal_activo: true },
};

type AsigBanco = { id: string; musico_id: string; tarea_id: string | null; instrumento: string; nota: string | null; estado: string; musicos: (typeof FICHA)[string] };
const asig = (id: string, musico: string, tema: string, instrumento: string, estado = "pendiente"): AsigBanco =>
  ({ id, musico_id: musico, tarea_id: tema, instrumento, nota: null, estado, musicos: FICHA[musico] });

// Como lo dejó la venta: colgado del tema. "Grabar Bajo" no tiene a nadie;
// la de Tuba no tiene subtarea (sale en "Músicos sin su subtarea").
let ASIGNACIONES: AsigBanco[] = [
  asig("a1", "m-adal", "t-kh", "Tololoche"),
  asig("a2", "m-charly", "t-kh", "Trombón"),
  asig("a3", "m-martin", "t-kh", "Charchetas", "entregado"),
  asig("a4", "m-martin", "t-ef", "Charchetas"),
  asig("a5", "m-jorge", "t-pr", "Tuba"),
];

// Las llamadas al panel se contestan aquí: nada sale a la base. Las asignaciones
// sí se guardan en memoria, para ver el renglón cambiar al asignar o quitar.
if (typeof window !== "undefined" && !(window as unknown as { __banco?: boolean }).__banco) {
  (window as unknown as { __banco?: boolean }).__banco = true;
  const real = window.fetch.bind(window);
  const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json" } });
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/api/admin/musico-asignaciones")) {
      const metodo = init?.method ?? "GET";
      if (metodo === "DELETE") {
        const id = new URL(url, location.href).searchParams.get("id");
        ASIGNACIONES = ASIGNACIONES.filter((a) => a.id !== id);
        return json({ ok: true });
      }
      if (metodo === "POST") {
        const b = JSON.parse(String(init?.body ?? "{}"));
        if (ASIGNACIONES.some((a) => a.musico_id === b.musico_id && a.tarea_id === b.tarea_id)) {
          return json({ error: "Ya está asignado a ese tema." }, 409);
        }
        const destinos = [b.tarea_id as string, ...(b.en_todos_los_temas
          ? otrosTemasCon(tareas, ASIGNACIONES, b.tarea_id, b.instrumento, b.musico_id).map((t) => t.id) : [])];
        ASIGNACIONES = [...ASIGNACIONES, ...destinos.map((t, i) => asig(`n${Date.now()}${i}`, b.musico_id, t, b.instrumento))];
        const temas = destinos.map((id) => tareas.find((t) => t.id === id)?.titulo ?? id);
        return json({ ok: true, avisado: b.avisar ? FICHA[b.musico_id]?.email : null, sinPortal: !FICHA[b.musico_id]?.portal_activo, temas });
      }
      return json({ asignaciones: ASIGNACIONES, huerfanos: [] });
    }
    if (url.includes("/api/admin/musicos-de-venta")) return json({ musicos: DE_VENTA });
    if (url.includes("/api/admin/")) return json({ ok: true });
    return real(input, init);
  };
}

export function TareasHarness() {
  const [claro, setClaro] = useState(false);
  return (
    <div className={`min-h-screen ${claro ? "panel-light" : ""} bg-lgb-black text-white p-5 sm:p-8`}>
      <button onClick={() => setClaro((c) => !c)} className="mb-4 text-xs text-white/50 underline cursor-pointer">
        Banco de pruebas · cambiar a modo {claro ? "oscuro" : "claro"}
      </button>
      <h1 className="font-coolvetica text-3xl sm:text-4xl">TRiP MX 🇲🇽</h1>
      <p className="text-white/40 text-sm mb-6">P0065 · EP · Producción · Juanjo Pemberthy</p>
      <TareasTab proyecto={proyecto} equipo={equipo} recordatorios={{}} miId={null} musicos={musicos} />
    </div>
  );
}

"use client";

import { ProduccionBoard } from "@/components/admin/ProduccionBoard";
import type { Proyecto } from "@/lib/erp-data";

// Columnas con alturas MUY distintas a propósito: "En cola" larga, "Revisión"
// con uno solo y "Entregado" vacía, para ver que el alto siga a la que ves.
const REPARTO: Array<[string, number]> = [["cola", 9], ["produccion", 3], ["revision", 1]];

function proyectoDe(estado: string, i: number): Proyecto {
  return {
    id: `${estado}-${i}`, folio: `P0${100 + i}`, clase: "produccion",
    titulo: `${estado.toUpperCase()} ${i + 1}`, tipo: "produccion", estado, prioridad: "media",
    contacto: "Cliente de prueba", contacto_id: null,
    venta_id: null, ventaTotal: 0, ventaSaldo: 0, ventaSinPagos: false,
    responsable: null, responsable_id: null, responsables: [], responsablesNombres: [],
    fecha_inicio: null, fecha_entrega: null, fecha_entrega_real: null, fechaVenta: null, creado: "2026-12-01",
    brief: null, entregable_url: null, notas: null, tonalidad: null, bpm: null, compas: null,
    brief_cliente: null, campos_cliente: [], detalles_cliente_at: null, detalles_avisado_at: null,
    acuerdo_pendiente: false, entrega_visible_cliente: false, drive_folder_id: null,
    plataforma: null, fecha_publicacion: null, link_post: null, metricas: null,
    progreso: 0, revisionActual: 0, tareas: [],
  };
}

const PROYECTOS = REPARTO.flatMap(([estado, n]) => Array.from({ length: n }, (_, i) => proyectoDe(estado, i)));

export function TableroHarness() {
  return (
    // Mismo margen que el <main> del panel (p-5 / pb-32 en celular) para que lo
    // que se pruebe aquí sea lo que se ve allá.
    <div className="min-h-screen bg-lgb-black text-white p-5 sm:p-8 pb-32">
      <h1 className="font-coolvetica text-3xl mb-6">Producción</h1>
      <ProduccionBoard proyectos={PROYECTOS} equipo={[]} clientes={[]} ventas={[]} isAdmin={false} />
      <p id="pie" className="mt-4 text-white/40 text-xs">— fin de la página —</p>
    </div>
  );
}

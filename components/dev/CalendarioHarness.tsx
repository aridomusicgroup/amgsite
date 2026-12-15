"use client";
import { ProduccionBoard } from "@/components/admin/ProduccionBoard";
import type { Proyecto } from "@/lib/erp-data";

/**
 * Sólo para desarrollo (ver app/dev/calendario). Tres proyectos con tareas,
 * pasos de un tema y entregas en los próximos días, para ver en el Calendario
 * de qué proyecto es cada cosa.
 */

const dia = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

const tarea = (id: string, titulo: string, fecha: string | null, extra: Record<string, unknown> = {}) => ({
  id, titulo, fecha, hecho: false, responsable: "Luis Rocha", responsable_id: "u-luis", es_cancion: false, subtareas: [], ...extra,
});

const paso = (id: string, titulo: string, fecha: string | null, responsable = "Eliud Rocha") =>
  ({ id, titulo, fecha, hecho: false, responsable, responsable_id: "u-eliud", orden: 0, paso: null });

const proyecto = (id: string, folio: string, titulo: string, tipo: string, entrega: string | null, tareas: unknown[]): Proyecto => ({
  id, folio, titulo, clase: "produccion", tipo, estado: "produccion", prioridad: "media", contacto: "Cliente",
  responsable: "Luis Rocha", responsable_id: "u-luis", responsables: ["u-luis"], responsablesNombres: ["Luis Rocha"],
  tareas, progreso: 0, revisionActual: 0, ventaSaldo: 0, ventaSinPagos: false, ventaTotal: 0, venta_id: "v",
  fecha_entrega: entrega, fechaVenta: null, creado: dia(-10),
}) as unknown as Proyecto;

const PROYECTOS = [
  proyecto("p-ep", "P0105", "PERO NO DESTRUIDO", "ep", dia(12), [
    tarea("t-cach", "CACHORRAS", null, { es_cancion: true, subtareas: [paso("s1", "Mezclar", dia(0), "Luis Rocha"), paso("s2", "Masterizar", dia(2))] }),
    tarea("t-luna", "COMO LA LUNA", null, { es_cancion: true, subtareas: [paso("s3", "Grabar Requinto", dia(1))] }),
  ]),
  proyecto("p-negro", "P0110", "DE NEGRO", "beat_personalizado", dia(5), [
    tarea("t1", "Mezclar", dia(0)),
    tarea("t2", "Mandar previo", dia(1), { hecho: true }),
  ]),
  proyecto("p-palacio", "P0111", "PALACIO PRIVADO DE LOS ALTOS DE JALISCO", "beat_personalizado", dia(3), [
    tarea("t3", "Grabar voces", dia(0), { responsable: "Rodrigo" }),
  ]),
];

export function CalendarioHarness() {
  return (
    <div className="min-h-screen bg-[#0a0a0a] p-4 text-white sm:p-8">
      <p className="mb-4 text-[11px] text-white/30">Banco de pruebas · Producción → Calendario</p>
      <ProduccionBoard proyectos={PROYECTOS} equipo={[]} clientes={[]} ventas={[]} isAdmin />
    </div>
  );
}

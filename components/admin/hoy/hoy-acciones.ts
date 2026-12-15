"use client";

import { toast } from "@/lib/toast";
import { atenderRespuesta } from "@/lib/entrega-cliente";
import { fechaCorta } from "@/lib/radar";

// Lo que la pantalla Hoy le pide al servidor. Ninguna de estas llamadas es
// nueva: palomear y mover de día van por la MISMA API del tablero (así se
// disparan igual la pregunta de pago al músico, el previo y la entrega), y
// mover un seguimiento va por la misma del CRM.

const json = (method: string, body: unknown): RequestInit => ({
  method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});

async function errorDe(r: Response, porDefecto: string): Promise<string> {
  try { return (await r.json()).error || porDefecto; } catch { return porDefecto; }
}

/** Un paso de un tema de EP/álbum es una subtarea: va por su propia API (que hace las mismas preguntas). */
const apiDe = (esPaso: boolean) => (esPaso ? "/api/admin/proyecto-subtareas" : "/api/admin/proyecto-tareas");

/** Palomear una tarea. Devuelve false si no se guardó (para deshacer lo optimista). */
export async function palomear(tareaId: string, esPaso = false): Promise<boolean> {
  try {
    const r = await fetch(apiDe(esPaso), json("PATCH", { id: tareaId, hecho: true }));
    if (!r.ok) throw new Error(await errorDe(r, "No se pudo guardar"));
    // Si era un "Grabar X", pregunta si se le paga al músico; si era la última, abre la entrega.
    void atenderRespuesta(r);
    return true;
  } catch (e) {
    toast(`⚠️ ${e instanceof Error ? e.message : "No se pudo guardar"}`);
    return false;
  }
}

/** Darle día a una tarea (hoy, mañana…). */
export async function ponerDia(tareaId: string, fecha: string, esPaso = false): Promise<boolean> {
  try {
    const r = await fetch(apiDe(esPaso), json("PATCH", { id: tareaId, fecha }));
    if (!r.ok) throw new Error(await errorDe(r, "No se pudo mover"));
    return true;
  } catch (e) {
    toast(`⚠️ ${e instanceof Error ? e.message : "No se pudo mover"}`);
    return false;
  }
}

/** Esconder un aviso del radar 3 o 7 días (sólo para quien lo pospone). */
export async function posponerAviso(clave: string, dias: 3 | 7): Promise<boolean> {
  try {
    const r = await fetch("/api/admin/radar", json("POST", { clave, dias }));
    if (!r.ok) throw new Error(await errorDe(r, "No se pudo posponer"));
    toast(dias === 3 ? "↪ Vuelve en 3 días" : "↪ Vuelve en una semana");
    return true;
  } catch (e) {
    toast(`⚠️ ${e instanceof Error ? e.message : "No se pudo posponer"}`);
    return false;
  }
}

/**
 * Seguimientos: se mueven o se cierran DE VERDAD en el CRM (no se esconden).
 * Esconderlos sólo aquí dejaría la fecha vencida en Clientes y en el aviso de
 * las 9 am, que no saben nada de lo pospuesto.
 */
export async function moverSeguimiento(contactoId: string, accion: string | null, fecha: string | null): Promise<boolean> {
  try {
    const r = await fetch("/api/admin/crm-seguimiento", json("PATCH", { id: contactoId, proxima_accion: accion, proxima_fecha: fecha }));
    if (!r.ok) throw new Error(await errorDe(r, "No se pudo guardar el seguimiento"));
    toast(fecha ? `↪ Seguimiento movido al ${fechaCorta(fecha)}` : "✓ Seguimiento cerrado");
    return true;
  } catch (e) {
    toast(`⚠️ ${e instanceof Error ? e.message : "No se pudo guardar el seguimiento"}`);
    return false;
  }
}

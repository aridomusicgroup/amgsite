import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Ventas que el cliente NO ha pagado (`ventas.pago_pendiente`).
 *
 * El panel da por cobrada al 100% una venta sin renglones en `pagos` (regla
 * histórica: licencias instantáneas y ventas viejas capturadas sin pagos). Pero
 * cuando alguien borra el ÚNICO pago de una venta porque en realidad no se
 * cobró —I0146 de Emilio: el pago era el finiquito de su proyecto anterior—,
 * esa regla la volvía a dar por pagada. Estas ventas se tratan como si tuvieran
 * pagos por $0: deben el total en el saldo, la cobranza, la entrega y finanzas.
 *
 * Sin la columna (SQL sin correr) devuelve vacío: la regla de siempre.
 */
export async function ventasPagoPendiente(sb: SupabaseClient): Promise<Set<string>> {
  const { data, error } = await sb.from("ventas").select("id").eq("pago_pendiente", true);
  if (error || !data) return new Set();
  return new Set(data.map((r) => r.id as string));
}

/**
 * En qué ORDEN se leen los datos de la página del pedido (/cuenta/pedido/[id]).
 *
 * Cada lectura espera a otra sólo cuando DEBE. Son tres etapas:
 *
 *   1. En paralelo, lo que únicamente LEE y no depende de nada más: los acuerdos
 *      pendientes, el avance, los comentarios y los detalles del proyecto.
 *      Si hay un acuerdo sin firmar —o el pedido no es suyo— se corta aquí:
 *      a quien no puede ver la página no se le libera nada ni se le manda correo.
 *
 *   2. La entrega, sola. Si el cliente ya liquidó, aquí se LIBERAN los
 *      entregables retenidos (y sale el correo de "tu entrega está lista").
 *
 *   3. En paralelo, lo que depende de que esa liberación ya haya ocurrido: los
 *      renders compartidos y los que "se están preparando" (un entregable listo
 *      pero sin compartir cuenta como en preparación hasta que se libera).
 *
 * NO juntar las etapas 2 y 3: el cliente que vuelve justo después de pagar vería
 * su página sin los archivos —y con la tarjeta de "preparando"— hasta recargar.
 * Lo cubre `pedido-carga.test.mjs`.
 *
 * Aquí no hay acceso a datos: cada fuente llega ya armada, así que el orden se
 * puede probar sin base de datos. Cada fuente lleva su propio tipo (D, C, V, E,
 * R, N) para que la página conserve los tipos de lo que lee.
 */

export interface FuentesPedido<D, C, V, E, R, N> {
  /** Acuerdos que el cliente todavía no firma (vacío = ninguno). */
  acuerdosPendientes: () => Promise<readonly unknown[]>;
  /** El pedido con su avance; `null` si no es suyo. */
  detalle: () => Promise<D | null>;
  comentarios: () => Promise<C>;
  detallesProyecto: () => Promise<V>;
  /** Puede LIBERAR entregas (efecto: base de datos y correo). */
  entrega: () => Promise<E>;
  renders: () => Promise<R>;
  enCurso: () => Promise<N>;
}

export type CargaPedido<D, C, V, E, R, N> =
  | { sinAcceso: true }
  | { sinAcceso: false; detalle: D; comentarios: C; detallesProyecto: V; entrega: E; renders: R; enCurso: N };

/**
 * Lee todo lo que pinta la página, respetando el orden de arriba.
 * `sinAcceso: true` = hay que mandarlo a /cuenta (acuerdo pendiente o pedido ajeno).
 * Un error en cualquier lectura sale tal cual: no se esconde como "vacío".
 */
export async function cargarPedido<D, C, V, E, R, N>(
  f: FuentesPedido<D, C, V, E, R, N>,
): Promise<CargaPedido<D, C, V, E, R, N>> {
  const [pendientes, detalle, comentarios, detallesProyecto] = await Promise.all([
    f.acuerdosPendientes(),
    f.detalle(),
    f.comentarios(),
    f.detallesProyecto(),
  ]);
  if (pendientes.length > 0 || detalle === null) return { sinAcceso: true };

  const entrega = await f.entrega();
  const [renders, enCurso] = await Promise.all([f.renders(), f.enCurso()]);

  return { sinAcceso: false, detalle, comentarios, detallesProyecto, entrega, renders, enCurso };
}

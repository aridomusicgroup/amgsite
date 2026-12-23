/**
 * Qué asignaciones siguen saliendo en el portal del músico (/musico).
 *
 * El portal es su lista de PENDIENTES. Antes una canción seguía ahí hasta que
 * el proyecto se cerraba —semanas después— y se medía "entregado" por lo que
 * ÉL subía. A Charly lo graba y lo sube Diego guerra: con esa regla sus diez
 * canciones salían pendientes para siempre aunque todas estuvieran grabadas.
 *
 * Ahora lo que manda es la tarea (o la subtarea del tema) "Grabar X": en
 * cuanto se palomea, la canción se va, la haya subido quien la haya subido.
 *
 * Módulo puro, sin imports: lo usan el servidor, el navegador y `npm test`.
 */

export interface ArchivoVisible {
  clase: string;
  importado_at: string | null;
  aprobado_at: string | null;
}

/**
 * Si el músico todavía puede quitar ese archivo desde su portal: una pista,
 * hasta que entra al proyecto de REAPER; un previo, hasta que se aprueba.
 */
export function esQuitable(a: ArchivoVisible): boolean {
  return a.clase === "stem" ? !a.importado_at : !a.aprobado_at;
}

/**
 * ¿Sale esta asignación en su portal?
 *
 * Lo que falta grabar, siempre. Lo ya grabado se va, salvo que le quede algo
 * suyo por quitar: la subida misma palomea "Grabar X", y sin esta excepción la
 * tarjeta desaparecería en el instante en que sube, sin dejarle corregir un
 * archivo equivocado. Y con una corrección sin responder, vuelve aunque ya esté
 * grabada: es justo el caso de un cambio que pidió el cliente.
 */
export function quedaEnPortal(
  grabada: boolean, archivos: readonly ArchivoVisible[], porCorregir = false,
): boolean {
  return porCorregir || !grabada || archivos.some(esQuitable);
}

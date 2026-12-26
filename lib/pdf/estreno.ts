/**
 * Día en que el sitio estrena Arido Studios. Los PDF no se guardan: se vuelven a
 * armar cada vez que alguien los abre, y uno ya firmado no puede cambiar de cara.
 * Por eso lo emitido antes de este día conserva el diseño con el que se mandó.
 */
export const ESTRENO_STUDIOS = new Date("2026-12-25T23:20:00-06:00");

/**
 * Cotizaciones de antes del estreno que seguían vigentes y sin aceptar: el dueño
 * pidió pasarlas al diseño nuevo. Van por folio y no por estado para que no
 * regresen al diseño anterior cuando el cliente las acepte.
 */
const COTIZACIONES_PASADAS: ReadonlySet<string> = new Set([
  "COT-0140", "COT-0141", "COT-0143", "COT-0146", "COT-0147", "COT-0148", "COT-0149",
]);

export function esDeStudios(fecha: Date, folio?: string): boolean {
  return fecha >= ESTRENO_STUDIOS || (folio !== undefined && COTIZACIONES_PASADAS.has(folio));
}

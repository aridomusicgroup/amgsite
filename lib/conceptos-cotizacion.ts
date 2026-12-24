/**
 * Qué conceptos de una cotización salieron del catálogo, al convertirla en venta.
 *
 * De aquí depende si el proyecto nace con la plantilla de tareas (hay paquete) o
 * con una tarea por concepto ("Libre"). Un paquete se reconoce aunque le hayan
 * añadido algo al nombre: "Paquete Empedes (En vivo)" comparado exacto caía en
 * Libre, y 602 nació con una sola tarea, sin instrumentos ni pagos a músicos.
 * Es la misma regla con la que `inferirInstrumentos` ya deduce los instrumentos.
 */
export function clasificarConceptos(
  conceptos: string[],
  catalogo: { group: string; label: string }[],
): { hayPaquete: boolean; libres: string[] } {
  const limpio = (t: string) => (t || "").trim().toLowerCase();
  const paquetes = catalogo.filter((x) => x.group === "Paquetes").map((x) => limpio(x.label)).filter(Boolean);
  const exactos = new Set(catalogo.map((x) => limpio(x.label)));
  const esPaquete = (c: string) => paquetes.some((p) => limpio(c).includes(p));
  return {
    hayPaquete: conceptos.some(esPaquete),
    libres: conceptos.filter((c) => !exactos.has(limpio(c)) && !esPaquete(c)),
  };
}

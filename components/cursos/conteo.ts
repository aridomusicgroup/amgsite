/** "104 lecciones, 20 Datos Crack y 5 evaluaciones". Vacío si aún no hay nada publicado. */
export function conteoTexto(c: { lecciones: number; capsulas: number; evaluaciones: number }, revisiones = 0): string {
  const partes = [
    c.lecciones > 0 && `${c.lecciones} lecciones`,
    c.capsulas > 0 && `${c.capsulas} Datos Crack`,
    c.evaluaciones > 0 && `${c.evaluaciones} evaluaciones`,
    revisiones > 0 && (revisiones === 1 ? "1 revisión personal" : `${revisiones} revisiones personales`),
  ].filter((x): x is string => Boolean(x));
  return new Intl.ListFormat("es", { type: "conjunction" }).format(partes);
}

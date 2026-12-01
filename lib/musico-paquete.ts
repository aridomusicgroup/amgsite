/**
 * Cuál ZIP "para grabar" le toca a cada músico.
 *
 * Módulo puro, sin imports: lo usan el correo, el portal y `npm test`.
 *
 * Cuando el estudio manda un previo con "incluir proyecto de REAPER", `reaper-sync`
 * arma un zip POR INSTRUMENTO y lo sube junto al previo, en el mismo trabajo
 * (`render_jobs.drive_urls`). Con varios músicos en una venta, cada uno debe
 * recibir el de su instrumento: el trombonista no tiene por qué ver las pistas
 * de las charchetas.
 *
 * El nombre del zip es lo único que une los dos lados —
 * `<TEMA> <bpm>bpm <tono> - PARA GRABAR <INSTRUMENTO>.zip`, ver `nombreZip` en
 * `reaper-sync/proyecto-musico.js`—, así que la comparación vive aquí y usa la
 * MISMA limpieza que `soloAscii` allá. Si una cambia, la otra y sus pruebas deben
 * cambiar juntas: un instrumento como "Voz/Coros" arma el zip pero, sin esa
 * paridad, no empataría y el músico se quedaría sin proyecto sin ningún aviso.
 */

/** Un archivo del trabajo, como lo guarda `render_jobs.drive_urls`. */
export interface ArchivoDeDrive {
  archivo?: string;
  id?: string;
}

/**
 * Sin acentos, sin lo que Windows no admite en un nombre de archivo, con los
 * espacios juntos, y en minúsculas. Espejo de `soloAscii` (reaper-sync).
 */
export const ascii = (s: string): string =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .replace(/[\\/:*?"<>|¿¡]/g, "")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const MARCA = "para grabar";

/** ¿Este nombre es de un proyecto para grabar? (y no del previo, que también viaja ahí) */
export function esPaquete(nombre: string | null | undefined): boolean {
  const n = ascii(nombre ?? "");
  return n.endsWith(".zip") && n.includes(MARCA);
}

/**
 * El paquete de ese instrumento, o null.
 *
 * Sin instrumento NUNCA se adivina, ni siquiera con un solo zip: ése sería el
 * proyecto de otro músico (un miembro del grupo sin instrumento, o un reenvío
 * con el campo vacío). Darle ninguno es mejor que darle el que no es.
 */
export function elegirPaquete(
  driveUrls: readonly ArchivoDeDrive[] | null | undefined,
  instrumento: string | null | undefined,
): { archivo: string; id: string } | null {
  const quien = ascii(instrumento ?? "");
  if (!quien) return null;
  return (
    (driveUrls ?? [])
      .filter((a): a is { archivo: string; id: string } => Boolean(a?.id) && esPaquete(a?.archivo))
      .find((a) => ascii(a.archivo).endsWith(`${MARCA} ${quien}.zip`)) ?? null
  );
}

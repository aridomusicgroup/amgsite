/**
 * Los enlaces que lleva el correo del previo que se le manda a un músico.
 *
 * Módulo puro, sin imports: lo usan el correo, el portal y `npm test`.
 *
 * Hasta ahora el correo traía UN botón con el enlace "/view" de Drive, que abre
 * el visor de Drive: el músico tenía que encontrar ahí el botón de descargar, y
 * sin cuenta de Google a veces ni aparece. Ahora el correo lleva tres cosas
 * distintas, cada una para lo que de verdad se hace con ella:
 *
 *   - `descarga`   → baja el archivo directo, sin pasar por el visor.
 *   - `portal`     → escucharlo en /musico, con la nota y los datos a la vista.
 *   - `verEnDrive` → el enlace de siempre, de respaldo si la descarga falla.
 */

/** Los ids de archivo de Drive: letras, números, guion y guion bajo. */
const RE_ID = "[A-Za-z0-9_-]{10,}";

/**
 * El id de archivo de Drive de un enlace, o null si no es un enlace a un ARCHIVO
 * de Drive (carpetas, otros sitios y texto suelto no cuentan).
 */
export function idDeDrive(url: string | null | undefined): string | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.hostname !== "drive.google.com") return null;

  const enRuta = new RegExp(`^/file/d/(${RE_ID})(?:/|$)`).exec(u.pathname);
  if (enRuta) return enRuta[1];

  // /open?id=<id> y /uc?...&id=<id>
  if (u.pathname === "/open" || u.pathname === "/uc") {
    const id = u.searchParams.get("id") ?? "";
    return new RegExp(`^${RE_ID}$`).test(id) ? id : null;
  }
  return null;
}

/** Baja el archivo directo. Funciona sin cuenta de Google porque el archivo es público. */
export function descargaDirectaDrive(id: string): string {
  return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`;
}

export interface EnlacesDelPrevio {
  /** Botón principal: bajar la pista. */
  descarga: string;
  /** Escucharla en el portal; null si el músico no tiene portal prendido. */
  portal: string | null;
  /** El visor de Drive, por si la descarga directa falla. */
  verEnDrive: string;
}

export function enlacesDelPrevio(d: { url: string; portalUrl?: string | null }): EnlacesDelPrevio {
  const id = idDeDrive(d.url);
  return {
    // Si no es un enlace de Drive (el banco de pruebas pasa "#"), se respeta tal cual.
    descarga: id ? descargaDirectaDrive(id) : d.url,
    portal: d.portalUrl || null,
    verEnDrive: d.url,
  };
}

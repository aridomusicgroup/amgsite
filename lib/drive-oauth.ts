import "server-only";

/**
 * Escritura en Drive por OAuth (NO la cuenta de servicio) — una cuenta de
 * servicio tiene 0 bytes de cuota propia y no puede recibir archivos subidos
 * a menos que vivan en una Unidad Compartida (solo Workspace). En vez de eso,
 * esto actúa COMO `latinogangbeats@gmail.com` (autorizado una vez a mano),
 * usando SU cuota real. Scope `drive.file`: la app solo puede tocar carpetas y
 * archivos que ella misma creó — nunca el resto del Drive de esa cuenta.
 *
 * Separado por completo de `lib/drive-api.ts` (que sigue leyendo con la
 * cuenta de servicio, de solo lectura, para las carpetas de beats).
 */

const FOLDER_MIME = "application/vnd.google-apps.folder";

function creds(): { clientId: string; clientSecret: string; refreshToken: string } | null {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_DRIVE_REFRESH_TOKEN;
  if (!clientId || !clientSecret || !refreshToken) return null;
  return { clientId, clientSecret, refreshToken };
}

export function driveOAuthConfigured(): boolean {
  return !!creds();
}

const VARS = ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET", "GOOGLE_DRIVE_REFRESH_TOKEN"] as const;

/**
 * Qué le falta a la integración de Drive, o null si está bien.
 *
 * Existe porque "Drive no está conectado" no dice qué arreglar: no es lo mismo
 * que falte una variable en Vercel (se agrega y ya) a que Google haya revocado
 * el refresh token (hay que volver a autorizar la cuenta).
 */
export async function diagnosticoDrive(): Promise<string | null> {
  const faltan = VARS.filter((k) => !process.env[k]);
  if (faltan.length) return `Faltan variables en Vercel: ${faltan.join(", ")}`;
  if (!(await getAccessToken())) {
    const f = ultimoFallo;
    // Se dice el código de Google, no una frase genérica: `invalid_grant` y
    // `unauthorized_client` se arreglan de formas distintas.
    const porque = f ? ` [${f.error}${f.detalle ? `: ${f.detalle}` : ""}]` : "";
    return `Google rechazó el refresh token (caducó o se revocó el acceso)${porque}. Reconecta entrando a /api/admin/drive-oauth/start`;
  }
  return null;
}

let cached: { token: string; exp: number } | null = null;

/**
 * Token de acceso de corta duración (~1h). Se cachea en memoria del proceso
 * mientras no expire — cada instancia serverless lo pide de nuevo, es barato.
 */
async function getAccessToken(): Promise<string | null> {
  const c = creds();
  if (!c) return null;
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.exp > now + 60) return cached.token;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: c.refreshToken,
      client_id: c.clientId,
      client_secret: c.clientSecret,
    }),
  });
  const j = await res.json().catch(() => null);
  if (!j?.access_token) {
    // Lo que Google contesta es el ÚNICO dato que dice por qué se cayó, y
    // hasta hoy se tiraba a la basura: cuando el token murió el 9-sep no había
    // forma de saber si lo revocaron a mano, si se pasó el límite de tokens
    // por cuenta, o si tocaron el cliente de OAuth. Se quedó a puras hipótesis.
    //
    // `invalid_grant`      → caducó o lo revocaron (lo más común)
    // `unauthorized_client`→ le movieron al cliente de OAuth o al secreto
    // `invalid_client`     → el client_id/secret de Vercel ya no cuadra
    ultimoFallo = {
      error: String(j?.error ?? `HTTP ${res.status}`),
      detalle: String(j?.error_description ?? "").slice(0, 200),
      cuando: new Date().toISOString(),
    };
    return null;
  }
  ultimoFallo = null;
  cached = { token: j.access_token, exp: now + (j.expires_in || 3600) };
  return j.access_token;
}

/**
 * Por qué falló la última vez que se pidió token.
 *
 * En memoria del proceso, como el caché: una instancia serverless que acaba de
 * arrancar no lo tiene, y eso está bien — se vuelve a llenar en cuanto intenta.
 */
let ultimoFallo: { error: string; detalle: string; cuando: string } | null = null;

/** El motivo crudo de Google, para el aviso y la bitácora. */
export function falloDeDrive(): { error: string; detalle: string; cuando: string } | null {
  return ultimoFallo;
}

/**
 * El token que se le entrega AL NAVEGADOR del cliente para que suba directo a
 * Drive (sin pasar por nuestro servidor — así no hay límite de tamaño de
 * archivo de Vercel). Vive poco (el mismo ~1h de Google) y solo puede tocar
 * archivos que esta app haya creado (scope `drive.file`).
 */
export async function tokenParaNavegador(): Promise<{ accessToken: string; expiresAt: number } | null> {
  const c = creds();
  if (!c) return null;
  const token = await getAccessToken();
  if (!token || !cached) return null;
  return { accessToken: token, expiresAt: cached.exp * 1000 };
}

interface ArchivoDrive {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  createdTime?: string;
  modifiedTime?: string;
  webViewLink?: string;
  thumbnailLink?: string;
  iconLink?: string;
}

/**
 * ¿Ese id de carpeta todavía sirve?
 *
 * Los ids se cachean en `contactos.drive_folder_id` y `proyectos.drive_folder_id`
 * para no rehacer la búsqueda cada vez. El problema es que una carpeta se puede
 * borrar desde Drive y el id cacheado sigue ahí para siempre: pasó de verdad con
 * la carpeta del cliente Alfred, y a partir de ahí TODOS los renders de ese
 * cliente morían con "No se pudo resolver la carpeta del proyecto" — crear algo
 * dentro de un padre inexistente da 404 y no hay forma de que se recupere solo.
 *
 * Cuesta una llamada extra a Drive, pero solo se hace al resolver la carpeta de
 * un render o de una subida, que son operaciones de segundos, no de milisegundos.
 */
export async function carpetaExiste(id: string): Promise<boolean> {
  const token = await getAccessToken();
  if (!token) return false;
  try {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=id,trashed&supportsAllDrives=true`,
      { headers: { authorization: `Bearer ${token}` } },
    );
    if (!res.ok) return false;
    const j = (await res.json().catch(() => null)) as { id?: string; trashed?: boolean } | null;
    return Boolean(j?.id) && j?.trashed !== true;
  } catch {
    // Un fallo de red no es prueba de que la carpeta no exista, pero decir
    // "no existe" solo provoca que se vuelva a buscar por nombre — y eso
    // encuentra la de siempre. Es el lado seguro.
    return false;
  }
}

/** Busca una subcarpeta por nombre exacto dentro de `parentId`, o la crea si no existe. */
export async function buscarOCrearCarpeta(nombre: string, parentId: string | null): Promise<string | null> {
  const token = await getAccessToken();
  if (!token) return null;

  const escapado = nombre.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const padre = parentId ? `'${parentId}' in parents and ` : "";
  const q = `${padre}mimeType = '${FOLDER_MIME}' and name = '${escapado}' and trashed = false`;
  const buscar = await fetch(
    `https://www.googleapis.com/drive/v3/files?${new URLSearchParams({
      q,
      fields: "files(id,name)",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
    })}`,
    { headers: { authorization: `Bearer ${token}` } },
  );
  const encontrados = (await buscar.json().catch(() => null))?.files as Array<{ id: string }> | undefined;
  if (encontrados?.[0]?.id) return encontrados[0].id;

  const crear = await fetch("https://www.googleapis.com/drive/v3/files", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      name: nombre,
      mimeType: FOLDER_MIME,
      parents: parentId ? [parentId] : undefined,
    }),
  });
  const nueva = await crear.json().catch(() => null);
  // Sin esto el fallo era mudo: quien llama solo veía `null` y el panel decía
  // "No se pudo resolver la carpeta", que no dice nada de por qué.
  if (!nueva?.id) {
    console.error(`[drive] no se pudo crear "${nombre}" en ${parentId ?? "root"}:`, crear.status, JSON.stringify(nueva));
  }
  return nueva?.id ?? null;
}

const ARCHIVO_FIELDS = "id,name,mimeType,size,createdTime,modifiedTime,webViewLink,thumbnailLink,iconLink";

/** Lo que hay en una carpeta (solo archivos, no subcarpetas) — para pintar la lista de subidos. */
export async function archivosDeCarpeta(folderId: string): Promise<ArchivoDrive[]> {
  const token = await getAccessToken();
  if (!token) return [];
  const q = `'${folderId}' in parents and mimeType != '${FOLDER_MIME}' and trashed = false`;
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?${new URLSearchParams({
      q,
      fields: `files(${ARCHIVO_FIELDS})`,
      orderBy: "createdTime desc",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
    })}`,
    { headers: { authorization: `Bearer ${token}` } },
  );
  const j = await res.json().catch(() => null);
  return (j?.files ?? []) as ArchivoDrive[];
}

/** Misma lista, paginada — para el explorador embebido de una carpeta con muchos archivos (stems, previos). */
/**
 * Lo que hay en una carpeta, INCLUYENDO las subcarpetas.
 *
 * `archivosDeCarpetaPaginado` las excluye a propósito porque la pestaña de
 * Archivos nació para "lo que subió el cliente", que va suelto en la raíz del
 * proyecto. Pero los renders y lo que mandan los músicos viven en subcarpetas
 * (PREVIOS, ENTREGABLES, MUSICOS), así que no se veían por ningún lado.
 *
 * Las carpetas salen primero, que es como se navega.
 */
export async function contenidoDeCarpeta(
  folderId: string,
  pageToken?: string,
): Promise<{ files: ArchivoDrive[]; nextPageToken: string | null }> {
  const token = await getAccessToken();
  if (!token) return { files: [], nextPageToken: null };
  const params: Record<string, string> = {
    q: `'${folderId}' in parents and trashed = false`,
    fields: `nextPageToken, files(${ARCHIVO_FIELDS})`,
    // Carpetas primero y, dentro de cada grupo, lo más nuevo arriba.
    orderBy: "folder,createdTime desc",
    pageSize: "60",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  };
  if (pageToken) params.pageToken = pageToken;
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${new URLSearchParams(params)}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  const j = await res.json().catch(() => null);
  return { files: (j?.files ?? []) as ArchivoDrive[], nextPageToken: (j?.nextPageToken as string | undefined) ?? null };
}

/**
 * ¿Esta carpeta cuelga de aquella? (mirando hacia arriba, con un tope)
 *
 * Es el candado del parámetro `?carpeta=` de la pestaña de Archivos: sin esto,
 * cambiando ese id a mano se podría listar CUALQUIER carpeta creada por la app,
 * incluida la de otro cliente.
 */
export async function carpetaCuelgaDe(hijaId: string, raizId: string, saltosMax = 6): Promise<boolean> {
  if (hijaId === raizId) return true;
  const token = await getAccessToken();
  if (!token) return false;
  let actual = hijaId;
  for (let i = 0; i < saltosMax; i++) {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(actual)}?fields=parents&supportsAllDrives=true`,
      { headers: { authorization: `Bearer ${token}` } },
    );
    if (!res.ok) return false;
    const j = await res.json().catch(() => null);
    const padres: string[] = j?.parents ?? [];
    if (!padres.length) return false;
    if (padres.includes(raizId)) return true;
    actual = padres[0];
  }
  return false;
}

export async function archivosDeCarpetaPaginado(
  folderId: string,
  pageToken?: string,
): Promise<{ files: ArchivoDrive[]; nextPageToken: string | null }> {
  const token = await getAccessToken();
  if (!token) return { files: [], nextPageToken: null };
  const q = `'${folderId}' in parents and mimeType != '${FOLDER_MIME}' and trashed = false`;
  const params: Record<string, string> = {
    q,
    fields: `nextPageToken, files(${ARCHIVO_FIELDS})`,
    orderBy: "createdTime desc",
    pageSize: "60",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  };
  if (pageToken) params.pageToken = pageToken;
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${new URLSearchParams(params)}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  const j = await res.json().catch(() => null);
  return { files: (j?.files ?? []) as ArchivoDrive[], nextPageToken: (j?.nextPageToken as string | undefined) ?? null };
}

/**
 * `thumbnailLink`/`webContentLink` de Drive necesitan el MISMO Authorization
 * que el resto de esta integración (el scope `drive.file` no hace públicas las
 * miniaturas) — un <img src> directo del navegador del admin recibiría 403. Se
 * descarga aquí, con el token del server, y la ruta que lo llama la sirve como
 * si fuera propia (ver drive-files/thumb/route.ts).
 */
export async function descargarThumbnail(url: string): Promise<{ data: ArrayBuffer; contentType: string } | null> {
  const token = await getAccessToken();
  if (!token) return null;
  const res = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) return null;
  const contentType = res.headers.get("content-type") || "image/jpeg";
  const data = await res.arrayBuffer();
  return { data, contentType };
}

/** Manda una carpeta (y su contenido) a la papelera de Drive — recuperable 30 días, no es un borrado permanente. */
export async function papeleraCarpeta(folderId: string): Promise<boolean> {
  const token = await getAccessToken();
  if (!token) return false;
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?supportsAllDrives=true`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ trashed: true }),
  });
  return res.ok;
}

/**
 * Marca un archivo como "cualquiera con el enlace puede verlo" y devuelve su URL.
 *
 * Se usa SOLO para los previos que se le mandan a un músico de sesión: no tiene
 * cuenta en el sitio ni necesariamente una de Google, así que un enlace suelto
 * es la única forma de que lo abra. El enlace queda vivo hasta que alguien lo
 * revoque — por eso el id se guarda en `render_jobs.enlace_publico`.
 */
export async function hacerPublico(fileId: string): Promise<string | null> {
  const token = await getAccessToken();
  if (!token) return null;
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ role: "reader", type: "anyone" }),
  });
  // 400 con "duplicate" = ya estaba público; eso no es un fallo.
  if (!res.ok && res.status !== 400) return null;
  return `https://drive.google.com/file/d/${fileId}/view`;
}

/**
 * Le da acceso a UNA persona a una carpeta, por su cuenta de Google.
 *
 * Hermana de `hacerPublico`, y la diferencia importa. `hacerPublico` pone
 * `type: "anyone"`: un enlace que sirve para quien lo tenga. Está bien para un
 * previo en mp3 de 3 MB, que es para lo que se hizo, y está MAL para la sesión
 * completa de un cliente que paga — cientos de archivos que, si el enlace se
 * reenvía por WhatsApp, quedan expuestos sin que nadie sepa quién los abrió.
 *
 * Con la cuenta nombrada: se puede revocar a esa persona el día que deje de
 * colaborar, Drive registra quién entró, y un enlace reenviado no sirve.
 *
 * `sendNotificationEmail: false` porque el aviso lo damos nosotros, con un
 * enlace que lleva a la pestaña del panel y no al Drive pelón.
 *
 * Devuelve `true` también cuando ya estaba compartida: Drive responde 400
 * "duplicate" y eso no es un fallo, igual que en `hacerPublico`.
 */
export async function compartirConCorreo(
  fileId: string,
  email: string,
  rol: "reader" | "writer" = "reader",
): Promise<boolean> {
  const token = await getAccessToken();
  if (!token) return false;
  const correo = String(email || "").trim().toLowerCase();
  if (!correo.includes("@")) return false;

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions?sendNotificationEmail=false&supportsAllDrives=true`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ role: rol, type: "user", emailAddress: correo }),
    },
  );
  if (res.ok) return true;
  if (res.status === 400) return true; // ya la tenía
  console.error(`[drive] no se pudo compartir ${fileId} con ${correo}:`, res.status, (await res.text().catch(() => "")).slice(0, 200));
  return false;
}

/** Quita el enlace público de un archivo. Lo que hace `hacerPublico`, al revés. */
export async function quitarPublico(fileId: string): Promise<boolean> {
  const token = await getAccessToken();
  if (!token) return false;
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions/anyoneWithLink`, {
    method: "DELETE",
    headers: { authorization: `Bearer ${token}` },
  });
  return res.ok || res.status === 404;
}

/**
 * Abre una subida resumible DESDE EL SERVIDOR y devuelve sólo la URL de esa
 * sesión: con ella el navegador puede subir los bytes de ESE archivo y nada
 * más. Es la alternativa segura a `tokenParaNavegador` (ese token abre todo lo
 * que la app ha creado). `origin` hace que Google acepte el PUT del navegador
 * de ese dominio (CORS). La usan las entregas de Cursos.
 */
export async function iniciarSubidaResumible(d: {
  nombre: string;
  mime: string;
  bytes: number;
  parentId: string;
  origin: string;
}): Promise<string | null> {
  const token = await getAccessToken();
  if (!token) return null;
  const res = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name,size,mimeType,parents",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json; charset=UTF-8",
        "x-upload-content-type": d.mime,
        "x-upload-content-length": String(d.bytes),
        origin: d.origin,
      },
      body: JSON.stringify({ name: d.nombre, parents: [d.parentId] }),
    },
  );
  if (!res.ok) {
    console.error("[drive] no se pudo abrir la subida:", res.status, (await res.text().catch(() => "")).slice(0, 200));
    return null;
  }
  return res.headers.get("location");
}

/** Nombre, tamaño, tipo y carpetas de un archivo creado por la app (para confirmar una subida). */
export async function metadatosArchivo(fileId: string): Promise<{ id: string; name: string; size: number | null; mimeType: string; parents: string[] } | null> {
  const token = await getAccessToken();
  if (!token || !/^[A-Za-z0-9_-]{10,}$/.test(fileId)) return null;
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,size,mimeType,parents,trashed&supportsAllDrives=true`,
    { headers: { authorization: `Bearer ${token}` } },
  );
  if (!res.ok) return null;
  const j = await res.json().catch(() => null);
  if (!j?.id || j.trashed) return null;
  return { id: j.id, name: String(j.name ?? ""), size: j.size != null ? Number(j.size) : null, mimeType: String(j.mimeType ?? ""), parents: (j.parents as string[]) ?? [] };
}

/**
 * Descarga (o un rango de) un archivo que creó la app, con el token del
 * servidor. La cuenta de servicio no ve lo que suben los alumnos (vive en el
 * Drive de la cuenta de OAuth), así que la revisión de entregas pasa por aquí.
 */
export async function descargarArchivoApp(fileId: string, rangeHeader?: string | null): Promise<Response | null> {
  const token = await getAccessToken();
  if (!token) return null;
  const headers: Record<string, string> = { authorization: `Bearer ${token}` };
  if (rangeHeader) headers.range = rangeHeader;
  return fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`, { headers });
}

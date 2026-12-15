/**
 * Versiones del logo del menú del panel. Se recorren con el easter egg de
 * LogoArido (clics rápidos al logo). Cada versión trae su archivo para el tema
 * oscuro y para el claro: misma silueta, distinto color.
 *
 * Vive fuera del componente porque el layout (servidor) también la usa para
 * leer la cookie, y un módulo "use client" no le puede prestar valores.
 *
 * Los PNG de public/logos/versiones/ salen de Nueva carpeta/ARIDO/LOGO a 144 px
 * de alto (4x de los 36 px en que se pinta). Los "-blanco-sol" no existían: son
 * la versión a color con el chocolate vuelto blanco, para que el sol carmesí
 * también se vea sobre el fondo oscuro.
 */

export type LogoVersion = {
  oscuro: string;
  claro: string;
  /** Ancho / alto del dibujo, para que todas midan lo mismo de alto. */
  aspecto: number;
};

const COMPLETO = 1729 / 1324;
const SOLO_A = 782 / 1250;
const BY = 852 / 1251;

/** La 0 es la de siempre: quien nunca encuentra el truco no nota nada. */
export const LOGO_VERSIONES: readonly LogoVersion[] = [
  { oscuro: "completo-blanco", claro: "completo-color", aspecto: COMPLETO },
  { oscuro: "a-blanco-sol", claro: "a-color", aspecto: SOLO_A },
  { oscuro: "by-blanco", claro: "by-color", aspecto: BY },
  { oscuro: "completo-blanco-sol", claro: "completo-negro", aspecto: COMPLETO },
  { oscuro: "a-blanco", claro: "a-negro", aspecto: SOLO_A },
  { oscuro: "by-blanco-sol", claro: "by-negro", aspecto: BY },
];

export const ASPECTO_MAXIMO = Math.max(...LOGO_VERSIONES.map((v) => v.aspecto));

/** Cookie (sólo de este navegador) con la versión que se quedó puesta. */
export const LOGO_COOKIE = "arido-logo";

export function rutaLogo(archivo: string): string {
  return `/logos/versiones/${archivo}.png`;
}

/** Lo que venga en la cookie se valida: cualquier cosa rara es el logo de siempre. */
export function leerLogoGuardado(valor: string | undefined): number {
  const n = Number(valor);
  return Number.isInteger(n) && n >= 0 && n < LOGO_VERSIONES.length ? n : 0;
}

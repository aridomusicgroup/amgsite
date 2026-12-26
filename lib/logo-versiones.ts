/**
 * Versiones del logo del menú del panel. Se recorren con el easter egg de
 * LogoArido (clics rápidos al logo). Cada versión trae su archivo para el tema
 * oscuro y para el claro: misma silueta, distinto color.
 *
 * Vive fuera del componente porque el layout (servidor) también la usa para
 * leer la cookie, y un módulo "use client" no le puede prestar valores.
 *
 * Los PNG de public/logos/versiones/ salen del kit de Arido Studios a 144 px de
 * alto (4x de los 36 px en que se pinta). "studios" es el logo con nombre y
 * "simbolo" sólo el dibujo. El borgoña y el marrón no se leen sobre negro: ahí
 * los reemplazan el carmesí y el crema.
 */

export type LogoVersion = {
  oscuro: string;
  claro: string;
  /** Ancho / alto del dibujo, para que todas midan lo mismo de alto. */
  aspecto: number;
};

const COMPLETO = 1939 / 872;
const SIMBOLO = 992 / 1302;

/** La 0 es la de siempre: quien nunca encuentra el truco no nota nada. */
export const LOGO_VERSIONES: readonly LogoVersion[] = [
  { oscuro: "studios-blanco", claro: "studios-borgona", aspecto: COMPLETO },
  { oscuro: "simbolo-carmesi", claro: "simbolo-borgona", aspecto: SIMBOLO },
  { oscuro: "studios-carmesi-crema", claro: "studios-borgona-marron", aspecto: COMPLETO },
  { oscuro: "simbolo-blanco", claro: "simbolo-negro", aspecto: SIMBOLO },
  { oscuro: "studios-carmesi", claro: "studios-negro", aspecto: COMPLETO },
  { oscuro: "simbolo-crema", claro: "simbolo-marron", aspecto: SIMBOLO },
];

export const ASPECTO_MAXIMO = Math.max(...LOGO_VERSIONES.map((v) => v.aspecto));

/**
 * Cookie (sólo de este navegador) con la versión que se quedó puesta. Cambió de
 * nombre con la marca: un número guardado antes apuntaría a otro dibujo.
 */
export const LOGO_COOKIE = "arido-studios-logo";

export function rutaLogo(archivo: string): string {
  return `/logos/versiones/${archivo}.png`;
}

/** Lo que venga en la cookie se valida: cualquier cosa rara es el logo de siempre. */
export function leerLogoGuardado(valor: string | undefined): number {
  const n = Number(valor);
  return Number.isInteger(n) && n >= 0 && n < LOGO_VERSIONES.length ? n : 0;
}

import type { Catalogo, Paquete } from "./servicios";

/** Lo que el visitante va eligiendo en /cotizador. */
export interface Seleccion {
  baseId: string;
  choices: Record<string, string>;
  extras: ReadonlySet<string>;
  studio: ReadonlySet<string>;
}
export interface Linea { label: string; price: number }
type Lang = "es" | "en";

/** "Desde cero" no es un paquete: no cobra base ni lleva instrumentos extra. */
export const SIN_PAQUETE = "scratch";

export const fmt = (n: number): string => `$${n.toLocaleString("es-MX")}`;

export const alternar = (set: ReadonlySet<string>, id: string): Set<string> =>
  set.has(id) ? new Set([...set].filter((x) => x !== id)) : new Set([...set, id]);

function lineaDePaquete(base: Paquete, choices: Record<string, string>, lang: Lang): Linea {
  const elegido = base.choices
    .map((c) => (c.options.find((o) => o.id === choices[c.id]) ?? c.options[0])?.label[lang])
    .filter(Boolean)
    .join(", ");
  return { label: base.name[lang] + (elegido ? ` (${elegido.toLowerCase()})` : ""), price: base.price };
}

/** Los renglones de la cotización. Es sólo lo que se MUESTRA: el cobro lo recalcula el servidor. */
export function lineasDe(cat: Catalogo, s: Seleccion, lang: Lang): Linea[] {
  const base = cat.bases.find((b) => b.id === s.baseId);
  const delPaquete = base && base.id !== SIN_PAQUETE
    ? [
        lineaDePaquete(base, s.choices, lang),
        ...cat.extras
          .filter((e) => s.extras.has(e.id) && !base.includedExtras.includes(e.id))
          .map((e) => ({ label: `+ ${e.label[lang]}`, price: e.price })),
      ]
    : [];
  const deEstudio = cat.studio.filter((x) => s.studio.has(x.id)).map((x) => ({ label: x.label[lang], price: x.price }));
  return [...delPaquete, ...deEstudio];
}

export const totalDe = (lineas: readonly Linea[]): number => lineas.reduce((acc, l) => acc + l.price, 0);

/** El mensaje que se abre en WhatsApp con la cotización ya escrita. */
export function mensajeCotizacion(lineas: readonly Linea[], nota: string, lang: Lang): string {
  const es = lang === "es";
  const limpia = nota.trim();
  return [
    es ? "Hola, quiero cotizar esto con Arido Studios:" : "Hi, I'd like a quote from Arido Studios for:",
    ...lineas.map((l) => `- ${l.label.replace(/^\+ /, "")}: ${fmt(l.price)} MXN`),
    `Total: ${fmt(totalDe(lineas))} MXN`,
    ...(limpia ? [(es ? "Mi proyecto: " : "My project: ") + limpia] : []),
  ].join("\n");
}

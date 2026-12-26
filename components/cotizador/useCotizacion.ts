"use client";
import { useState } from "react";
import { getAttribution } from "@/lib/attribution";
import { alternar, lineasDe, mensajeCotizacion, SIN_PAQUETE, totalDe, type Seleccion } from "@/lib/cotizador";
import type { Catalogo } from "@/lib/servicios";
import { SOCIALS } from "@/lib/site";
import { track } from "@/lib/track";
import type { TextosCotizador } from "./textos";

export const NOTA_MAX = 400;

/** Lo elegido, lo que cuesta y cómo se paga. El precio que se cobra lo pone el servidor. */
export function useCotizacion(catalogo: Catalogo, lang: "es" | "en", t: TextosCotizador) {
  const [sel, setSel] = useState<Seleccion>({
    baseId: catalogo.bases[0]?.id ?? SIN_PAQUETE, choices: {}, extras: new Set(), studio: new Set(),
  });
  const [nota, setNota] = useState("");
  const [pagando, setPagando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lineas = lineasDe(catalogo, sel, lang);
  const total = totalDe(lineas);

  /** Al cambiar algo, el aviso de un intento de pago anterior ya no aplica. */
  const cambiar = (f: (s: Seleccion) => Seleccion) => {
    setError(null);
    setSel(f);
  };

  const pagar = async () => {
    setError(null);
    setPagando(true);
    track("cotizador_pago_iniciado", { valor: total, items: lineas.map((l) => l.label) });
    try {
      const res = await fetch("/api/checkout-services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseId: sel.baseId === SIN_PAQUETE ? null : sel.baseId,
          choices: sel.choices,
          extras: [...sel.extras],
          studio: [...sel.studio],
          note: nota.trim().slice(0, NOTA_MAX),
          lang,
          attrib: getAttribution(),
        }),
      });
      const data = await res.json();
      if (data.url) window.location.assign(data.url);
      else setError(t.errorPago);
    } catch {
      setError(t.errorRed);
    } finally {
      setPagando(false);
    }
  };

  return {
    sel, nota, setNota, lineas, total, pagando, error, pagar,
    base: catalogo.bases.find((b) => b.id === sel.baseId),
    whatsapp: `${SOCIALS.whatsapp}?text=${encodeURIComponent(mensajeCotizacion(lineas, nota, lang))}`,
    // Cambiar de paquete empieza de nuevo sus opciones y extras; el estudio se queda.
    elegirBase: (baseId: string) => cambiar((s) => ({ ...s, baseId, choices: {}, extras: new Set() })),
    elegirOpcion: (id: string, opcion: string) => cambiar((s) => ({ ...s, choices: { ...s.choices, [id]: opcion } })),
    alternarExtra: (id: string) => cambiar((s) => ({ ...s, extras: alternar(s.extras, id) })),
    alternarEstudio: (id: string) => cambiar((s) => ({ ...s, studio: alternar(s.studio, id) })),
  };
}

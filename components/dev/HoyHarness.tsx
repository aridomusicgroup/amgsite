"use client";
import { useState } from "react";
import { HoyPanel } from "@/components/admin/hoy/HoyPanel";
import { armarDia, type TareaDia } from "@/lib/hoy-dia";
import {
  armarRadar, sumarDias, senalesAtrasados, senalesCobrar, senalesCotizaciones, senalesLeads,
  senalesMusicos, senalesQuietos, senalesSeguimientos, type ProyectoLite,
} from "@/lib/radar";
import { estaAtrasado } from "@/lib/vencimientos";
import type { DatosHoy } from "@/lib/hoy-data";

/**
 * Banco de pruebas de la pantalla Hoy. Los datos son de ejemplo (parecidos a
 * los del 13-dic), pero pasan por las MISMAS reglas que la pantalla real
 * (armarDia, senales*, armarRadar): lo que aquí no sale, allá tampoco.
 * Las APIs (palomear, mover, posponer, seguimiento) se contestan en el navegador;
 * `?sinTabla=1` simula que falta supabase-radar-pospuestos.sql.
 */

const hoyMx = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date());

function fixture(): DatosHoy {
  const hoy = hoyMx();
  const manana = sumarDias(hoy, 1);
  const d = (n: number) => sumarDias(hoy, n);
  const t = (id: string, titulo: string, proyecto: string, extra: Partial<TareaDia> = {}): TareaDia => ({
    id, titulo, fecha: null, hecho: false, completadaEl: null, responsableId: "luis",
    proyectoId: proyecto, proyecto, proyectoEstado: "produccion", proyectoEntrega: null, ...extra,
  });
  const tareas: TareaDia[] = [
    t("t1", "Mezclar", "P0114 · Bien loko", { fecha: d(-2) }),
    t("t2", "Masterizar", "P0104 · EL BUEN COMERCIANTE", { fecha: hoy, proyectoEntrega: d(1) }),
    t("t3", "Masterizar", "P0111 · No es por presumir", { fecha: hoy, proyectoEstado: "revision", proyectoEntrega: d(-2) }),
    t("t4", "Subir a Drive", "P0109 · Ancestral", { fecha: hoy, proyectoEstado: "cola", proyectoEntrega: d(6) }),
    t("t4b", "Grabar voces", "P0119 · La Patrona", { fecha: hoy, proyectoEntrega: hoy }),
    t("t5", "Subir a Drive", "P0104 · EL BUEN COMERCIANTE", { hecho: true, completadaEl: hoy }),
    t("t6", "Subir a Drive", "P0102 · Corrido del Chapo", { hecho: true, completadaEl: hoy }),
    t("t7", "Subir a Drive", "P0114 · Bien loko", { fecha: manana }),
    t("t8", "Grabar Requinto", "P0112 · Sigo aquí", { proyectoEntrega: d(5) }),
    t("t9", "Grabar Tololoche y/o Bajo", "P0112 · Sigo aquí", { proyectoEntrega: d(5) }),
    t("t10", "Editar voces", "P0113 · GLOSS DIOR", { proyectoEntrega: d(-4) }),
    t("t11", "Mezclar", "P0113 · GLOSS DIOR", { proyectoEntrega: d(-4) }),
    // Pasos de un tema de EP (subtareas): salen con el nombre de la canción.
    t("s1", "Mezclar", "P0105 · Pero No Destruido", { fecha: hoy, tema: { id: "tm1", titulo: "CACHORRAS" } }),
    t("s2", "Masterizar", "P0105 · Pero No Destruido", { fecha: manana, tema: { id: "tm1", titulo: "CACHORRAS" } }),
    t("s3", "Masterizar", "P0105 · Pero No Destruido", { tema: { id: "tm2", titulo: "COMO LA LUNA" } }),
    t("t12", "Afinar voces con nombre largo para ver cómo se corta en el celular", "P0105 · Pero No Destruido"),
    t("t13", "Arreglo", "P0116 · El de la troca"),
    t("t14", "Grabar Charchetas", "P0117 · Pa' la plebe"),
    t("t15", "Mezclar", "P0118 · Morena"),
    t("t16", "Pausada", "P0051 · Pausado", { fecha: d(-20), proyectoEstado: "pausado" }),
    t("e1", "Editar voces", "P0110 · Mi gente", { fecha: hoy, responsableId: "eliud", proyectoEntrega: d(-1) }),
    t("e2", "Tuning", "P0115 · Sin miedo", { fecha: d(-1), responsableId: "eliud" }),
    t("e3", "Mezclar", "P0107 · Bandida", { hecho: true, completadaEl: hoy, responsableId: "eliud" }),
  ];
  const proyectos: ProyectoLite[] = [
    { id: "p105", folio: "P0105", titulo: "Pero No Destruido", estado: "produccion", fechaEntrega: null, creado: d(-60), ultimoAvance: d(-16) },
    { id: "p64", folio: "P0064", titulo: "Spotify y Apple Music", estado: "revision", fechaEntrega: null, creado: d(-90), ultimoAvance: d(-12) },
    { id: "p51", folio: "P0051", titulo: "Pausado", estado: "pausado", fechaEntrega: d(-40), creado: d(-120), ultimoAvance: null },
    { id: "p99", folio: "P0099", titulo: "Atrasado de ejemplo", estado: "produccion", fechaEntrega: d(-3), creado: d(-30), ultimoAvance: d(-1) },
  ];
  const cont = (id: string, nombre: string, etapa: string, creado: string, proximaFecha: string | null, proximaAccion: string | null = null, origen: string | null = "instagram") =>
    ({ id, nombre, etapa, origen, creado, proximaFecha, proximaAccion, noContactar: false });
  const contactos = [
    cont("c1", "Juan Zamora", "cliente", d(-200), hoy, "Mandarle el previo"),
    cont("c2", "Los del Arroyo", "negociacion", d(-40), d(-5), "Preguntar si ya juntaron el anticipo para grabar el video del corrido en el rancho de su compadre"),
    cont("c3", "Kevin R.", "lead", d(-3), null),
    cont("c4", "Brenda M.", "lead", d(-12), null, null, "facebook"),
    cont("c5", "DJ Toro", "lead", d(-25), null),
  ];
  const comun = {
    cobrar: senalesCobrar([
      { ventaId: "v139", folio: "I0139", concepto: "Beat personalizado", saldo: 3250, nombre: "Ana López", diasSinContacto: 22, listo: true, siguiente: 1, bloqueo: null },
      { ventaId: "v150", folio: "I0150", concepto: "Mezcla y master", saldo: 4400, nombre: "Luis P.", diasSinContacto: 3, listo: false, siguiente: 1, bloqueo: null },
    ]),
    musicos: senalesMusicos([
      { id: "m1", musico: "Martín Montijo", porPagar: 1000, grabado: true, grabadoEl: d(-1), proyecto: "Sigo aquí" },
      { id: "m2", musico: "Martín Montijo", porPagar: 1000, grabado: true, grabadoEl: d(-1), proyecto: "GLOSS DIOR" },
      { id: "m3", musico: "Charly", porPagar: 3500, grabado: false, grabadoEl: null, proyecto: "Otro" },
    ], hoy),
    cotizaciones: senalesCotizaciones([
      { id: "q119", folio: "COT-0119", cliente: "Grupo Firme Norte", monto: 7000, actualizada: d(-26), conSeguimiento: false },
      { id: "q123", folio: "COT-0123", cliente: "Los Plebes", monto: 8800, actualizada: d(-18), conSeguimiento: false },
      { id: "q127", folio: "COT-0127", cliente: "Banda La Ley", monto: 10000, actualizada: d(-13), conSeguimiento: false },
      { id: "q130", folio: "COT-0130", cliente: "Corridos MX", monto: 4500, actualizada: d(-6), conSeguimiento: false },
      { id: "q131", folio: "COT-0131", cliente: "Con seguimiento", monto: 9000, actualizada: d(-9), conSeguimiento: true },
    ], hoy),
    seguimientos: senalesSeguimientos(contactos, hoy),
    leads: senalesLeads(contactos, hoy),
  };
  const radar = (ps: ProyectoLite[]) => armarRadar(
    { ...comun, atrasados: senalesAtrasados(ps, hoy, estaAtrasado), quietos: senalesQuietos(ps, hoy) }, new Map(), hoy);
  const equipo = [{ id: "luis", nombre: "Luis" }, { id: "eliud", nombre: "Eliud" }, { id: "tozi", nombre: "Tozi" }];
  return {
    hoy, manana, yo: equipo[0], equipo,
    miDia: armarDia(tareas, hoy, manana, "luis"),
    equipoDia: equipo.map((p) => ({ ...p, dia: armarDia(tareas, hoy, manana, p.id) })).filter((p) => p.dia.hoy.length || p.dia.hechasHoy.length),
    radarYo: radar(proyectos.filter((p) => p.id === "p105")),
    radarEquipo: radar(proyectos),
    sinTablaPospuestos: false,
    fallas: [],
  };
}

if (typeof window !== "undefined" && !(window as unknown as { __hoyFalso?: boolean }).__hoyFalso) {
  (window as unknown as { __hoyFalso?: boolean }).__hoyFalso = true;
  const real = window.fetch.bind(window);
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
  const sinTabla = new URLSearchParams(window.location.search).has("sinTabla");
  (window as unknown as { __llamadas: unknown[] }).__llamadas = [];
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes("/api/admin/")) {
      (window as unknown as { __llamadas: unknown[] }).__llamadas.push({ url, method: init?.method, body: init?.body });
      await new Promise((r) => setTimeout(r, 300));
      if (url.includes("/api/admin/radar") && sinTabla) return json({ error: "Falta correr supabase-radar-pospuestos.sql en Supabase." }, 500);
      return json({ ok: true });
    }
    return real(input, init);
  };
}

export function HoyHarness({ fallas }: { fallas: string[] }) {
  const [claro, setClaro] = useState(false);
  const [datos] = useState(() => ({ ...fixture(), fallas }));
  return (
    <div className={`min-h-screen ${claro ? "panel-light" : ""} bg-lgb-black text-white p-5 sm:p-8`}>
      <button onClick={() => setClaro((c) => !c)} className="mb-4 text-xs text-white/50 underline cursor-pointer">
        Banco de pruebas · cambiar a modo {claro ? "oscuro" : "claro"}
      </button>
      <HoyPanel datos={datos} />
    </div>
  );
}

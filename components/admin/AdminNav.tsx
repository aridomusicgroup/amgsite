"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Bot, ExternalLink, ChevronRight } from "lucide-react";
import { MODULES, GRUPOS, GRUPO_LABEL, type Grupo } from "@/lib/modules";
import { moduleIcon, moduleIcoKey } from "./module-icons";
import { animIcono } from "./nav-icon-anim";
import { createAuthClient } from "@/lib/supabase/auth-client";
import { useRealtimeRefresh } from "@/lib/useRealtimeRefresh";
import { VersionWatcher } from "./VersionWatcher";
import { EntregaLanzador } from "./entrega/EntregaLanzador";
import { CarpetaLanzador } from "./entrega/CarpetaLanzador";
import { PagoMusicoLanzador } from "./PagoMusicoLanzador";
import { PrevioClienteLanzador } from "./PrevioClienteLanzador";
import { IndicadorRender } from "./IndicadorRender";
import { LogoArido } from "./LogoArido";
import { toast } from "@/lib/toast";
import type { RendersEnCurso } from "@/lib/render-jobs";

// Dashboard del chatbot (proyecto aparte en Vercel, con su propio login).
const CHATBOT_URL = "https://arido-chat-dashboard.vercel.app";

// Tablas que ponen TODO el panel en vivo: cualquier cambio del equipo refresca
// la página abierta al instante (ver supabase-realtime-todo.sql).
const RT_TABLAS = [
  "proyectos", "proyecto_tareas", "proyecto_subtareas", "tarea_recordatorios",
  "contactos", "identidades_canal", "interacciones",
  "cotizaciones", "contratos", "ventas", "pagos", "pagos_musico", "musicos",
  "orders", "order_items", "customers",
  "expenses", "manual_income",
  // La píldora de la entrega en el tablero: en cola → renderizando → en Drive.
  "render_jobs",
] as const;

/** Los links salen de MODULES (única lista) + su icono. Antes había aquí una
 *  copia a mano de los 16 hrefs y labels que había que mantener en paralelo. */
const allLinks = MODULES.map((m) => ({
  href: m.href, label: m.label, grupo: m.grupo, icon: moduleIcon(m.href), ico: moduleIcoKey(m.href),
}));

/** Debajo de esto, encabezados sobre grupos de una o dos secciones estorban más
 *  de lo que ayudan: quien tiene 3 secciones no necesita índice. */
const MINIMO_PARA_AGRUPAR = 8;

/**
 * Van fijos hasta arriba, fuera de los grupos y antes que cualquier orden hecho
 * a mano: Hoy (donde se cae al entrar) y la portada del Dashboard. Si Hoy
 * pudiera acabar quinto en la barra del celular, nadie lo abriría.
 */
const FIJOS = ["/admin/hoy", "/admin"];

const VISTO_KEY = "arido-actividad-visto";

/** La sección de REAPER: junto a ella va la onda de renders en curso. */
const REAPER = "/admin/dev-logs";

/** Cada botón de la barra del celular: ancho fijo = 1/--por-vista del ancho
 *  útil (la pantalla menos el px-2 de la barra) y se imanta por su borde. */
const BOTON_MOVIL =
  "flex flex-col items-center gap-1 px-0.5 py-1.5 rounded-xl text-[11px] shrink-0 snap-start " +
  "w-[calc((100vw-1rem)/var(--por-vista))]";

/** Respaldo del avatar cuando la persona todavía no sube foto. */
function inicialesDe(nombre: string | null | undefined, email: string): string {
  const base = (nombre || "").trim() || email.split("@")[0];
  const partes = base.split(/[\s._-]+/).filter(Boolean);
  return ((partes[0]?.[0] ?? "") + (partes[1]?.[0] ?? "")).toUpperCase() || base[0].toUpperCase();
}

export function AdminNav({ email, nombre, foto, modules, order, colapsado, renders, logo }: {
  email: string; nombre?: string | null; foto?: string | null;
  modules: string[]; order?: string[] | null; colapsado?: string[] | null;
  /** Lo calcula el layout; se pone al día solo con el tiempo real de `render_jobs`. */
  renders?: RendersEnCurso | null;
  /** Versión del logo que dejó puesta este navegador (cookie, ver LogoArido). */
  logo?: number;
}) {
  const pathname = usePathname();

  // Tiempo real en TODO el panel: una sola suscripción (la nav está en todas
  // las páginas) refresca la vista abierta cuando alguien del equipo cambia algo.
  useRealtimeRefresh("rt-panel", RT_TABLAS);

  // Puntito de novedades en Producción: misma fuente que la campana de Actividad.
  // Cuenta la actividad más nueva que la última vista (localStorage compartido).
  const [novedades, setNovedades] = useState(0);
  useEffect(() => {
    if (!modules.includes("/admin/produccion")) return;
    let alive = true;
    const check = async () => {
      // Pestaña oculta = nadie ve el puntito. Sin esto, un panel olvidado abierto
      // consultaba la bitácora cada minuto toda la noche (egress de Supabase).
      // Al volver a la pestaña, el `focus` lo pone al día.
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/admin/actividad?limit=60&contexto=0", { cache: "no-store" });
        const d = await r.json();
        const items: { created_at: string }[] = Array.isArray(d.actividad) ? d.actividad : [];
        let visto = "";
        try { visto = localStorage.getItem(VISTO_KEY) || ""; } catch { /* */ }
        if (alive) setNovedades(items.filter((i) => !visto || i.created_at > visto).length);
      } catch { /* */ }
    };
    check();
    const t = setInterval(check, 60_000);
    const onVisto = () => setNovedades(0);      // la campana marcó todo como visto
    const onFocus = () => check();
    window.addEventListener("arido-actividad-visto", onVisto);
    window.addEventListener("focus", onFocus);
    return () => {
      alive = false;
      clearInterval(t);
      window.removeEventListener("arido-actividad-visto", onVisto);
      window.removeEventListener("focus", onFocus);
    };
  }, [modules]);
  const hayNovedades = novedades > 0;

  let links = allLinks.filter((l) => modules.includes(l.href));
  if (order && order.length) {
    links = [...links].sort((a, b) => {
      const ia = order.indexOf(a.href), ib = order.indexOf(b.href);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    });
  }
  links = [
    ...FIJOS.flatMap((h) => links.filter((l) => l.href === h)),
    ...links.filter((l) => !FIJOS.includes(l.href)),
  ];

  /**
   * Los mismos links, repartidos por área — SOLO para el menú de escritorio.
   * `links` (plano) sigue siendo lo único que alimenta la barra móvil.
   *
   * El orden que la persona acomodó a mano NO apaga el agrupado: manda dentro
   * de cada área (los items ya vienen ordenados de arriba). Antes lo apagaba,
   * y el resultado era que los dos que más usan el panel —justo los que habían
   * acomodado su menú— eran los únicos que nunca veían las áreas.
   */
  const fijos = links.filter((l) => FIJOS.includes(l.href));
  const agrupado =
    links.length >= MINIMO_PARA_AGRUPAR
      ? GRUPOS.map((g) => ({
          grupo: g as Grupo,
          items: links.filter((l) => l.grupo === g && !FIJOS.includes(l.href)),
        })).filter((s) => s.items.length > 0)
      : null;

  /**
   * Áreas cerradas. Optimista: se pinta al instante y se guarda de fondo, para
   * que abrir y cerrar no dependa de la red. Si el guardado falla se avisa y se
   * revierte — si no, la próxima recarga desharía el cambio sin explicación.
   */
  const [cerradas, setCerradas] = useState<string[]>(colapsado ?? []);
  const alternarArea = (g: Grupo) => {
    const antes = cerradas;
    const next = antes.includes(g) ? antes.filter((x) => x !== g) : [...antes, g];
    setCerradas(next);
    fetch("/api/admin/prefs", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nav_colapsado: next }),
    })
      .then((r) => { if (!r.ok) throw new Error(); })
      .catch(() => { setCerradas(antes); toast("⚠️ No se pudo guardar el menú"); });
  };

  const logout = async () => {
    const supabase = createAuthClient();
    await supabase.auth.signOut();
    window.location.href = "/admin/login";
  };

  const isActive = (href: string) =>
    href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);

  // El área que contiene la página abierta se muestra aunque esté cerrada: dejar
  // de ver dónde estás parado por un colapso guardado hace semanas es peor que
  // el ahorro de espacio. No se toca lo guardado; al navegar fuera vuelve a cerrarse.
  const grupoActivo = links.find((l) => !FIJOS.includes(l.href) && isActive(l.href))?.grupo;

  /** Un link del menú de escritorio. Se usa igual agrupado o plano. */
  const linkEscritorio = (l: (typeof allLinks)[number]) => {
    const Icon = l.icon;
    return (
      <Link
        key={l.href}
        href={l.href}
        {...animIcono}
        className={`nav-zoom flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors ${
          isActive(l.href) ? "bg-lgb-red text-white" : "text-white/50 hover:text-white hover:bg-white/5"
        }`}
      >
        <Icon size={17} data-ico={l.ico} />
        {l.label}
        {l.href === "/admin/produccion" && hayNovedades && (
          <span className="ml-auto w-2 h-2 rounded-full bg-lgb-red" title="Hay novedades" />
        )}
        {l.href === REAPER && renders && <IndicadorRender r={renders} activo={isActive(l.href)} className="ml-auto" />}
      </Link>
    );
  };

  return (
    <>
      {/* Aviso de versión nueva (tras inactividad) */}
      <VersionWatcher />

      {/* El cuadro de entrega (Entregables → Stems → aviso). Vive aquí, una vez,
          para abrirse desde cualquier página del panel. */}
      <EntregaLanzador />
      {/* "¿Renombrar también la carpeta de REAPER?" tras renombrar un proyecto. */}
      <CarpetaLanzador />
      {/* "Ya grabó: ¿le pagas al músico?" tras palomear "Grabar X". */}
      <PagoMusicoLanzador />
      {/* "Ya mezclaste: ¿le mandas un previo al cliente?" tras palomear Mezclar o Masterizar. */}
      <PrevioClienteLanzador />

      {/* Sidebar desktop */}
      <aside className="hidden md:flex fixed left-0 top-0 bottom-0 w-60 bg-lgb-dark border-r border-white/5 flex-col p-4">
        <div className="px-2 py-3 mb-4 shrink-0">
          {/* Tiene truco: ver LogoArido. */}
          <LogoArido inicial={logo ?? 0} />
          <p className="text-white/30 text-[10px] mt-2 tracking-widest uppercase select-none">
            Panel de control
          </p>
        </div>

        {/* Lo unico que se desplaza. Sin este overflow, con muchas secciones
            abiertas (o con la letra en "Muy grande") la lista empujaba el bloque
            del perfil fuera de la pantalla y "Cerrar sesion" quedaba inalcanzable.
            -mx/px (y -my/py): mismo lugar, pero con aire para que el zoom de
            `nav-zoom` no salga cortado por el overflow. */}
        <nav className="-mx-3 px-3 -my-0.5 py-0.5 flex flex-col gap-1 flex-1 min-h-0 overflow-y-auto overscroll-contain hide-scrollbar">
          {agrupado ? (
            <>
              {fijos.map(linkEscritorio)}
              {agrupado.map((s) => {
                const abierta = !cerradas.includes(s.grupo) || s.grupo === grupoActivo;
                // Si Producción quedó escondida, su puntito sube al encabezado:
                // un aviso que no se ve es un aviso perdido.
                const avisa = !abierta && hayNovedades && s.items.some((l) => l.href === "/admin/produccion");
                // Igual la onda de REAPER: un render en curso no se esconde con el área.
                const renderEnArea = !abierta && renders && s.items.some((l) => l.href === REAPER) ? renders : null;
                return (
                  <div key={s.grupo} className="mt-3 first:mt-0">
                    <button
                      onClick={() => alternarArea(s.grupo)}
                      aria-expanded={abierta}
                      title={abierta ? "Cerrar esta área" : "Abrir esta área"}
                      className="w-full flex items-center gap-1 px-3 pb-1 text-left cursor-pointer group/area"
                    >
                      <ChevronRight
                        size={10}
                        className={`shrink-0 text-white/25 transition-transform duration-200 motion-reduce:transition-none ${abierta ? "rotate-90" : ""}`}
                      />
                      <span className="text-[10px] uppercase tracking-wider text-white/25 group-hover/area:text-white/50 transition-colors">
                        {GRUPO_LABEL[s.grupo]}
                      </span>
                      {avisa && <span className="ml-auto w-1.5 h-1.5 rounded-full bg-lgb-red" title="Hay novedades adentro" />}
                      {renderEnArea && <IndicadorRender r={renderEnArea} chico className="ml-auto" />}
                    </button>

                    {/* 0fr → 1fr: se desliza sin tener que saber de antemano cuánto mide. */}
                    <div
                      className={`grid transition-[grid-template-rows] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                        abierta ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                      }`}
                    >
                      <div className="-mx-3 px-3 overflow-hidden min-h-0">
                        <div className="flex flex-col gap-1 py-0.5">{s.items.map(linkEscritorio)}</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </>
          ) : (
            links.map(linkEscritorio)
          )}

          {/* Acceso directo al chatbot (herramienta externa) */}
          <a
            href={CHATBOT_URL}
            target="_blank"
            rel="noopener noreferrer"
            {...animIcono}
            className="nav-zoom flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-white/50 hover:text-white hover:bg-white/5 transition-colors"
          >
            <Bot size={17} data-ico="chatbot" />
            Chatbot
            <ExternalLink size={12} className="ml-auto opacity-40" />
          </a>
        </nav>

        <div className="border-t border-white/5 pt-3 mt-2 shrink-0">
          {/* Quién está usando el panel. Lleva a Ajustes, que es donde se edita. */}
          <Link href="/admin/ajustes" {...animIcono} className="nav-zoom flex items-center gap-2.5 px-3 mb-2 group" title="Ver mi perfil">
            {foto ? (
              // <img> normal: el avatar mide 28px y next/image obligaría a tocar remotePatterns.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={foto} alt="" className="w-7 h-7 rounded-full object-cover shrink-0" />
            ) : (
              <span className="w-7 h-7 rounded-full bg-lgb-red/15 text-lgb-red text-[10px] flex items-center justify-center shrink-0">
                {inicialesDe(nombre, email)}
              </span>
            )}
            <span className="min-w-0">
              <span className="block text-xs text-white/60 group-hover:text-white truncate transition-colors">{nombre || email}</span>
              {nombre && <span className="block text-[10px] text-white/25 truncate">{email}</span>}
            </span>
          </Link>
          <button
            onClick={logout}
            {...animIcono}
            className="nav-zoom flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-white/50 hover:text-white hover:bg-white/5 transition-colors w-full cursor-pointer"
          >
            <LogOut size={16} data-ico="salir" />
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Barra inferior móvil (scrollable: caben todas las secciones).
          El padding inferior respeta el "safe area" del iPhone para que la barra
          suba y no choque con la barra de gestos/home indicator.
          Imán: cada botón mide exactamente 1/--por-vista del ancho útil y se
          engancha al borde izquierdo (scroll-snap mandatory). Como todos miden
          igual y el tope derecho también cae en múltiplo exacto, al soltar el
          dedo NUNCA queda un icono partido. La desaceleración la pone el propio
          sistema (en iOS es la misma curva de sus apps). */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-lgb-dark border-t border-white/10 flex items-center overflow-x-auto overscroll-x-contain hide-scrollbar px-2 pt-2 snap-x snap-mandatory scroll-px-2 [--por-vista:5] min-[520px]:[--por-vista:6] min-[640px]:[--por-vista:7]"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 0.6rem)" }}
      >
        {links.map((l) => {
          const Icon = l.icon;
          const active = isActive(l.href);
          return (
            <Link
              key={l.href}
              href={l.href}
              {...animIcono}
              className={`relative ${BOTON_MOVIL} ${
                active ? "text-lgb-red bg-lgb-red/10" : "text-white/45"
              }`}
            >
              <Icon size={23} data-ico={l.ico} />
              <span className="max-w-full truncate">{l.label}</span>
              {/* Pegados al icono (el botón ahora es más ancho que él). */}
              {l.href === "/admin/produccion" && hayNovedades && (
                <span className="absolute top-1 left-[calc(50%+7px)] w-2 h-2 rounded-full bg-lgb-red" />
              )}
              {l.href === REAPER && renders && (
                <IndicadorRender r={renders} chico className="absolute top-1.5 left-[calc(50%+6px)]" />
              )}
            </Link>
          );
        })}
        <a
          href={CHATBOT_URL}
          target="_blank"
          rel="noopener noreferrer"
          {...animIcono}
          className={`${BOTON_MOVIL} text-white/45`}
        >
          <Bot size={23} data-ico="chatbot" />
          Chatbot
        </a>
        <button
          onClick={logout}
          {...animIcono}
          className={`${BOTON_MOVIL} text-white/45 cursor-pointer`}
        >
          <LogOut size={23} data-ico="salir" />
          <span>Salir</span>
        </button>
      </nav>
    </>
  );
}

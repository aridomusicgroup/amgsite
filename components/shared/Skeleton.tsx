import type { ReactNode } from "react";

/**
 * Piezas de las pantallas de carga (`loading.tsx`).
 *
 * Un "skeleton" dibuja la forma de lo que va a aparecer mientras el servidor
 * responde, para que al darle clic a un módulo la pantalla reaccione al
 * instante en vez de quedarse congelada en la anterior.
 *
 * Todo es servidor (sin estado) y usa las mismas clases de color que las
 * pantallas reales (`bg-white/[0.03]`, `border-white/8`…), así que el modo
 * claro del panel (`.panel-light`, que redefine `white`) lo voltea solo.
 *
 * El latido (`animate-pulse`) se apaga con `prefers-reduced-motion`.
 */

const BLOQUE = "bg-white/[0.07] animate-pulse motion-reduce:animate-none";
// Redondeo por defecto. Va aparte porque dos clases `rounded-*` juntas no se
// pisan por orden de escritura: `rounded-md` le ganaba a `rounded-full` y los
// círculos y píldoras salían cuadrados.
const TRAE_REDONDEO = /(^|\s)rounded(-|\s|$)/;
const TARJETA = "rounded-2xl border border-white/8 bg-white/[0.03]";

// Anchos variados para que varias píldoras seguidas no parezcan una regla.
const ANCHOS_CHIP = ["w-16", "w-24", "w-20", "w-28", "w-20", "w-24", "w-16"];
// Alturas de barra (en %) de una gráfica de barras inventada.
const ALTURAS_BARRA = ["h-[35%]", "h-[60%]", "h-[45%]", "h-[80%]", "h-[55%]", "h-[70%]", "h-[40%]", "h-[90%]", "h-[65%]", "h-[50%]", "h-[75%]", "h-[58%]"];

/** Un bloque gris que respira. Dale el tamaño (y si quieres, el redondeo) con `className`. */
export function Sk({ className = "" }: { className?: string }) {
  const redondeo = TRAE_REDONDEO.test(className) ? "" : "rounded-md ";
  return <div aria-hidden className={`${redondeo}${BLOQUE} ${className}`} />;
}

/** Envoltura de toda pantalla de carga: avisa a los lectores de pantalla. */
export function SkRaiz({ children, etiqueta = "Cargando" }: { children: ReactNode; etiqueta?: string }) {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">{etiqueta}…</span>
      {children}
    </div>
  );
}

/**
 * Encabezado de página. Con `titulo` se escribe el texto real (es estático y
 * así se ve dónde estás); sin él, se dibuja un bloque.
 */
export function SkEncabezado({ titulo, subtitulo, acciones }: {
  titulo?: string;
  subtitulo?: string;
  acciones?: ReactNode;
}) {
  return (
    <div className="mb-6 flex items-start justify-between gap-4">
      <div>
        {titulo ? (
          <h1 className="font-coolvetica text-3xl">{titulo}</h1>
        ) : (
          <Sk className="h-8 w-52 my-0.5" />
        )}
        {subtitulo ? (
          <p className="text-white/40 text-sm mt-1">{subtitulo}</p>
        ) : (
          <Sk className="h-4 w-72 max-w-full mt-2.5" />
        )}
      </div>
      {acciones}
    </div>
  );
}

/** Tarjeta de indicador (número grande y su etiqueta). `grande` = la del Dashboard. */
export function SkKpi({ grande = false }: { grande?: boolean }) {
  return (
    <div className={`border border-white/10 bg-white/[0.03] ${grande ? "rounded-2xl p-4 sm:p-5" : "rounded-xl p-4"}`}>
      <Sk className="h-6 w-24 my-1" />
      <Sk className="h-3 w-20 mt-2.5" />
    </div>
  );
}

/**
 * Rejilla de `cantidad` indicadores. `columnas` es la clase de Tailwind de las
 * columnas; `separacion`, la del hueco entre tarjetas.
 */
export function SkKpis({ cantidad, columnas, grande = false, separacion = "gap-3" }: {
  cantidad: number;
  columnas: string;
  grande?: boolean;
  separacion?: string;
}) {
  return (
    <div className={`grid ${separacion} ${columnas}`}>
      {Array.from({ length: cantidad }, (_, i) => <SkKpi key={i} grande={grande} />)}
    </div>
  );
}

/** Tarjeta contenedora con el mismo marco que las reales. */
export function SkTarjeta({ children, className = "p-5" }: { children: ReactNode; className?: string }) {
  return <div className={`${TARJETA} ${className}`}>{children}</div>;
}

/** Tarjeta con título y una gráfica de barras inventada. */
export function SkGrafica({ alto = "h-48" }: { alto?: string }) {
  return (
    <SkTarjeta>
      <Sk className="h-5 w-48 mb-4" />
      <div className={`flex items-end gap-2 ${alto}`}>
        {ALTURAS_BARRA.map((h, i) => <Sk key={i} className={`flex-1 ${h}`} />)}
      </div>
    </SkTarjeta>
  );
}

/** Renglón de lista: dos líneas de texto y, si toca, un botón a la derecha. */
export function SkFila({ conBoton = true }: { conBoton?: boolean }) {
  return (
    <div className={`flex items-center gap-3 p-4 ${TARJETA}`}>
      <div className="min-w-0 flex-1">
        <Sk className="h-4 w-2/3 max-w-xs" />
        <Sk className="h-3 w-1/3 max-w-[10rem] mt-2" />
      </div>
      {conBoton && <Sk className="h-8 w-24 rounded-full shrink-0" />}
    </div>
  );
}

/** Varias filas seguidas. */
export function SkFilas({ cantidad, conBoton = true }: { cantidad: number; conBoton?: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      {Array.from({ length: cantidad }, (_, i) => <SkFila key={i} conBoton={conBoton} />)}
    </div>
  );
}

/** Fila de píldoras (filtros, pestañas). `clase` = alto/forma de cada una. */
export function SkChips({ cantidad, clase = "h-8 rounded-full" }: { cantidad: number; clase?: string }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {Array.from({ length: cantidad }, (_, i) => <Sk key={i} className={`${clase} ${ANCHOS_CHIP[i % ANCHOS_CHIP.length]}`} />)}
    </div>
  );
}

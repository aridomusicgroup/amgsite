import { fmt } from "@/lib/cotizador";
import { Accion } from "@/components/studios/Accion";
import { BOTON, ERROR, SUBTITULO } from "@/components/studios/estilos";
import type { TextosCotizador } from "./textos";
import type { useCotizacion } from "./useCotizacion";

type Props = { c: ReturnType<typeof useCotizacion>; t: TextosCotizador };

function Total({ total, className }: { total: number; className: string }) {
  return <span className={`precio leading-none ${className}`}>{fmt(total)} <span className="text-base tracking-normal text-st-crema/65">MXN</span></span>;
}

/** En computadora acompaña al bajar. En celular va al final y el botón de pagar vive en `BarraPago`. */
export function Resumen({ c, t }: Props) {
  const vacia = c.total === 0;
  return (
    <aside aria-label={t.resumen} className="mt-20 lg:sticky lg:top-12 lg:mt-0">
      <h2 className={SUBTITULO}>{t.resumen}</h2>
      {vacia ? (
        <p className="mt-5 text-lg leading-snug text-st-crema/65">{t.vacia}</p>
      ) : (
        <ul className="mt-5 grid gap-2.5 text-lg leading-snug">
          {c.lineas.map((l) => (
            <li key={l.label} className="flex justify-between gap-5">
              <span className="text-st-crema/65">{l.label}</span>
              <span className="precio">{fmt(l.price)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-7 flex items-baseline justify-between gap-4 border-t border-st-crema/25 pt-6 text-lg">
        {t.total} <Total total={c.total} className="text-[2.75rem]" />
      </p>
      <div className="hidden lg:block">
        {c.error && <p role="alert" className={`${ERROR} mt-6`}>{c.error}</p>}
        <button type="button" onClick={c.pagar} disabled={vacia || c.pagando} className={`${BOTON} mt-7 w-full`}>{c.pagando ? t.pagando : t.pagar}</button>
      </div>
      {!vacia && <Accion href={c.whatsapp} className="mt-4">{t.whatsapp}</Accion>}
      <div className="mt-6 grid gap-3 text-base leading-snug text-st-crema/65">
        <p>{t.moneda}</p>
        <p>{t.despues}</p>
        <p>{t.terminos}</p>
      </div>
    </aside>
  );
}

/** Total y pagar, siempre a la mano en celular. `sticky`: al final se queda en su lugar y no tapa el pie. */
export function BarraPago({ c, t }: Props) {
  return (
    <div className="sticky bottom-0 z-10 -mx-6 mt-10 bg-st-carbon px-6 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-12 sm:px-12 lg:hidden">
      {c.error && <p role="alert" className={`${ERROR} mb-3`}>{c.error}</p>}
      <div className="flex items-center justify-between gap-4">
        <Total total={c.total} className="text-2xl" />
        <button type="button" onClick={c.pagar} disabled={c.total === 0 || c.pagando} className={`${BOTON} min-h-12! px-5! whitespace-nowrap`}>{c.pagando ? t.pagando : t.pagar}</button>
      </div>
    </div>
  );
}

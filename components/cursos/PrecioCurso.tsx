import { descuentoPct, pesos, textoCierre, type Venta } from "@/lib/cursos-tipos";

const PRECIO = "precio text-[2.75rem] leading-none";
const NOTA = "precio mt-2 text-lg leading-snug text-st-crema/65";
const Mxn = () => <span className="text-base tracking-normal text-st-crema/65">MXN</span>;

/*
 * El precio de un curso según su estado de venta (lo calcula el servidor con
 * `estadoVenta`): en preventa, precio fundador con el regular tachado, lugares
 * y cierre; cerrada, cuándo abre; a la venta, el precio normal. Sin hooks:
 * sirve en la página de venta, en /cursos y en el banco de pruebas.
 */
export function PrecioCurso({ venta, className = "" }: { venta: Venta; className?: string }) {
  if (venta.estado === "preventa" && venta.precio) {
    const desc = descuentoPct(venta.precio, venta.precioRegular);
    return (
      <div className={className}>
        <p className={PRECIO}>{pesos(venta.precio)} <Mxn /></p>
        <p className={NOTA}>
          Precio de fundador{desc ? `, ${desc}% menos` : ""}.
          {venta.precioRegular ? ` Al lanzar, el curso cuesta ${pesos(venta.precioRegular)} MXN.` : ""}
        </p>
        {venta.cupo && venta.quedan != null && <p className={NOTA}>Quedan {venta.quedan} de {venta.cupo} lugares.</p>}
        {venta.diasParaCierre != null && <p className={NOTA}>La preventa {textoCierre(venta.diasParaCierre).toLowerCase()}.</p>}
      </div>
    );
  }

  if (venta.estado === "preventa_cerrada") {
    return (
      <div className={className}>
        <p className="text-3xl leading-none tracking-[-0.02em]">
          {venta.motivoCierre === "cupo" ? "Preventa llena" : venta.motivoCierre === "fecha" ? "Preventa cerrada" : "Muy pronto"}
        </p>
        <p className={NOTA}>
          {venta.lanzamiento ? `Lanzamiento: ${venta.lanzamiento}.` : "Estamos terminando de grabar."}
          {venta.precioRegular ? ` Precio al lanzar: ${pesos(venta.precioRegular)} MXN.` : ""}
        </p>
      </div>
    );
  }

  return venta.precio ? <p className={`${PRECIO} ${className}`}>{pesos(venta.precio)} <Mxn /></p> : null;
}

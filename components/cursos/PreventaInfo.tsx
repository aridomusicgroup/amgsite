import { pesos, type Venta } from "@/lib/cursos-tipos";
import { SUBTITULO, TITULO } from "@/components/studios/estilos";
import { ORILLA } from "@/components/studios/textos";

/** "Cómo funciona la preventa" + bonos de fundador. Sin hooks (servidor o banco de pruebas). */
export function PreventaInfo({ venta, bonos }: { venta: Venta; bonos: string[] }) {
  const pasos = [
    {
      t: "Apartas tu lugar hoy",
      d: venta.precio && venta.precioRegular
        ? `Al precio de fundador: ${pesos(venta.precio)} en lugar de ${pesos(venta.precioRegular)} MXN.`
        : "Al precio de fundador, el más bajo que va a tener el curso.",
    },
    { t: "Terminamos de grabarlo", d: "Estamos grabando y editando cada lección para que salga completo y bien hecho." },
    {
      t: "Te avisamos al lanzar",
      d: `${venta.lanzamiento ? `Lanzamiento: ${venta.lanzamiento}. ` : ""}Ese día te llega un correo y entras a todo el curso con tu cuenta.`,
    },
    { t: "Tu precio ya no sube", d: "Pagas una vez. Cuando el curso suba al precio normal, tú ya estás dentro." },
  ];

  return (
    <section className={`${ORILLA} pb-24 sm:pb-32`}>
      <h2 className={TITULO}>Cómo funciona la preventa</h2>
      <ol className="mt-10 grid gap-x-[6vw] gap-y-9 sm:mt-14 sm:grid-cols-2">
        {pasos.map((p) => (
          <li key={p.t}>
            <h3 className={SUBTITULO}>{p.t}</h3>
            <p className="mt-2 max-w-[42ch] text-lg leading-snug text-st-crema/65">{p.d}</p>
          </li>
        ))}
      </ol>
      {bonos.length > 0 && (
        <div className="mt-14 bg-st-borgona px-6 py-9 sm:px-9">
          <h3 className={SUBTITULO}>Bonos sólo para fundadores</h3>
          <ul className="mt-4 grid gap-1.5 text-lg leading-snug text-st-crema/80">{bonos.map((b) => <li key={b}>{b}</li>)}</ul>
        </div>
      )}
    </section>
  );
}

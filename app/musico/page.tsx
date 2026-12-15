import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Image from "next/image";
import { Music2, LogOut, Check, ChevronDown } from "lucide-react";
import { getMusicoId } from "@/lib/musico-auth";
import { getMusico, asignacionesDeMusico, type AsignacionMusico } from "@/lib/musico-data";
import { TarjetaAsignacion, entregada } from "@/components/musico/TarjetaAsignacion";
import { codigoDeEnvio } from "@/lib/musico-envio-server";

export const metadata: Metadata = {
  title: "Mis grabaciones — ARIDO",
  robots: { index: false },
  icons: { icon: "/icon-lgb.png" },
};

export const dynamic = "force-dynamic";

export default async function MusicoPage() {
  const id = await getMusicoId();
  if (!id) redirect("/musico/enlace");

  // Se revalida el portal en cada carga: si le apagaron el acceso, su cookie
  // de 30 días deja de servir aquí mismo.
  const musico = await getMusico(id);
  if (!musico) redirect("/musico/enlace?e=sinacceso");

  const asignaciones = await asignacionesDeMusico(id);
  // Pendiente = todavía no mandó su pista. Se mide por lo que subió y no por
  // `estado`, que solo avanza a "aceptado" cuando alguien del estudio lo marca:
  // con eso, una grabación ya entregada seguía contándose como pendiente y el
  // encabezado contradecía a la tarjeta, que ya decía "Entregado".
  const pendientes = asignaciones.filter((a) => !entregada(a));
  // Lo que ya subió y todavía puede quitar (no ha entrado a REAPER) se queda,
  // plegado, para que no compita con lo nuevo. En cuanto el estudio lo mete al
  // proyecto y "Grabar X" está palomeada, se va solo (`musico-visible.ts`).
  const entregadas = asignaciones.filter(entregada);

  // A Charly lo graba Diego guerra: su portal es de consulta (ve qué le toca,
  // la referencia y el tempo) y no se le ofrece subir nada.
  const teGraba = musico.grabadoPor?.nombre ?? null;
  // El código de envío sólo se ofrece donde hay proyecto de REAPER (y por tanto script).
  const tarjeta = (a: AsignacionMusico) => (
    <TarjetaAsignacion key={a.id} a={a} teGraba={teGraba}
      codigo={!teGraba && a.proyectoReaper ? codigoDeEnvio(id, a.id) : null} />
  );

  return (
    <main className="min-h-screen bg-lgb-black text-white">
      <div className="max-w-2xl mx-auto px-5 py-8 sm:py-12">
        <header className="flex items-start justify-between gap-4 mb-8">
          <div>
            <Image src="/logos/arido-blanco.png" alt="ARIDO" width={120} height={40}
              className="h-8 w-auto object-contain mb-3" />
            <h1 className="font-coolvetica text-2xl">Hola, {musico.nombre.split(" ")[0]}</h1>
            <p className="text-white/40 text-sm mt-0.5">
              {pendientes.length === 0
                ? "No tienes grabaciones pendientes."
                : pendientes.length === 1
                  ? "Tienes 1 grabación pendiente."
                  : `Tienes ${pendientes.length} grabaciones pendientes.`}
            </p>
          </div>
          <a href="/api/musico/logout"
            className="flex items-center gap-1.5 text-white/30 hover:text-white text-xs transition-colors shrink-0 mt-1">
            <LogOut size={13} /> Salir
          </a>
        </header>

        {asignaciones.length === 0 ? (
          <div className="rounded-2xl border border-white/8 bg-white/[0.03] p-8 text-center">
            <Music2 size={22} className="text-white/20 mx-auto mb-3" />
            <p className="text-sm text-white/50">Por ahora no tienes nada pendiente.</p>
            <p className="text-xs text-white/30 mt-1.5">
              Cuando el estudio te asigne una canción, aparece aquí y te llega un correo.
              Lo que ya quedó grabado se quita solo.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {pendientes.map(tarjeta)}

            {entregadas.length > 0 && (
              // <details> y no un botón: esto es una página de servidor y no
              // vale traerse React al navegador para plegar una lista.
              <details className="rounded-2xl border border-white/8 bg-white/[0.02] group">
                <summary className="flex items-center gap-2 px-5 py-3.5 cursor-pointer text-sm text-white/45 hover:text-white/70 transition-colors list-none [&::-webkit-details-marker]:hidden">
                  <Check size={14} className="text-green-400/60 shrink-0" />
                  <span className="flex-1">
                    {entregadas.length === 1
                      ? "1 grabación que ya entregaste"
                      : `${entregadas.length} grabaciones que ya entregaste`}
                  </span>
                  <ChevronDown size={15} className="shrink-0 transition-transform group-open:rotate-180" />
                </summary>
                <div className="px-2.5 pb-2.5 space-y-3">
                  {entregadas.map(tarjeta)}
                </div>
              </details>
            )}
          </div>
        )}

        <p className="text-white/20 text-[11px] text-center mt-10 leading-relaxed">
          Este portal es solo tuyo. Lo que subas aquí llega directo al estudio.
        </p>
      </div>
    </main>
  );
}

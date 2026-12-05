import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Image from "next/image";
import { Music2, CalendarClock, LogOut, Check, ChevronDown } from "lucide-react";
import { getMusicoId } from "@/lib/musico-auth";
import { getMusico, asignacionesDeMusico, type AsignacionMusico } from "@/lib/musico-data";
import { SubirParte } from "@/components/musico/SubirParte";
import { ReferenciaAudio } from "@/components/musico/ReferenciaAudio";
import { ProyectoReaper } from "@/components/musico/ProyectoReaper";
import { CodigoReaper } from "@/components/musico/CodigoReaper";
import { codigoDeEnvio } from "@/lib/musico-envio-server";

export const metadata: Metadata = {
  title: "Mis grabaciones — ARIDO",
  robots: { index: false },
  icons: { icon: "/icon-lgb.png" },
};

export const dynamic = "force-dynamic";

const fecha = (s: string) =>
  new Date(s + "T12:00:00").toLocaleDateString("es-MX", { day: "2-digit", month: "long" });

/**
 * Cuántas pistas se le piden. Con un instrumento de dos canales —Martín manda
 * primera y segunda charcheta— una sola pista todavía no es "entregado".
 */
const piden = (a: AsignacionMusico) => Math.max(1, a.canales.length);
// Sólo los huecos que se le PIDEN: las pistas extra del trombón (2, 3, 4) son
// un bono, no deben dar "3 de 1".
const subidas = (a: AsignacionMusico) =>
  new Set(a.archivos.filter((x) => x.clase === "stem" && x.slot < piden(a)).map((x) => x.slot)).size;
const entregada = (a: AsignacionMusico) => subidas(a) >= piden(a);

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
  // Lo ya entregado NO se borra —puede necesitar resubir algo— pero tampoco
  // compite por la atención: una canción sigue apareciendo aquí hasta que el
  // proyecto se cierra, que puede ser semanas después de que él terminó. Con
  // las dos juntas, la de arriba parecía la única y lo nuevo pasaba por viejo.
  const entregadas = asignaciones.filter(entregada);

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
            <p className="text-sm text-white/50">Todavía no hay nada asignado para ti.</p>
            <p className="text-xs text-white/30 mt-1.5">
              Cuando el estudio te asigne una canción, aparece aquí y te llega un correo.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {pendientes.map((a) => <Tarjeta key={a.id} a={a} musicoId={id} />)}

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
                  {entregadas.map((a) => <Tarjeta key={a.id} a={a} musicoId={id} />)}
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

function Tarjeta({ a, musicoId }: { a: AsignacionMusico; musicoId: string }) {
  // El código de envío sólo se ofrece donde hay proyecto de REAPER (y por tanto script).
  const codigo = a.proyectoReaper ? codigoDeEnvio(musicoId, a.id) : null;
  const vencida = a.fechaLimite && !a.hecha && a.fechaLimite < new Date().toISOString().slice(0, 10);
  const hechas = subidas(a);
  const total = piden(a);
  const completo = hechas >= total;

  return (
    <section className="rounded-2xl border border-white/8 bg-white/[0.03] p-5">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <p className="font-coolvetica text-lg truncate">{a.cancion}</p>
          {a.tema && <p className="text-white/35 text-xs truncate">{a.proyecto}</p>}
          <p className="text-lgb-red text-sm mt-0.5">{a.instrumento}</p>
        </div>
        {hechas > 0 && (
          <span className={`flex items-center gap-1 text-[11px] rounded-full px-2.5 py-1 shrink-0 border ${
            completo
              ? "text-green-300 bg-green-500/10 border-green-500/25"
              : "text-amber-300 bg-amber-500/10 border-amber-500/25"
          }`}>
            <Check size={11} /> {completo ? "Entregado" : `${hechas} de ${total}`}
          </span>
        )}
      </div>

      {a.fechaLimite && (
        <p className={`flex items-center gap-1.5 text-xs mb-3 ${vencida ? "text-red-300" : "text-white/45"}`}>
          <CalendarClock size={13} />
          {vencida ? "Se pasó la fecha: " : "Para el "}{fecha(a.fechaLimite)}
        </p>
      )}

      {a.nota && (
        <div className="rounded-xl border border-white/8 bg-white/[0.02] px-3.5 py-3 mb-3">
          <p className="text-[10px] uppercase tracking-wider text-white/30 mb-1">Indicaciones</p>
          <p className="text-sm text-white/70 whitespace-pre-wrap break-words">{a.nota}</p>
        </div>
      )}

      {(a.bpm || a.tonalidad || a.compas) && (
        // Lo mismo que trae el correo del previo, para no tener que buscarlo.
        <dl className="grid grid-cols-3 rounded-xl border border-white/8 bg-white/[0.02] mb-3 divide-x divide-white/8 text-center">
          {[["Tempo", a.bpm ? `${a.bpm} bpm` : null], ["Tonalidad", a.tonalidad], ["Compás", a.compas]].map(([k, v]) => (
            <div key={k} className="px-2 py-2.5 min-w-0">
              <dt className="text-[11px] uppercase tracking-wider text-white/35">{k}</dt>
              <dd className={`text-sm mt-0.5 truncate ${v ? "text-white" : "text-white/25"}`}>{v ?? "—"}</dd>
            </div>
          ))}
        </dl>
      )}

      {a.referencia && (
        <ReferenciaAudio asignacionId={a.id} urlDrive={a.referencia}
          reproducible={a.referenciaReproducible} titulo={a.cancion} />
      )}

      {a.proyectoReaper && <ProyectoReaper urlDrive={a.proyectoReaper} />}
      {codigo && <CodigoReaper codigo={codigo} />}

      <SubirParte
        asignacionId={a.id}
        archivos={a.archivos}
        canales={a.canales}
        destino={a.tema ? `${a.tema} · ${a.proyecto}` : a.proyecto}
        duracionRef={a.duracionRef}
        temaRef={a.cancion}
      />
    </section>
  );
}

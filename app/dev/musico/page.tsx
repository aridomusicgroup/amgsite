import { notFound } from "next/navigation";
import { SubirParte } from "@/components/musico/SubirParte";
import { ReferenciaAudio } from "@/components/musico/ReferenciaAudio";
import { ProyectoReaper } from "@/components/musico/ProyectoReaper";
import { previoMusicoEmail } from "@/lib/emails";
import type { ArchivoMusico, AsignacionMusico } from "@/lib/musico-data";
import { TarjetaAsignacion } from "@/components/musico/TarjetaAsignacion";

/**
 * Banco de pruebas del portal del músico (/musico pide su enlace) y del correo
 * del previo: el trombón con pistas extra, las charchetas con L/R, y el correo
 * con compás e indicación de formato. En producción no existe.
 */
const archivo = (id: string, slot: number, nombre: string, importado = false): ArchivoMusico => ({
  id, clase: "stem", slot, nombre, subido_at: "2026-09-29T22:51:11Z",
  aprobado_at: null, bajado_at: importado ? "2026-09-29T22:54:01Z" : null, importado_at: importado ? "2026-09-29T22:54:03Z" : null,
});

/** CACHORRAS de "Pero No Destruido": Charly toca el trombón y lo graba Diego guerra. */
const cachorras: AsignacionMusico = {
  id: "a3", instrumento: "Trombón", nota: null, estado: "pendiente",
  cancion: "CACHORRAS", proyecto: "Pero No Destruido", tema: "CACHORRAS", tarea: "CACHORRAS",
  fechaLimite: "2026-12-20", hecha: false,
  referencia: "https://drive.google.com/file/d/1aBcD_efGhIjKlMnOpQrStUvWxYz-0123456/view", referenciaReproducible: true,
  proyectoReaper: "https://drive.google.com/file/d/1zIpPrOyEcToReApEr_0123456789abcdef/view",
  canales: [], duracionRef: 174, bpm: 96, tonalidad: "Am", compas: "4/4", archivos: [], grabasA: [],
};

export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  // Un enlace de Drive de ejemplo: así el botón de descarga sale como sale de verdad.
  const drive = "https://drive.google.com/file/d/1aBcD_efGhIjKlMnOpQrStUvWxYz-0123456/view";
  const datos = {
    musico: "Diego", proyecto: "EFÍMERO", bpm: 123, tonalidad: "Em", compas: "6/8",
    instrumentos: ["Trombón"], nota: "Entras en el segundo coro.", url: drive,
  };
  const correo = previoMusicoEmail({ ...datos, portalUrl: "https://aridomusicgroup.com/musico/entrar?token=ejemplo" });
  // El músico sin portal prendido: el correo sale sin el botón del portal.
  const correoSinPortal = previoMusicoEmail(datos);
  // Con el proyecto de REAPER para grabar (el zip del instrumento del músico).
  const correoConProyecto = previoMusicoEmail({
    ...datos, portalUrl: "https://aridomusicgroup.com/musico/entrar?token=ejemplo",
    proyectoUrl: "https://drive.google.com/file/d/1zIpPrOyEcToReApEr_0123456789abcdef/view",
  });
  return (
    <main data-studios data-portal className="min-h-screen bg-lgb-black text-white p-4 sm:p-8">
      <div className="max-w-xl mx-auto space-y-6">
        <p className="text-xs text-white/40">Así lo ve Charly (lo graba Diego): consulta, sin subir.</p>
        <TarjetaAsignacion a={cachorras} teGraba="Diego guerra" codigo={null} />
        <p className="text-xs text-white/40">Con una corrección pedida: vuelve aunque ya estuviera grabada.</p>
        <TarjetaAsignacion teGraba={null} codigo={null} a={{
          ...cachorras, id: "a4", hecha: true, proyectoReaper: null, canales: ["L", "R"],
          archivos: [archivo("c1", 0, "cachorras L.wav", true), archivo("c2", 1, "cachorras R.wav", true)],
          correccion: {
            ronda: 2, huecos: [1], fechaLimite: "2026-12-28", hayMezcla: true,
            texto: "Del 1:10 a 1:25 el remate va más corto.\nLo demás queda igual.",
          },
        }} />
        <p className="text-xs text-white/40">Así lo ve Diego: la misma canción, con la subida.</p>
        <TarjetaAsignacion a={{ ...cachorras, grabasA: ["Charly"] }} teGraba={null} codigo="ARD-7Q2X-K9" />
        <section className="rounded-2xl border border-white/8 bg-white/[0.03] p-5">
          <p className="font-coolvetica text-lg">EFÍMERO</p>
          <p className="text-lgb-red text-sm mb-3">Trombón · sin canales fijos, ya mandó 2</p>
          <dl className="grid grid-cols-3 rounded-xl border border-white/8 bg-white/[0.02] mb-3 divide-x divide-white/8 text-center">
            {[["Tempo", "123 bpm"], ["Tonalidad", "Em"], ["Compás", "6/8"]].map(([k, v]) => (
              <div key={k} className="px-2 py-2.5"><dt className="text-[11px] uppercase tracking-wider text-white/35">{k}</dt><dd className="text-sm mt-0.5">{v}</dd></div>
            ))}
          </dl>
          <ReferenciaAudio asignacionId="a1" urlDrive={drive} reproducible titulo="EFÍMERO" />
          <ProyectoReaper urlDrive="https://drive.google.com/file/d/1zIpPrOyEcToReApEr_0123456789abcdef/view" />
          <SubirParte asignacionId="a1" canales={[]} destino="EFÍMERO · TRiP MX" duracionRef={186} temaRef="EFÍMERO"
            archivos={[archivo("f1", 0, "efimero wav 1.wav", true), archivo("f2", 1, "efimero wav 2.wav")]} />
        </section>
        <section className="rounded-2xl border border-white/8 bg-white/[0.03] p-5">
          <p className="font-coolvetica text-lg">SANGRELOCO</p>
          <p className="text-lgb-red text-sm mb-3">Charchetas · canales L, R</p>
          {/* Sin archivo reproducible detrás: cae al enlace de Drive de siempre. */}
          <ReferenciaAudio asignacionId="a2" urlDrive={drive} reproducible={false} titulo="SANGRELOCO" />
          <SubirParte asignacionId="a2" canales={["L", "R"]} destino="SANGRELOCO" duracionRef={null} temaRef="SANGRELOCO" archivos={[]} />
        </section>
        <p className="text-xs text-white/40">Correo del previo: {correo.subject}</p>
        <iframe title="Correo del previo" srcDoc={correo.html} className="w-full h-[1100px] rounded-xl bg-white" />
        <p className="text-xs text-white/40">Con el proyecto de REAPER para grabar:</p>
        <iframe title="Correo del previo con proyecto" srcDoc={correoConProyecto.html} className="w-full h-[1300px] rounded-xl bg-white" />
        <p className="text-xs text-white/40">Mismo correo para un músico SIN portal (no lleva el botón del portal):</p>
        <iframe title="Correo del previo sin portal" srcDoc={correoSinPortal.html} className="w-full h-[1100px] rounded-xl bg-white" />
      </div>
    </main>
  );
}

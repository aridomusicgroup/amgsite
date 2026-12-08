"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Copy, ExternalLink, FolderOpen, Minus, Package } from "lucide-react";
import { datosParaBeatStars, enlacePaquete, FORMATOS_BEAT } from "@/lib/beat-proyecto";
import type { BeatPorPublicar, ListaPorPublicar, RenderDeBeat } from "@/lib/beat-publicar-server";

type Datos = ListaPorPublicar & { puedeRenderizar: boolean };

const API = "/api/admin/beat-publicar";
const REFRESCO_MS = 20_000;
const EN_CURSO = ["pendiente", "renderizando", "subiendo"];
const RENDER_TXT: Record<string, string> = {
  pendiente: "en cola", renderizando: "renderizando…", subiendo: "subiendo a Drive…", listo: "listo", error: "falló",
};

const campo =
  "w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-sm text-white placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-lgb-red";
const boton =
  "inline-flex items-center gap-1.5 text-[12px] px-2.5 py-1.5 rounded-lg border border-white/10 text-white/70 hover:text-white hover:border-white/30 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default";

const enviar = (cuerpo: Record<string, unknown>) =>
  fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });

const enCurso = (b: BeatPorPublicar) =>
  [b.renders.entregables, b.renders.stems].some((r) => r && EN_CURSO.includes(r.estado));

/** Los beats para canal que todavía no están en la tienda (ver lib/beat-publicar-server). */
export function BeatsPorPublicar({ onPublicado }: { onPublicado: () => void }) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const r = await fetch(API);
      const d = await r.json();
      if (!r.ok || !Array.isArray(d.beats)) { setError(d.error || "No se pudo leer lo que falta por publicar."); return null; }
      setDatos(d as Datos);
      setError(null);
      return d as Datos;
    } catch {
      setError("Error de conexión al leer lo que falta por publicar.");
      return null;
    }
  }, []);

  /** Pide a BeatStars el audio de los publicados que siguen ocultos. */
  const revisarAudio = useCallback(async () => {
    const r = await enviar({ accion: "audio" }).catch(() => null);
    const d = await r?.json().catch(() => null);
    if (d?.activados) { await cargar(); onPublicado(); }
    return Boolean(d?.activados);
  }, [cargar, onPublicado]);

  useEffect(() => {
    cargar().then((d) => { if (d?.beats.some((b) => b.esperandoAudio)) revisarAudio(); });
    // Sólo al abrir la pantalla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hayRender = datos?.beats.some(enCurso) ?? false;
  useEffect(() => {
    if (!hayRender) return;
    const id = setInterval(() => { if (!document.hidden) cargar(); }, REFRESCO_MS);
    return () => clearInterval(id);
  }, [hayRender, cargar]);

  if (error) return <p className="text-sm text-red-400 mb-6">{error}</p>;
  if (!datos?.beats.length) return null;

  return (
    <section className="mb-8" aria-labelledby="por-publicar">
      <h2 id="por-publicar" className="text-sm font-medium text-white/70">Por publicar ({datos.beats.length})</h2>
      <p className="text-white/40 text-[12px] mb-2">Beats para canal. Salen en la tienda hasta que pegues su link de BeatStars.</p>
      {datos.faltaSql && (
        <p className="text-[12px] text-amber-300 mb-2">Falta correr supabase-beat-id.sql en Supabase para ligar cada proyecto con su beat.</p>
      )}
      <ul className="space-y-3">
        {datos.beats.map((b) => (
          <li key={b.proyectoId} className="bg-white/[0.03] border border-white/10 rounded-2xl p-4">
            <TarjetaBeat
              b={b}
              etiquetas={datos.etiquetas}
              puedeRenderizar={datos.puedeRenderizar}
              onCambio={cargar}
              onPublicado={onPublicado}
              onRevisarAudio={revisarAudio}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

interface PropsTarjeta {
  b: BeatPorPublicar;
  etiquetas: string[];
  puedeRenderizar: boolean;
  onCambio: () => Promise<unknown>;
  onPublicado: () => void;
  onRevisarAudio: () => Promise<boolean>;
}

function TarjetaBeat({ b, etiquetas, puedeRenderizar, onCambio, onPublicado, onRevisarAudio }: PropsTarjeta) {
  const [form, setForm] = useState({ bpm: b.bpm ? String(b.bpm) : "", key: b.tonalidad ?? "", genre: "", link: "" });
  const [ocupado, setOcupado] = useState<"preparar" | "publicar" | "audio" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const preparar = async () => {
    setOcupado("preparar");
    setMsg(null);
    try {
      const r = await enviar({ accion: "preparar", proyectoId: b.proyectoId });
      const d = await r.json();
      setMsg(r.ok
        ? { ok: true, texto: "En cola: la compu del estudio renderiza MP3, WAV y stems." }
        : { ok: false, texto: d.error || "No se pudo preparar." });
      if (r.ok) await onCambio();
    } catch {
      setMsg({ ok: false, texto: "Error de conexión." });
    } finally {
      setOcupado(null);
    }
  };

  const publicar = async (confirmado: { sinArchivos?: boolean; confirmarLigar?: boolean } = {}) => {
    setOcupado("publicar");
    setMsg(null);
    try {
      const r = await enviar({ accion: "publicar", proyectoId: b.proyectoId, ...form, ...confirmado });
      const d = await r.json();
      if (r.status === 409 && d.faltan && !confirmado.sinArchivos) {
        const seguir = confirm(`${d.error}\n\nQuien compre una licencia que incluya eso no podrá descargarlo. ¿Publicar de todos modos?`);
        if (seguir) await publicar({ ...confirmado, sinArchivos: true });
        return;
      }
      if (r.status === 409 && d.yaEnTienda && !confirmado.confirmarLigar) {
        const seguir = confirm(`${d.error}\n\n¿Es el beat de este proyecto? Se ligan y, si ese beat no tenía descarga, usará los archivos de aquí.`);
        if (seguir) await publicar({ ...confirmado, confirmarLigar: true });
        return;
      }
      if (!r.ok) { setMsg({ ok: false, texto: d.error || "No se pudo publicar." }); return; }
      const hecho = d.ligado
        ? `✓ ${d.titulo} ya estaba en la tienda: quedó ligado.`
        : d.oculto
          ? `⏳ ${d.titulo} quedó guardado. Aparece en la tienda en cuanto BeatStars termine de convertir el audio.`
          : `✓ ${d.titulo} ya está en la tienda.`;
      if (d.aviso) alert(`${hecho}\n\n${d.aviso}`);
      setMsg({ ok: true, texto: hecho });
      onPublicado();
      await onCambio();
    } catch {
      setMsg({ ok: false, texto: "Error de conexión." });
    } finally {
      setOcupado(null);
    }
  };

  const revisar = async () => {
    setOcupado("audio");
    const activado = await onRevisarAudio();
    if (!activado) setMsg({ ok: false, texto: "BeatStars todavía no termina de convertir el audio." });
    setOcupado(null);
  };

  const copiar = async () => {
    const texto = datosParaBeatStars({ titulo: b.titulo, bpm: Number(form.bpm) || null, tonalidad: form.key.trim() || null, etiquetas });
    try {
      await navigator.clipboard.writeText(texto);
      setMsg({ ok: true, texto: "Datos copiados." });
    } catch {
      setMsg({ ok: false, texto: "El navegador no dejó copiar." });
    }
  };

  return (
    <>
      <div className="flex items-start gap-3">
        <p className="text-sm font-medium min-w-0 flex-1 break-words">{b.titulo}</p>
        {b.folio && (
          <Link href={`/admin/produccion?buscar=${encodeURIComponent(b.folio)}`} className="text-[11px] text-white/40 hover:text-white shrink-0 underline underline-offset-2">
            {b.folio}
          </Link>
        )}
      </div>

      {b.esperandoAudio ? (
        <div className="mt-2 flex items-center gap-3 flex-wrap">
          <p className="text-[12px] text-amber-300">Publicado y oculto: BeatStars todavía convierte el audio. Aparece solo.</p>
          <button type="button" onClick={revisar} disabled={ocupado !== null} className={boton}>Revisar ahora</button>
        </div>
      ) : (
        <>
          <div className="mt-2 flex items-center gap-1.5 flex-wrap">
            {FORMATOS_BEAT.map((f) => {
              const n = b.archivos?.[f] ?? 0;
              return (
                <span key={f} className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full ${n ? "bg-green-500/15 text-green-300" : "bg-white/5 text-white/40"}`}>
                  {n ? <Check size={11} /> : <Minus size={11} />} {f}{n > 1 ? ` · ${n}` : ""}
                </span>
              );
            })}
            {b.carpetaUrl && (
              <a href={b.carpetaUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] text-white/40 hover:text-white ml-1">
                <FolderOpen size={12} /> Carpeta
              </a>
            )}
          </div>
          <EstadoRenders entregables={b.renders.entregables} stems={b.renders.stems} />

          <div className="mt-3 flex gap-2 flex-wrap">
            {puedeRenderizar && (
              <button type="button" onClick={preparar} disabled={ocupado !== null || enCurso(b) || !b.reaperListo} className={boton}
                title={b.reaperListo ? "Renderiza MP3, WAV y stems" : "Su proyecto de REAPER todavía no se crea"}>
                <Package size={13} /> {ocupado === "preparar" ? "Enviando…" : "Preparar beat"}
              </button>
            )}
            {b.paquete && (
              <a href={enlacePaquete(b.paquete)} className={boton} title="Abre la carpeta con los archivos para subir (sólo en la compu del estudio)">
                <FolderOpen size={13} /> Abrir paquete
              </a>
            )}
            <a href="https://studio.beatstars.com/" target="_blank" rel="noopener noreferrer" className={boton}>
              <ExternalLink size={13} /> Ir a BeatStars
            </a>
            <button type="button" onClick={copiar} className={boton}><Copy size={13} /> Copiar datos</button>
          </div>

          <form onSubmit={(e) => { e.preventDefault(); void publicar(); }} className="mt-3 space-y-2">
            <div className="grid grid-cols-3 gap-2">
              <label className="text-[11px] text-white/50">BPM
                <input value={form.bpm} onChange={set("bpm")} inputMode="numeric" placeholder="130" className={campo} />
              </label>
              <label className="text-[11px] text-white/50">Tonalidad
                <input value={form.key} onChange={set("key")} placeholder="D#m" className={campo} />
              </label>
              <label className="text-[11px] text-white/50">Género
                <input value={form.genre} onChange={set("genre")} placeholder="Latin" className={campo} />
              </label>
            </div>
            <div className="flex gap-2 flex-col sm:flex-row">
              <input value={form.link} onChange={set("link")} required aria-label="Link de BeatStars" placeholder="Pega el link de BeatStars" className={campo} />
              <button type="submit" disabled={ocupado !== null || !form.link.trim()}
                className="shrink-0 bg-lgb-red text-white px-4 py-1.5 rounded-full text-sm font-medium hover:bg-red-700 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default">
                {ocupado === "publicar" ? "Publicando…" : "Publicar"}
              </button>
            </div>
          </form>
        </>
      )}

      {msg && <p role="status" className={`text-[12px] mt-2 ${msg.ok ? "text-green-400" : "text-red-400"}`}>{msg.texto}</p>}
    </>
  );
}

function EstadoRenders({ entregables, stems }: { entregables: RenderDeBeat | null; stems: RenderDeBeat | null }) {
  const filas = [["MP3 y WAV", entregables], ["Stems", stems]] as const;
  const visibles = filas.filter((f): f is readonly [typeof f[0], RenderDeBeat] => f[1] !== null && f[1].estado !== "listo");
  if (!visibles.length) return null;
  return (
    <ul className="mt-1.5 space-y-0.5">
      {visibles.map(([nombre, r]) => (
        <li key={nombre} className={`text-[11px] ${r.estado === "error" ? "text-red-400" : "text-white/50"}`}>
          {nombre}: {RENDER_TXT[r.estado] ?? r.estado}{r.estado === "error" && r.error ? ` (${r.error})` : ""}
        </li>
      ))}
    </ul>
  );
}

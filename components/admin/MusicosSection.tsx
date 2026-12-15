"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus, Trash2, Pencil, Check, X, KeyRound, Send, Star, Mic } from "lucide-react";
import { toast } from "@/lib/toast";

interface Musico {
  id: string;
  nombre: string;
  instrumentos: string[];
  tarifa: number;
  telefono: string | null;
  email: string | null;
  activo: boolean;
  nota: string | null;
  portal_activo?: boolean;
  /** El que va por defecto en su instrumento cuando hay más de uno. */
  titular?: boolean;
  /**
   * Quién lo graba y sube sus pistas (a Charly, Diego guerra). Asignarlo a
   * una grabación asigna también a ese otro, y su portal queda de consulta.
   */
  grabado_por?: string | null;
}

const peso = (n: number) => `$${Math.round(n).toLocaleString("es-MX")}`;

/**
 * Catálogo de músicos de sesión (proveedores): quién toca qué. Alimenta la
 * sugerencia automática de "Pagos a músicos" por los instrumentos de cada venta.
 * Solo admin.
 */
export function MusicosSection() {
  const [musicos, setMusicos] = useState<Musico[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [nuevo, setNuevo] = useState({ nombre: "", instrumentos: "", tarifa: "", email: "", telefono: "" });
  const [editId, setEditId] = useState<string | null>(null);
  const [ef, setEf] = useState({ nombre: "", instrumentos: "", tarifa: "", email: "", telefono: "", grabado_por: "" });

  const inp = "bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-sm text-white placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-lgb-red";

  const cargar = async () => {
    try {
      const r = await fetch("/api/admin/musicos");
      const d = await r.json();
      setMusicos(r.ok ? (d.musicos ?? []) : []);
    } catch { setMusicos([]); }
  };
  useEffect(() => { cargar(); }, []);

  const agregar = async () => {
    if (!nuevo.nombre.trim()) { toast("Pon el nombre"); return; }
    setBusy(true);
    try {
      const r = await fetch("/api/admin/musicos", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nuevo),
      });
      const d = await r.json();
      if (!r.ok) { toast(d.error || "No se pudo guardar"); return; }
      setNuevo({ nombre: "", instrumentos: "", tarifa: "", email: "", telefono: "" });
      await cargar();
      toast("✓ Músico agregado");
    } catch { toast("Error de red"); } finally { setBusy(false); }
  };

  const abrirEdit = (m: Musico) => {
    setEditId(m.id);
    setEf({ nombre: m.nombre, instrumentos: m.instrumentos.join(", "), tarifa: String(m.tarifa || ""), email: m.email ?? "", telefono: m.telefono ?? "", grabado_por: m.grabado_por ?? "" });
  };
  const guardarEdit = async (id: string) => {
    setBusy(true);
    try {
      // `grabado_por` sólo viaja si la columna existe (si el GET la trajo): sin
      // la migración, mandarlo haría fallar el guardado de lo demás.
      const conGrabador = musicos?.some((x) => "grabado_por" in x);
      const { grabado_por, ...resto } = ef;
      const r = await fetch("/api/admin/musicos", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...resto, ...(conGrabador ? { grabado_por: grabado_por || null } : {}) }),
      });
      if (r.ok) { setEditId(null); await cargar(); toast("✓ Guardado"); }
      else { const d = await r.json(); toast(d.error || "No se pudo guardar"); }
    } catch { toast("Error de red"); } finally { setBusy(false); }
  };

  /**
   * Prende o apaga el portal de un músico.
   *
   * Es un interruptor aparte de `activo` a propósito: `activo` quiere decir "le
   * seguimos llamando" (lo están los 9), y esto quiere decir "tiene cuenta".
   * Hoy solo hace falta para quien graba a distancia.
   */
  const togglePortal = async (m: Musico) => {
    if (!m.portal_activo && !String(m.email || "").trim()) {
      toast("⚠️ Primero ponle correo: el portal se abre con un enlace que le llega ahí.");
      return;
    }
    setBusy(true);
    try {
      const r = await fetch("/api/admin/musicos", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: m.id, portal_activo: !m.portal_activo }),
      });
      if (!r.ok) { const d = await r.json().catch(() => ({})); toast(d.error || "No se pudo guardar"); return; }
      await cargar();
      toast(m.portal_activo ? "✓ Portal apagado" : "✓ Portal prendido");
    } catch { toast("Error de red"); } finally { setBusy(false); }
  };

  /**
   * Titular = el que va solo en su instrumento cuando hay más de uno (dos
   * tololoches, dos trombones). Lo usa la venta que se crea sola al pagar por
   * Stripe, y viene preelegido en los formularios. Uno por instrumento: marcar
   * a uno le quita la marca al otro.
   */
  const toggleTitular = async (m: Musico) => {
    setBusy(true);
    try {
      const r = await fetch("/api/admin/musicos", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: m.id, titular: !m.titular }),
      });
      if (!r.ok) { const d = await r.json().catch(() => ({})); toast(d.error || "No se pudo guardar"); return; }
      await cargar();
      toast(m.titular ? "✓ Ya no es titular" : `✓ ${m.nombre} es el titular de ${m.instrumentos.join(", ") || "su instrumento"}`);
    } catch { toast("Error de red"); } finally { setBusy(false); }
  };

  /**
   * Mandarle su enlace de entrada.
   *
   * El portal del músico NO tiene contraseña: el enlace es la única puerta. Sin
   * este botón, prenderle el portal a alguien no le servía de nada hasta
   * asignarle una canción — y mientras tanto acababa intentando entrar por el
   * panel de clientes, donde nunca le va a llegar nada porque ahí se exige
   * tener una compra o un contrato.
   */
  const mandarEnlace = async (m: Musico) => {
    setBusy(true);
    try {
      const r = await fetch("/api/admin/musicos/enlace", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: m.id }),
      });
      const d = await r.json().catch(() => ({}));
      toast(r.ok ? `✓ Enlace enviado a ${d.enviado}` : `⚠️ ${d.error || "No se pudo mandar"}`);
    } catch { toast("Error de red"); } finally { setBusy(false); }
  };

  const borrar = async (id: string) => {
    try {
      const r = await fetch("/api/admin/musicos", {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (r.ok) { await cargar(); toast("✓ Eliminado"); }
    } catch { toast("Error de red"); }
  };

  return (
    <div className="rounded-2xl border border-white/8 bg-white/[0.03] p-5">
      <h2 className="font-coolvetica text-lg">Músicos (proveedores)</h2>
      <p className="text-white/40 text-xs mt-0.5 mb-3">
        Quién toca qué instrumento. Se usa para sugerir a quién pagar según los instrumentos de cada venta,
        y el correo es a donde le llega el previo cuando le mandas uno desde REAPER.
        <b className="text-white/60"> El portal</b> se lo prendes solo a quien graba a distancia: le deja ver
        qué le toca y subir su pista, sin ver clientes ni montos. No lleva contraseña — se entra con el enlace
        que le mandas con el botón <b className="text-white/60">✈</b>, y NO con el login de clientes.
      </p>

      {musicos === null ? (
        <p className="text-white/30 text-xs flex items-center gap-1.5"><Loader2 size={12} className="animate-spin" /> Cargando…</p>
      ) : (
        <ul className="space-y-2 mb-4">
          {musicos.map((m) => (
            <li key={m.id} className="bg-white/[0.03] border border-white/8 rounded-xl px-3 py-2.5">
              {editId === m.id ? (
                <div className="flex flex-wrap items-end gap-2">
                  <input value={ef.nombre} onChange={(e) => setEf((s) => ({ ...s, nombre: e.target.value }))} placeholder="Nombre" className={`${inp} w-32`} />
                  <input value={ef.instrumentos} onChange={(e) => setEf((s) => ({ ...s, instrumentos: e.target.value }))} placeholder="tololoche, bajo" className={`${inp} flex-1 min-w-[140px]`} />
                  <input type="number" step="any" value={ef.tarifa} onChange={(e) => setEf((s) => ({ ...s, tarifa: e.target.value }))} placeholder="Tarifa" className={`${inp} w-24`} />
                  <input type="email" value={ef.email} onChange={(e) => setEf((s) => ({ ...s, email: e.target.value }))} placeholder="correo@ejemplo.com" className={`${inp} flex-1 min-w-[160px]`} />
                  <input type="tel" value={ef.telefono} onChange={(e) => setEf((s) => ({ ...s, telefono: e.target.value }))} placeholder="Teléfono" className={`${inp} w-36`} />
                  {"grabado_por" in m && (
                    <label className="flex flex-col gap-0.5 text-[11px] text-white/45">
                      Lo graba
                      <select value={ef.grabado_por} onChange={(e) => setEf((s) => ({ ...s, grabado_por: e.target.value }))}
                        title="Si otro lo graba y sube sus pistas (ej. a Charly lo graba Diego). Al asignarlo, ese otro entra solo; su portal queda de consulta."
                        className={`${inp} w-40`}>
                        <option value="">Él mismo</option>
                        {musicos.filter((x) => x.id !== m.id && x.activo && !x.grabado_por).map((x) => (
                          <option key={x.id} value={x.id}>{x.nombre}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  <button onClick={() => guardarEdit(m.id)} disabled={busy} className="flex items-center gap-1 bg-lgb-red text-white px-2.5 py-1.5 rounded-lg text-xs font-medium disabled:opacity-50">
                    {busy ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />} Guardar
                  </button>
                  <button onClick={() => setEditId(null)} className="text-white/40 hover:text-white p-1"><X size={14} /></button>
                </div>
              ) : (
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium">{m.nombre}</span>
                  <span className="flex gap-1 flex-wrap">
                    {m.instrumentos.length ? m.instrumentos.map((i) => (
                      <span key={i} className="text-[10px] px-1.5 py-0.5 rounded-full bg-lgb-red/15 text-red-200">{i}</span>
                    )) : <span className="text-white/30 text-xs">sin instrumentos</span>}
                  </span>
                  {m.tarifa > 0 && <span className="text-white/40 text-xs">· {peso(m.tarifa)}</span>}
                  {m.email && <span className="text-white/40 text-xs truncate">· {m.email}</span>}
                  {m.telefono && <span className="text-white/40 text-xs">· {m.telefono}</span>}
                  {(() => {
                    // Quién graba a quién: a Charly lo graba Diego.
                    const loGraba = m.grabado_por ? musicos.find((x) => x.id === m.grabado_por) : null;
                    const graba = musicos.filter((x) => x.grabado_por === m.id);
                    const chip = "flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded-full bg-white/5 text-white/55";
                    return (
                      <>
                        {loGraba && <span className={chip}><Mic size={10} /> Lo graba {loGraba.nombre}</span>}
                        {graba.length > 0 && <span className={chip}><Mic size={10} /> Graba a {graba.map((x) => x.nombre).join(", ")}</span>}
                      </>
                    );
                  })()}
                  <div className="ml-auto flex items-center gap-1">
                    <button
                      onClick={() => toggleTitular(m)}
                      disabled={busy}
                      title={m.titular
                        ? "Titular: va solo en su instrumento cuando hay más de uno en el catálogo"
                        : "Marcar como titular de su instrumento (el que va por defecto)"}
                      className={`flex items-center gap-1 px-2 py-1 rounded-full text-[10px] transition-colors cursor-pointer disabled:opacity-40 ${
                        m.titular ? "bg-amber-400/15 text-amber-300 hover:bg-amber-400/25" : "bg-white/5 text-white/35 hover:text-white/60"
                      }`}
                    >
                      <Star size={10} className={m.titular ? "fill-current" : ""} /> {m.titular ? "Titular" : "Suplente"}
                    </button>
                    <button
                      onClick={() => togglePortal(m)}
                      disabled={busy}
                      title={m.portal_activo
                        ? "Tiene portal: puede entrar a ver sus grabaciones y subir su pista"
                        : "Sin portal: no puede entrar. Prendérselo solo a quien graba a distancia."}
                      className={`flex items-center gap-1 px-2 py-1 rounded-full text-[10px] transition-colors cursor-pointer disabled:opacity-40 ${
                        m.portal_activo ? "bg-lgb-red/15 text-lgb-red hover:bg-lgb-red/25" : "bg-white/5 text-white/35 hover:text-white/60"
                      }`}
                    >
                      <KeyRound size={10} /> {m.portal_activo ? "Con portal" : "Sin portal"}
                    </button>
                    {m.portal_activo && (
                      <button onClick={() => mandarEnlace(m)} disabled={busy}
                        title="Mandarle por correo el enlace para entrar a su portal (dura una semana)"
                        className="text-white/30 hover:text-lgb-red p-1 cursor-pointer disabled:opacity-40"><Send size={13} /></button>
                    )}
                    <button onClick={() => abrirEdit(m)} className="text-white/30 hover:text-white p-1" title="Editar"><Pencil size={13} /></button>
                    <button onClick={() => borrar(m.id)} className="text-white/25 hover:text-red-300 p-1" title="Eliminar"><Trash2 size={13} /></button>
                  </div>
                </div>
              )}
            </li>
          ))}
          {musicos.length === 0 && <li className="text-white/30 text-xs">Aún no hay músicos. Agrega el primero abajo. 🎸</li>}
        </ul>
      )}

      {/* Alta */}
      <div className="flex flex-wrap items-end gap-2 border-t border-white/8 pt-3">
        <input value={nuevo.nombre} onChange={(e) => setNuevo((s) => ({ ...s, nombre: e.target.value }))} placeholder="Nombre (ej. Anel Rocha)" className={`${inp} w-40`} />
        <input value={nuevo.instrumentos} onChange={(e) => setNuevo((s) => ({ ...s, instrumentos: e.target.value }))} placeholder="Instrumentos: tololoche, bajo" className={`${inp} flex-1 min-w-[160px]`} />
        <input type="number" step="any" value={nuevo.tarifa} onChange={(e) => setNuevo((s) => ({ ...s, tarifa: e.target.value }))} placeholder="Tarifa (opcional)" className={`${inp} w-32`} />
        <input type="email" value={nuevo.email} onChange={(e) => setNuevo((s) => ({ ...s, email: e.target.value }))} placeholder="correo@ejemplo.com" className={`${inp} flex-1 min-w-[170px]`} />
        <input type="tel" value={nuevo.telefono} onChange={(e) => setNuevo((s) => ({ ...s, telefono: e.target.value }))} placeholder="Teléfono" className={`${inp} w-36`} />
        <button onClick={agregar} disabled={busy} className="flex items-center gap-1 bg-lgb-red text-white px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-red-700 disabled:opacity-50">
          {busy ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />} Agregar
        </button>
      </div>
      <p className="text-white/25 text-[10px] mt-1.5">Separa varios instrumentos con coma. Ej. Anel Rocha → tololoche, bajo. Sin correo no se le puede mandar un previo.</p>
    </div>
  );
}

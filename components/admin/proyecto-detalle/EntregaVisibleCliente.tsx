"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/lib/toast";

/**
 * El check "El cliente ve la fecha", debajo de la fecha de entrega en la ficha.
 *
 * Por default la fecha NO se le enseña al cliente (ni la estimada ni la real):
 * sólo aparece en su cuenta si alguien del equipo palomea esto. Se guarda al
 * dar clic, sin pasar por el formulario de Editar.
 */
export function EntregaVisibleCliente({ proyectoId, visible }: { proyectoId: string; visible: boolean }) {
  const router = useRouter();
  // Lo que se palomeó y sobre qué valor del servidor. En cuanto llega el valor
  // nuevo (refresh o tiempo real), `visible` cambia y manda otra vez el servidor.
  const [pendiente, setPendiente] = useState<{ valor: boolean; base: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  // Ya llegó el valor del servidor: lo pendiente sobra (y no debe tapar un cambio de otra persona).
  if (pendiente && pendiente.base !== visible) setPendiente(null);
  const marcado = pendiente && pendiente.base === visible ? pendiente.valor : visible;

  const cambiar = async (nuevo: boolean) => {
    setPendiente({ valor: nuevo, base: visible });
    setBusy(true);
    try {
      const r = await fetch("/api/admin/proyectos", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: proyectoId, entrega_visible_cliente: nuevo }),
      });
      if (!r.ok) throw new Error(String(r.status));
      toast(nuevo ? "✓ El cliente ya ve la fecha de entrega" : "✓ La fecha de entrega quedó oculta al cliente");
      router.refresh();
    } catch {
      setPendiente(null); // regresa a lo guardado
      toast("⚠️ No se pudo guardar");
    } finally {
      setBusy(false);
    }
  };

  return (
    <label
      className={`mt-1.5 flex w-fit items-center gap-2 text-xs ${busy ? "cursor-wait text-white/35" : "cursor-pointer text-white/50 hover:text-white/70"}`}
      title="Si no está palomeado, el cliente no ve ninguna fecha de entrega en su cuenta"
    >
      <input
        type="checkbox"
        checked={marcado}
        disabled={busy}
        onChange={(e) => void cambiar(e.target.checked)}
        className="accent-lgb-red w-3.5 h-3.5"
      />
      El cliente ve la fecha
    </label>
  );
}

"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AjustesPanel } from "@/components/admin/AjustesPanel";
import { PrefsApplier } from "@/components/admin/PrefsApplier";

const TAMANOS = ["sm", "md", "lg", "xl"] as const;

// Datos de ejemplo (no son los de la base): nombres y correos largos a propósito,
// porque ahí es donde las filas de usuario se desbordaban en móvil.
const USUARIOS = [
  { email: "luis.gerardo.bautista.hernandez.produccion@aridomusicgroup.com", role: "admin", activo: true, modules_extra: null, nombre: "Luis Gerardo Bautista Hernández", foto_url: null },
  { email: "diego.galvan.produccion.musical@ejemplo.com", role: "produccion", activo: true, modules_extra: null, nombre: "Diego Galván", foto_url: null },
  { email: "emmanuel.cervantes.tozi.marketing@ejemplo.com", role: "crm", activo: true, modules_extra: null, nombre: "Emmanuel Cervantes (Tozi)", foto_url: null },
  { email: "sin.nombre.y.con.un.correo.muy.largo.de.prueba@dominio-largo-ejemplo.com", role: "produccion", activo: false, modules_extra: null, nombre: null, foto_url: null },
];

const MODULOS = ["/admin", "/admin/ventas", "/admin/clientes", "/admin/proyectos", "/admin/finanzas"];

/**
 * Banco de pruebas de Ajustes, con datos de ejemplo. Sirve para revisar el
 * diseño en móvil sin iniciar sesión y sin tocar la base. En producción no existe.
 *
 * El tamaño de letra se aplica igual que en el panel (`PrefsApplier` cambia el
 * tamaño de la raíz) y se puede pedir por URL: `?fs=xl`. Importa porque con
 * "Muy grande" todo lo que va en rem crece y lo que va en px no.
 */
export function AjustesHarness() {
  const pedido = useSearchParams().get("fs");
  const [fs, setFs] = useState<string>(
    pedido && (TAMANOS as readonly string[]).includes(pedido) ? pedido : "md",
  );

  return (
    <div className="min-h-screen bg-lgb-black text-white p-5 sm:p-8">
      <PrefsApplier fontSize={fs} />
      <div className="flex gap-1.5 mb-4 text-xs" aria-label="Tamaño de letra de la prueba">
        {TAMANOS.map((t) => (
          <button key={t} onClick={() => setFs(t)}
            className={`px-2.5 py-1 rounded-full cursor-pointer ${fs === t ? "bg-lgb-red text-white" : "bg-white/5 text-white/50"}`}>
            {t}
          </button>
        ))}
      </div>
      <div className="mb-6">
        <h1 className="font-coolvetica text-3xl">Ajustes</h1>
        <p className="text-white/40 text-sm mt-1">Personaliza tu panel y gestiona los accesos del equipo.</p>
      </div>
      <Suspense fallback={null}>
        <AjustesPanel
          fontSize="md"
          theme="dark"
          moduleOrder={null}
          modules={MODULOS}
          isAdmin
          usuarios={USUARIOS}
          selfEmail="luis.gerardo.bautista.hernandez.produccion@aridomusicgroup.com"
          selfNombre="Luis Gerardo Bautista Hernández"
          selfFoto={null}
        />
      </Suspense>
    </div>
  );
}

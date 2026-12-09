"use client";
import { Suspense } from "react";
import { AjustesPanel } from "@/components/admin/AjustesPanel";

// Datos de ejemplo (no son los de la base): nombres y correos largos a propósito,
// porque ahí es donde las filas de usuario se desbordaban en móvil.
const USUARIOS = [
  { email: "altiplanoprod@gmail.com", role: "admin", activo: true, modules_extra: null, nombre: "Luis Gerardo Bautista Hernández", foto_url: null },
  { email: "diego.galvan.produccion.musical@ejemplo.com", role: "produccion", activo: true, modules_extra: null, nombre: "Diego Galván", foto_url: null },
  { email: "emmanuel.cervantes.tozi.marketing@ejemplo.com", role: "crm", activo: true, modules_extra: null, nombre: "Emmanuel Cervantes (Tozi)", foto_url: null },
  { email: "sin.nombre.y.con.un.correo.muy.largo.de.prueba@dominio-largo-ejemplo.com", role: "produccion", activo: false, modules_extra: null, nombre: null, foto_url: null },
];

const MODULOS = ["/admin", "/admin/ventas", "/admin/clientes", "/admin/proyectos", "/admin/finanzas"];

/**
 * Banco de pruebas de Ajustes, con datos de ejemplo. Sirve para revisar el
 * diseño en móvil sin iniciar sesión y sin tocar la base. En producción no existe.
 */
export function AjustesHarness() {
  return (
    <div className="min-h-screen bg-lgb-black text-white p-5 sm:p-8">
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
          selfEmail="altiplanoprod@gmail.com"
          selfNombre="Luis Gerardo Bautista Hernández"
          selfFoto={null}
        />
      </Suspense>
    </div>
  );
}

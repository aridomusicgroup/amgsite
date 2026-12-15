import { notFound } from "next/navigation";
import { CalendarioHarness } from "@/components/dev/CalendarioHarness";

/**
 * Banco de pruebas visual del Calendario de Producción (tareas y pasos con
 * su proyecto), con datos de ejemplo. En producción no existe.
 */
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <CalendarioHarness />;
}

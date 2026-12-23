import { notFound } from "next/navigation";
import { Banco } from "./Banco";

/** Banco de pruebas de "Correcciones a músicos" (Producción y la tarea). En producción no existe. */
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Banco />;
}

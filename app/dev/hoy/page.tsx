import { notFound } from "next/navigation";
import { HoyHarness } from "@/components/dev/HoyHarness";

/** Banco de pruebas de la pantalla Hoy, con datos de ejemplo. En producción no existe. */
export default async function Page({ searchParams }: { searchParams: Promise<{ fallas?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  // `?fallas=1` simula que no se pudo leer una parte (aviso de datos incompletos).
  const { fallas } = await searchParams;
  return <HoyHarness fallas={fallas ? ["la cobranza", "los avances de los proyectos"] : []} />;
}

import { notFound } from "next/navigation";
import { EntregaHarness, type EscenarioEntrega } from "@/components/dev/EntregaHarness";

const ESCENARIOS: EscenarioEntrega[] = ["sinpagos", "debe", "liquidada"];

/** Banco de pruebas visual del cuadro de entrega. En producción no existe. */
export default async function Page({ searchParams }: { searchParams: Promise<{ escenario?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { escenario } = await searchParams;
  return <EntregaHarness escenario={ESCENARIOS.find((e) => e === escenario)} />;
}

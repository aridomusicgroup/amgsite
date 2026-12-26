import type { Metadata } from "next";
import Link from "next/link";
import { BOTON } from "@/components/studios/estilos";
import { Encabezado, StudiosMarco } from "@/components/studios/Marco";
import { getCursoPublico } from "@/lib/cursos-publico";
import { metaStudios } from "@/lib/studios-meta";

export const metadata: Metadata = metaStudios({ titulo: "Bienvenido", indexar: false });

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ preventa?: string }> };

/** Después del pago: el acceso lo da el webhook; aquí sólo se explica cómo entrar (o, en preventa, que ya apartó). */
export default async function GraciasCursoPage({ params, searchParams }: Props) {
  const [{ slug }, { preventa }] = await Promise.all([params, searchParams]);
  const lanzamiento = preventa === "1" ? ((await getCursoPublico(slug))?.venta.lanzamiento ?? "") : null;

  const apartado = lanzamiento != null;
  return (
    <StudiosMarco>
      <Encabezado
        titulo={apartado ? "Tu lugar está apartado" : "Ya estás dentro"}
        texto={apartado
          ? `Tu pago quedó confirmado.${lanzamiento ? ` Lanzamiento: ${lanzamiento}.` : ""} Ese día te llega un correo y entras con el mismo correo con el que pagaste. Mientras, puedes crear tu contraseña.`
          : "Tu pago quedó confirmado. En unos minutos te llega un correo con tu acceso. Entra con el mismo correo con el que pagaste."}
      >
        <Link href="/cuenta/login" className={BOTON}>{apartado ? "Crear mi acceso" : "Entrar a mi curso"}</Link>
        <p className="mt-5 max-w-[42ch] text-base leading-snug text-st-crema/65">
          Si es tu primera vez, elige “Primera vez o ¿olvidaste tu contraseña?”.
        </p>
      </Encabezado>
    </StudiosMarco>
  );
}

import type { Metadata } from "next";
import { CursosLista } from "@/components/cursos/CursosLista";
import { StudiosMarco } from "@/components/studios/Marco";
import { getCursosEnVenta } from "@/lib/cursos-publico";
import { metaStudios } from "@/lib/studios-meta";

// Igual que el inicio: estático y refrescado por el panel y las ventas.
export const revalidate = 300;

export const metadata: Metadata = metaStudios({
  titulo: "Cursos en línea",
  descripcion:
    "Aprende regional mexicano con el equipo de Arido Studios: cursos en línea de docerola, requinto y más, a tu ritmo y con revisión personal.",
  ruta: "/cursos",
});

export default async function CursosPage() {
  const cursos = await getCursosEnVenta();
  return (
    <StudiosMarco>
      <CursosLista cursos={cursos} />
    </StudiosMarco>
  );
}

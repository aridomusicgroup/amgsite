import { SOCIALS } from "@/lib/site";
import { metaStudios } from "@/lib/studios-meta";
import { Acceso } from "@/components/portal/Acceso";
import { PedirEnlace } from "@/components/musico/PedirEnlace";

export const metadata = metaStudios({ titulo: "Tu enlace", indexar: false });

export const dynamic = "force-dynamic";

/**
 * Lo que se ve cuando el enlace no sirve.
 *
 * No hay pantalla de login porque no hay contraseña: la única forma de entrar es
 * un enlace nuevo, y el único que lo puede mandar es el estudio. Así que esta
 * página no pide nada — dice qué pasó y a dónde escribir.
 */
const MOTIVOS: Record<string, string> = {
  // Sin cifra a propósito: los enlaces duran distinto según de dónde salen
  // (el del correo del previo vale 7 días, otros menos) y una cifra fija mentía.
  vencido: "Ese enlace ya venció. Los enlaces duran poco por seguridad: pide uno nuevo aquí abajo.",
  sinacceso: "Ese enlace ya no tiene acceso al portal.",
  limite: "Demasiados intentos seguidos. Espera unos minutos y vuelve a abrir tu enlace.",
};

export default async function EnlaceMusicoPage({ searchParams }: {
  searchParams: Promise<{ e?: string }>;
}) {
  const { e } = await searchParams;
  const motivo = MOTIVOS[e ?? ""] ?? "Ese enlace no es válido.";

  return (
    <Acceso titulo="Tu enlace" texto={motivo}
      pie={<a href={SOCIALS.whatsapp} target="_blank" rel="noopener noreferrer" className="self-start text-base text-st-crema/70 hover:text-st-crema">¿Sigue sin llegar? Escríbenos por WhatsApp</a>}>
      <PedirEnlace />
      <p className="mt-8 leading-snug text-st-crema/65">
        Entras con un enlace, no con contraseña. Este portal es aparte del de clientes:
        si intentaste entrar ahí con tu correo, por eso no te llegó nada.
      </p>
    </Acceso>
  );
}

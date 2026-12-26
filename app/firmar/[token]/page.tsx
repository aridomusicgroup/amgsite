import { metaStudios } from "@/lib/studios-meta";
import { Acceso } from "@/components/portal/Acceso";
import { resolverInvitacion } from "@/lib/acuerdos/invitaciones";
import { getAcuerdoTexto } from "@/lib/acuerdos/server";
import { cargarCotAcuerdo, textoParaFirmar } from "@/lib/acuerdos/produccion-server";
import { FAMILIA_LABEL } from "@/lib/acuerdos/familias";
import { FirmaPublica } from "@/components/cuenta/FirmaPublica";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const metadata = metaStudios({ titulo: "Firmar acuerdo", indexar: false });

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

export default async function FirmarPage({ params }: Props) {
  const { token } = await params;
  const r = await resolverInvitacion(token);

  if (r.estado === "no_existe") {
    return (
      <Acceso
        titulo="Enlace no válido"
        texto="Este enlace no existe o está mal copiado. Pide uno nuevo por WhatsApp."
      />
    );
  }
  if (r.estado === "vencida") {
    return (
      <Acceso
        titulo="Este enlace ya venció"
        texto="Escríbenos por WhatsApp y te mandamos uno nuevo."
      />
    );
  }
  if (r.estado === "usada") {
    return (
      <Acceso
        titulo="Ya quedó firmado"
        texto="Ese acuerdo ya se aceptó con este enlace. Si crees que es un error, escríbenos por WhatsApp."
      />
    );
  }

  const { inv } = r;

  // Acuerdo individual: el texto sale de la cotización de ESTE enlace, con su
  // folio, fecha y producción ya puestos. Solo `{{cliente}}` queda para la firma.
  if (inv.familia === "produccion") {
    const cotInd = inv.cotizacion_id ? await cargarCotAcuerdo(supabaseAdmin(), inv.cotizacion_id) : null;
    if (!cotInd) {
      return (
        <Acceso
          titulo="Enlace no válido"
          texto="La cotización de este acuerdo ya no existe. Escríbenos por WhatsApp y te mandamos uno nuevo."
        />
      );
    }
    const t = await textoParaFirmar(cotInd);
    if (t.huecos.length) {
      return (
        <Acceso
          titulo="Este acuerdo no está listo"
          texto="Estamos terminando de preparar tu acuerdo. Escríbenos por WhatsApp y te lo mandamos en cuanto esté."
        />
      );
    }
    return (
      <FirmaPublica
        token={token}
        titulo={t.titulo}
        cuerpo={t.cuerpo}
        nombreSugerido={cotInd.cliente_nombre || ""}
        modo="produccion"
        referencia={cotInd.folio}
      />
    );
  }

  const [{ titulo, cuerpo }, cot] = await Promise.all([
    getAcuerdoTexto(inv.familia),
    inv.cotizacion_id
      ? supabaseAdmin().from("cotizaciones").select("cliente_nombre").eq("id", inv.cotizacion_id).maybeSingle()
      : Promise.resolve(null),
  ]);
  const nombreSugerido = (cot && "data" in cot ? (cot.data?.cliente_nombre as string | null) : null) || "";

  return (
    <FirmaPublica
      token={token}
      titulo={titulo || FAMILIA_LABEL[inv.familia]}
      cuerpo={cuerpo}
      nombreSugerido={nombreSugerido}
    />
  );
}

import { createAdminClient } from "@/lib/supabase/admin";
import { escapeHtml, sendEmail } from "@/lib/email/send-email";

// Avisa o solicitante (e o vendedor, se houver) que o serviço foi
// parado, com o motivo escrito por quem parou. Só roda no servidor.
// Nunca lança erro: a mudança de status já foi feita e o aviso é
// complementar. Devolve a descrição para o histórico.
export async function notifyServiceStopped(params: {
  serviceRequestId: string;
  reason: string;
}): Promise<{ success: boolean; description: string }> {
  try {
    const admin = createAdminClient();
    const { data: sr } = await admin
      .from("service_requests")
      .select(
        `plate, protocol, seller_id, requester_id,
         service_types ( name ),
         creator:profiles!service_requests_created_by_fkey ( name, email ),
         requester:profiles!service_requests_requester_id_fkey ( name, email ),
         seller:profiles!service_requests_seller_id_fkey ( name, email, active )`
      )
      .eq("id", params.serviceRequestId)
      .single();
    if (!sr) return { success: false, description: "Serviço não encontrado." };

    const row = sr as any;
    // Solicitante escolhido pelo admin; senão, quem criou o serviço.
    const target: { name: string; email: string } | null =
      row.requester?.email ? row.requester : row.creator;
    if (!target?.email) {
      return {
        success: false,
        description: "Aviso de parada não enviado: solicitante sem e-mail.",
      };
    }

    const recipients = [target.email];
    if (
      row.seller?.active &&
      row.seller.email &&
      row.seller.email.toLowerCase() !== target.email.toLowerCase()
    ) {
      recipients.push(row.seller.email);
    }

    const serviceName: string = row.service_types?.name ?? "Serviço";
    const protocolText = row.protocol
      ? ` (protocolo ${escapeHtml(row.protocol)})`
      : "";

    const result = await sendEmail({
      to: recipients,
      subject: `Serviço parado: ${serviceName} — placa ${row.plate}`,
      html: `
        <div style="font-family: Arial, sans-serif; font-size: 15px; color: #222; line-height: 1.5;">
          <p>Olá, ${escapeHtml(target.name)}!</p>
          <p>
            O serviço <strong>${escapeHtml(serviceName)}</strong> da placa
            <strong>${escapeHtml(row.plate)}</strong>${protocolText}
            foi <strong>parado</strong>.
          </p>
          <p><strong>Motivo:</strong></p>
          <p style="white-space: pre-wrap; border-left: 3px solid #dc2626; padding-left: 10px;">${escapeHtml(params.reason)}</p>
          <p style="color: #777; font-size: 13px;">
            Esta é uma mensagem automática.
          </p>
        </div>
      `,
    });

    return result.success
      ? {
          success: true,
          description: `Aviso de parada para ${recipients.join(", ")}`,
        }
      : {
          success: false,
          description: `Aviso de parada para ${recipients.join(", ")}: ${result.error}`,
        };
  } catch (e: any) {
    console.error("notifyServiceStopped error:", e?.message);
    return { success: false, description: "Aviso de parada não enviado." };
  }
}

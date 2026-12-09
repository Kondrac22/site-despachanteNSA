"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidPlate, normalizePlate } from "@/lib/validation/plate";
import type { ServiceStatus } from "@/lib/constants/service-status";
import { isOptionalDocument } from "@/lib/constants/documents";

// Os documentos não passam por aqui: depois de criar o serviço, o
// navegador envia os arquivos direto pro Storage (a server action tem
// limite de 1 MB por requisição) e registra com registerServiceFiles.
export type CreateServiceRequestResult =
  | { success: true; serviceRequestId: string }
  | { success: false; error: string };

export async function createServiceRequest(
  formData: FormData
): Promise<CreateServiceRequestResult> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      success: false,
      error: "Sessão expirada. Faça login novamente.",
    };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, role, unit_id, active")
    .eq("id", user.id)
    .single();

  if (!profile || !profile.active) {
    return { success: false, error: "Usuário inativo ou não encontrado." };
  }
  // Com mais de uma unidade disponível, o usuário escolhe no formulário;
  // senão vale a unidade principal (ou a única disponível). Admin pode
  // solicitar para qualquer unidade ativa.
  const { data: availableUnits } =
    profile.role === "admin"
      ? await supabase.from("units").select("id").eq("active", true)
      : await supabase
          .from("profile_units")
          .select("id:unit_id")
          .eq("profile_id", profile.id);
  const allowedUnitIds = (availableUnits ?? []).map((u) => u.id as string);

  if (allowedUnitIds.length === 0) {
    return {
      success: false,
      error:
        "Seu usuário não está vinculado a nenhuma unidade. Fale com o administrador.",
    };
  }

  const chosenUnitId = String(formData.get("unitId") ?? "");
  if (chosenUnitId && !allowedUnitIds.includes(chosenUnitId)) {
    return { success: false, error: "Unidade inválida." };
  }
  const unitId =
    chosenUnitId ||
    (profile.unit_id && allowedUnitIds.includes(profile.unit_id)
      ? profile.unit_id
      : allowedUnitIds[0]);

  const rawPlate = String(formData.get("plate") ?? "");
  const plate = normalizePlate(rawPlate);
  if (!isValidPlate(plate)) {
    return {
      success: false,
      error: "Placa inválida. Use o formato ABC1234 ou ABC1D23.",
    };
  }

  const serviceTypeId = String(formData.get("serviceTypeId") ?? "");
  if (!serviceTypeId) {
    return { success: false, error: "Selecione o tipo de serviço." };
  }

  const { data: serviceType } = await supabase
    .from("service_types")
    .select("id, document_checklist, asks_seller")
    .eq("id", serviceTypeId)
    .eq("active", true)
    .single();

  if (!serviceType) {
    return { success: false, error: "Tipo de serviço inválido." };
  }

  // Vendedor (só nos tipos que pedem, ex: ATPV). Opcional; quando vem,
  // precisa ser um vendedor ativo da unidade do serviço. A conferência
  // usa o cliente admin porque usuários comuns não leem outros perfis.
  const rawSellerId = String(formData.get("sellerId") ?? "");
  let seller: { id: string; name: string } | null = null;
  if (serviceType.asks_seller && rawSellerId && rawSellerId !== "__nenhum__") {
    try {
      const adminClient = createAdminClient();
      const { data: sellerProfile } = await adminClient
        .from("profiles")
        .select("id, name, role, active, profile_units ( unit_id )")
        .eq("id", rawSellerId)
        .single();
      const sellerUnitIds = (
        (sellerProfile?.profile_units ?? []) as { unit_id: string }[]
      ).map((pu) => pu.unit_id);
      if (
        !sellerProfile ||
        sellerProfile.role !== "vendedor" ||
        !sellerProfile.active ||
        !sellerUnitIds.includes(unitId)
      ) {
        return { success: false, error: "Vendedor inválido para esta unidade." };
      }
      seller = { id: sellerProfile.id, name: sellerProfile.name };
    } catch (e: any) {
      console.error("createServiceRequest seller error:", e?.message);
      return {
        success: false,
        error: "Não foi possível conferir o vendedor. Tente novamente.",
      };
    }
  }

  // Solicitante escolhido pelo admin (quem recebe o e-mail de conclusão).
  // Só vale para admin; precisa ser um usuário ativo com e-mail.
  const rawRequesterId = String(formData.get("requesterId") ?? "");
  let requester: { id: string; name: string } | null = null;
  if (
    profile.role === "admin" &&
    rawRequesterId &&
    rawRequesterId !== "__eu__" &&
    rawRequesterId !== profile.id
  ) {
    try {
      const { data: requesterProfile } = await createAdminClient()
        .from("profiles")
        .select("id, name, email, active")
        .eq("id", rawRequesterId)
        .single();
      if (
        !requesterProfile ||
        !requesterProfile.active ||
        !requesterProfile.email
      ) {
        return { success: false, error: "Solicitante inválido." };
      }
      requester = { id: requesterProfile.id, name: requesterProfile.name };
    } catch (e: any) {
      console.error("createServiceRequest requester error:", e?.message);
      return {
        success: false,
        error: "Não foi possível conferir o solicitante. Tente novamente.",
      };
    }
  }

  // Confirmação manual do usuário (não verifica os arquivos anexados).
  // Documento não marcado não impede a solicitação: o serviço nasce com
  // pendência de documento e o que falta fica registrado no motivo.
  const checklist: string[] = serviceType.document_checklist ?? [];
  const confirmedItems = formData.getAll("checklist").map(String);
  // Documentos opcionais (contrato social, procuração, CNH/RG) não
  // geram pendência quando não são enviados.
  const missingItems = checklist.filter(
    (item) => !isOptionalDocument(item) && !confirmedItems.includes(item)
  );
  const status: ServiceStatus =
    missingItems.length > 0 ? "PENDENTE_DOCUMENTO" : "A_FAZER";
  const missingReason =
    missingItems.length > 0 ? missingItems.join("; ") : null;

  // Busca o código da unidade pra gerar o protocolo (ex: MTZ-0001).
  const { data: unit } = await supabase
    .from("units")
    .select("code")
    .eq("id", unitId)
    .single();

  if (!unit?.code) {
    return {
      success: false,
      error:
        "Sua unidade ainda não tem um código de protocolo configurado. Peça para o administrador configurar em Unidades.",
    };
  }

  const { data: nextNumber, error: protocolError } = await supabase.rpc(
    "increment_unit_protocol",
    { p_unit_id: unitId }
  );

  if (protocolError || nextNumber == null) {
    console.error("increment_unit_protocol error:", protocolError?.message);
    return {
      success: false,
      error: "Não foi possível gerar o número de protocolo. Tente novamente.",
    };
  }

  const protocol = `${unit.code}-${String(nextNumber).padStart(4, "0")}`;

  const isAdmin = profile.role === "admin";
  const submittedDate = String(formData.get("requestedAt") ?? "");
  const requestedAt =
    isAdmin && submittedDate
      ? new Date(submittedDate).toISOString()
      : new Date().toISOString();

  const notes = String(formData.get("notes") ?? "").slice(0, 2000);
  const isUrgent = formData.get("isUrgent") === "1";

  const { data: serviceRequest, error: insertError } = await supabase
    .from("service_requests")
    .insert({
      plate,
      protocol,
      service_type_id: serviceTypeId,
      requested_at: requestedAt,
      created_by: profile.id,
      unit_id: unitId,
      status,
      stopped_reason: missingReason,
      notes: notes || null,
      is_urgent: isUrgent,
      seller_id: seller?.id ?? null,
      requester_id: requester?.id ?? null,
    })
    .select("id")
    .single();

  if (insertError || !serviceRequest) {
    console.error("createServiceRequest insert error:", insertError?.message);
    return {
      success: false,
      error: "Não foi possível criar o serviço. Tente novamente.",
    };
  }

  await supabase.from("service_history").insert({
    service_request_id: serviceRequest.id,
    user_id: profile.id,
    action: "CRIADO",
    description: [
      `Protocolo ${protocol}`,
      isUrgent ? "Marcado como urgente" : null,
      requester ? `Solicitante: ${requester.name}` : null,
      seller ? `Vendedor: ${seller.name}` : null,
      checklist.length > 0 && missingItems.length === 0
        ? `Checklist de documentos confirmado (${checklist.length} itens)`
        : null,
      missingReason ? `Documento pendente: ${missingReason}` : null,
    ]
      .filter(Boolean)
      .join(" · "),
    new_value: status,
  });

  revalidatePath("/flow");
  return { success: true, serviceRequestId: serviceRequest.id };
}

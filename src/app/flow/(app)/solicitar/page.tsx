import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import SolicitarServicoForm from "@/components/flow/SolicitarServicoForm";

export default async function SolicitarServicoPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: serviceTypes }, { data: profile }, { data: userUnits }] =
    await Promise.all([
    supabase
      .from("service_types")
      .select("id, name, document_checklist, asks_seller")
      .eq("active", true)
      .order("name"),
    user
      ? supabase
          .from("profiles")
          .select("role, unit_id")
          .eq("id", user.id)
          .single()
      : Promise.resolve({ data: null }),
    user
      ? supabase
          .from("profile_units")
          .select("units ( id, name )")
          .eq("profile_id", user.id)
      : Promise.resolve({ data: null }),
  ]);

  const isAdmin = profile?.role === "admin";

  // Admin solicita para qualquer unidade ativa; os demais, só para as
  // unidades habilitadas para eles.
  let units: { id: string; name: string }[];
  if (isAdmin) {
    const { data: allUnits } = await supabase
      .from("units")
      .select("id, name")
      .eq("active", true)
      .order("name");
    units = allUnits ?? [];
  } else {
    units = (userUnits ?? [])
      .map((row: any) => row.units as { id: string; name: string } | null)
      .filter((u): u is { id: string; name: string } => u !== null)
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }

  // Vendedores ativos, para o campo "Vendedor" dos tipos que pedem
  // (ex: ATPV). A lista vem pelo cliente admin porque usuários comuns não
  // enxergam os perfis dos outros; só vão para o navegador id, nome e
  // unidades (o e-mail fica no servidor).
  let sellers: { id: string; name: string; unitIds: string[] }[] = [];
  try {
    const adminClient = createAdminClient();
    const { data: sellerRows } = await adminClient
      .from("profiles")
      .select("id, name, profile_units ( unit_id )")
      .eq("role", "vendedor")
      .eq("active", true)
      .order("name");
    sellers = (sellerRows ?? []).map((row: any) => ({
      id: row.id as string,
      name: row.name as string,
      unitIds: ((row.profile_units ?? []) as { unit_id: string }[]).map(
        (pu) => pu.unit_id
      ),
    }));
  } catch (e) {
    console.error("SolicitarServicoPage sellers error:", e);
  }

  // Só o admin escolhe o solicitante: usuários ativos com e-mail. Só vão
  // para o navegador id e nome (o e-mail fica no servidor).
  let requesters: { id: string; name: string }[] = [];
  if (isAdmin) {
    try {
      const { data: requesterRows } = await createAdminClient()
        .from("profiles")
        .select("id, name, email")
        .eq("active", true)
        .order("name");
      requesters = (requesterRows ?? [])
        .filter((r: any) => r.email && r.id !== user?.id)
        .map((r: any) => ({ id: r.id as string, name: r.name as string }));
    } catch (e) {
      console.error("SolicitarServicoPage requesters error:", e);
    }
  }

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="container mx-auto max-w-3xl p-6">
      <SolicitarServicoForm
        serviceTypes={(serviceTypes ?? []).map((t) => ({
          ...t,
          document_checklist: t.document_checklist ?? [],
          asks_seller: Boolean(t.asks_seller),
        }))}
        sellers={sellers}
        requesters={requesters}
        currentUserId={user?.id}
        isAdmin={isAdmin}
        todayIso={today}
        units={units}
        defaultUnitId={profile?.unit_id ?? undefined}
      />
    </div>
  );
}
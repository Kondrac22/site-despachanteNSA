// Perfis de usuário. O vendedor pode abrir solicitações, mudar o status
// (menos finalizar) e anexar documentos, mas não edita, exclui, marca
// urgência nem acessa Financeiro/Configurações.
export type Role = "admin" | "user" | "vendedor";

export const ROLE_LABEL: Record<Role, string> = {
  user: "Usuário",
  vendedor: "Vendedor",
  admin: "Administrador",
};

export const ROLE_OPTIONS = Object.entries(ROLE_LABEL).map(([id, name]) => ({
  id: id as Role,
  name,
}));

export function isRole(value: string): value is Role {
  return value in ROLE_LABEL;
}

export const VENDEDOR_READ_ONLY_ERROR =
  "Vendedor só pode visualizar os serviços, não alterá-los.";

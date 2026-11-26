"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { deleteServiceRequest } from "@/lib/actions/delete-service-request";

export default function DeleteServiceButton({
  serviceRequestId,
  protocol,
  plate,
}: {
  serviceRequestId: string;
  protocol: string | null;
  plate: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const reasonOk = reason.trim().length >= 3;

  async function handleDelete(e: React.MouseEvent) {
    // Não deixa o diálogo fechar sozinho: só fecha se excluir.
    e.preventDefault();
    if (!reasonOk) return;
    setLoading(true);
    const result = await deleteServiceRequest(serviceRequestId, reason);
    setLoading(false);

    if (!result.success) {
      toast.error(result.error);
      return;
    }

    toast.success("Serviço excluído.");
    router.push("/flow/servicos");
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(value) => {
        if (loading) return;
        setOpen(value);
        if (!value) setReason("");
      }}
    >
      <AlertDialogTrigger asChild>
        <Button variant="destructive" disabled={loading}>
          Excluir Serviço
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Excluir serviço {protocol ?? plate}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            Isso vai apagar o serviço da placa {plate}, seus documentos e
            seu histórico permanentemente. Essa ação não pode ser desfeita.
            O motivo fica registrado no Histórico.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-2">
          <Label htmlFor="delete-reason">Motivo da exclusão *</Label>
          <Textarea
            id="delete-reason"
            rows={3}
            maxLength={1000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ex: solicitação duplicada, cliente desistiu..."
            disabled={loading}
            autoFocus
          />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={loading}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            disabled={loading || !reasonOk}
            onClick={handleDelete}
          >
            {loading ? "Excluindo..." : "Sim, excluir"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

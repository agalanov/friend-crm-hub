import { createFileRoute } from "@tanstack/react-router";
import { ClinicalClients } from "@/components/clinical/clinical-clients";

export const Route = createFileRoute("/_authenticated/clients")({
  head: () => ({ meta: [{ title: "Клиенты — CRM" }] }),
  component: ClinicalClients,
});

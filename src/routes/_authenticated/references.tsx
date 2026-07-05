import { createFileRoute } from "@tanstack/react-router";
import { CrmReferences } from "@/components/crm-references";

export const Route = createFileRoute("/_authenticated/references")({
  head: () => ({ meta: [{ title: "Справочники — CRM" }] }),
  component: CrmReferences,
});

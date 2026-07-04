import { createFileRoute } from "@tanstack/react-router";
import { CrmDeals } from "@/components/crm-deals";

export const Route = createFileRoute("/_authenticated/deals")({
  head: () => ({ meta: [{ title: "Сделки — CRM" }] }),
  component: CrmDeals,
});

import { createFileRoute } from "@tanstack/react-router";
import { CrmContacts } from "@/components/crm-contacts";

export const Route = createFileRoute("/_authenticated/contacts")({
  head: () => ({ meta: [{ title: "Контакты — CRM" }] }),
  component: CrmContacts,
});

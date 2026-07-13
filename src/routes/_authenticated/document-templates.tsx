import { createFileRoute } from "@tanstack/react-router";
import { DocumentTemplatesPage } from "@/components/clinical/document-templates";

export const Route = createFileRoute("/_authenticated/document-templates")({
  head: () => ({ meta: [{ title: "Шаблоны документов — CRM" }] }),
  component: DocumentTemplatesPage,
});

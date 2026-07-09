import { createFileRoute } from "@tanstack/react-router";
import { ClinicalDirectory } from "@/components/clinical/clinical-directory";

export const Route = createFileRoute("/_authenticated/clinical-directory")({
  head: () => ({ meta: [{ title: "Клинические справочники — CRM" }] }),
  component: ClinicalDirectory,
});

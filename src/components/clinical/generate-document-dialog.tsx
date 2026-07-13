import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { FileDown, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { buildClientVars, renderTemplate, generatePdfFromHtml, textToHtml } from "@/lib/document-templates";

type Template = { id: string; name: string; doc_type: string | null; body: string };
type Client = {
  id: string; first_name: string; last_name: string | null;
  phone: string | null; email: string | null; birth_date: string | null; gender: string | null;
};

const db = supabase as unknown as { from: (t: string) => ReturnType<typeof supabase.from> };

export function GenerateDocumentDialog({ client, trigger }: { client: Client; trigger?: React.ReactNode }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [templateId, setTemplateId] = useState<string>("");
  const [editedBody, setEditedBody] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const { data: templates = [] } = useQuery({
    queryKey: ["document_templates"],
    queryFn: async () => {
      const { data } = await db.from("document_templates").select("id,name,doc_type,body").order("name");
      return (data ?? []) as Template[];
    },
    enabled: open,
  });

  const vars = useMemo(() => buildClientVars(client), [client]);
  const selected = templates.find((t) => t.id === templateId);
  const rendered = useMemo(() => renderTemplate(editedBody || selected?.body || "", vars), [editedBody, selected, vars]);

  const onPick = (id: string) => {
    setTemplateId(id);
    const t = templates.find((x) => x.id === id);
    setEditedBody(t?.body ?? "");
  };

  const handleGenerate = async () => {
    if (!selected) return toast.error("Выберите шаблон");
    setBusy(true);
    try {
      const html = textToHtml(rendered);
      const filename = `${selected.name} — ${client.first_name} ${client.last_name ?? ""}.pdf`.trim();
      const blob = await generatePdfFromHtml(html, filename);

      // Download
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = filename; a.click();
      URL.revokeObjectURL(url);

      // Log record in client_documents (metadata only)
      const { data: userRes } = await supabase.auth.getUser();
      await db.from("client_documents").insert({
        client_id: client.id,
        title: selected.name,
        doc_type: selected.doc_type,
        owner_id: userRes.user!.id,
      } as never);
      qc.invalidateQueries({ queryKey: ["client-docs", client.id] });

      toast.success("Документ сгенерирован");
      setOpen(false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? <Button size="sm" variant="outline"><FileDown className="mr-2 h-4 w-4" />Сгенерировать документ</Button>}
      </DialogTrigger>
      <DialogContent className="max-w-4xl">
        <DialogHeader><DialogTitle>Генерация документа — {client.first_name} {client.last_name ?? ""}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-3">
            <div>
              <Label>Шаблон</Label>
              <Select value={templateId} onValueChange={onPick}>
                <SelectTrigger><SelectValue placeholder="Выберите шаблон…" /></SelectTrigger>
                <SelectContent>
                  {templates.length === 0 && <div className="p-2 text-sm text-muted-foreground">Нет шаблонов</div>}
                  {templates.map((t) => (
                    <SelectItem key={t.id} value={t.id}>{t.name}{t.doc_type ? ` · ${t.doc_type}` : ""}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Текст (можно править перед генерацией)</Label>
              <Textarea value={editedBody} onChange={(e) => setEditedBody(e.target.value)} rows={18} className="font-mono text-xs" />
            </div>
          </div>
          <div>
            <Label>Предпросмотр</Label>
            <div className="mt-1 h-[460px] overflow-auto rounded-md border bg-white p-4 text-sm text-black whitespace-pre-wrap">
              {rendered || <span className="text-muted-foreground">Выберите шаблон…</span>}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button onClick={handleGenerate} disabled={busy || !selected}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileDown className="mr-2 h-4 w-4" />}
            Скачать PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

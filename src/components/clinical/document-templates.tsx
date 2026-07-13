import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Pencil, Trash2, FileText } from "lucide-react";
import { toast } from "sonner";
import { AVAILABLE_VARS } from "@/lib/document-templates";

type Template = {
  id: string;
  name: string;
  doc_type: string | null;
  body: string;
  owner_id: string;
  updated_at: string;
};

const db = supabase as unknown as { from: (t: string) => ReturnType<typeof supabase.from> };

export function DocumentTemplatesPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Template | null>(null);

  const { data: templates = [], isLoading } = useQuery({
    queryKey: ["document_templates"],
    queryFn: async () => {
      const { data, error } = await db.from("document_templates").select("*").order("updated_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Template[];
    },
  });

  const upsertMut = useMutation({
    mutationFn: async (payload: Partial<Template>) => {
      const { data: userRes } = await supabase.auth.getUser();
      const uid = userRes.user!.id;
      if (editing) {
        const { error } = await db.from("document_templates").update(payload).eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await db.from("document_templates").insert({ ...payload, owner_id: uid } as never);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["document_templates"] });
      setOpen(false); setEditing(null);
      toast.success(editing ? "Шаблон обновлён" : "Шаблон создан");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const delMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.from("document_templates").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["document_templates"] }); toast.success("Удалено"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get("name") ?? "").trim();
    if (!name) return toast.error("Укажите название");
    upsertMut.mutate({
      name,
      doc_type: String(fd.get("doc_type") ?? "") || null,
      body: String(fd.get("body") ?? ""),
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Шаблоны документов</h1>
          <p className="text-sm text-muted-foreground">Договоры, согласия, памятки с автоподстановкой данных клиента</p>
        </div>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setEditing(null); }}>
          <DialogTrigger asChild>
            <Button><Plus className="mr-2 h-4 w-4" />Новый шаблон</Button>
          </DialogTrigger>
          <DialogContent className="max-w-3xl">
            <DialogHeader><DialogTitle>{editing ? "Редактировать шаблон" : "Новый шаблон"}</DialogTitle></DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Название</Label><Input name="name" defaultValue={editing?.name ?? ""} required /></div>
                <div><Label>Тип</Label><Input name="doc_type" defaultValue={editing?.doc_type ?? ""} placeholder="Договор / Согласие / Памятка" /></div>
              </div>
              <div>
                <Label>Текст шаблона</Label>
                <Textarea name="body" defaultValue={editing?.body ?? ""} rows={16} className="font-mono text-sm"
                  placeholder={"Договор №___ от {{today}}\n\nПациент: {{full_name}}\nТелефон: {{phone}}\nEmail: {{email}}"} />
              </div>
              <div className="rounded-md border bg-muted/40 p-3 text-xs">
                <div className="mb-1 font-medium">Доступные переменные (вставляйте как <code>{`{{имя}}`}</code>):</div>
                <div className="flex flex-wrap gap-1">
                  {AVAILABLE_VARS.map((v) => (
                    <code key={v} className="rounded bg-background px-1.5 py-0.5 border">{`{{${v}}}`}</code>
                  ))}
                </div>
              </div>
              <DialogFooter><Button type="submit" disabled={upsertMut.isPending}>Сохранить</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Название</TableHead><TableHead>Тип</TableHead><TableHead>Обновлён</TableHead><TableHead className="w-24" />
          </TableRow></TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">Загрузка…</TableCell></TableRow>}
            {!isLoading && templates.length === 0 && <TableRow><TableCell colSpan={4} className="py-8 text-center text-muted-foreground">Шаблонов пока нет</TableCell></TableRow>}
            {templates.map((t) => (
              <TableRow key={t.id}>
                <TableCell className="font-medium"><FileText className="mr-2 inline h-4 w-4 text-muted-foreground" />{t.name}</TableCell>
                <TableCell className="text-muted-foreground">{t.doc_type ?? "—"}</TableCell>
                <TableCell className="text-muted-foreground text-sm">{new Date(t.updated_at).toLocaleString()}</TableCell>
                <TableCell className="text-right">
                  <Button size="icon" variant="ghost" onClick={() => { setEditing(t); setOpen(true); }}><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" onClick={() => { if (confirm("Удалить шаблон?")) delMut.mutate(t.id); }}><Trash2 className="h-4 w-4" /></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

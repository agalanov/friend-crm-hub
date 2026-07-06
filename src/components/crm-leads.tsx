import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Trash2, Pencil } from "lucide-react";
import { LEAD_STATUSES, type LeadStatus } from "@/lib/crm-constants";
import { ActivitySheet } from "@/components/activity-sheet";
import { toast } from "sonner";

type Lead = {
  id: string;
  title: string;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  company_name: string | null;
  source: string | null;
  source_id: string | null;
  status: LeadStatus;
  notes: string | null;
  created_at: string;
};

type SourceRef = { id: string; name: string };

export function CrmLeads() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Lead | null>(null);

  const { data: leads = [], isLoading } = useQuery({
    queryKey: ["leads"],
    queryFn: async () => {
      const { data, error } = await supabase.from("leads").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data as Lead[];
    },
  });

  const { data: sources = [] } = useQuery({
    queryKey: ["lead_sources-lite"],
    queryFn: async () => {
      const { data } = await supabase.from("lead_sources").select("id, name").eq("is_active", true).order("sort_order").order("name");
      return (data ?? []) as SourceRef[];
    },
  });

  const upsertMut = useMutation({
    mutationFn: async (payload: Partial<Lead>) => {
      const { data: userRes } = await supabase.auth.getUser();
      const uid = userRes.user!.id;
      if (editing) {
        const { error } = await supabase.from("leads").update(payload).eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("leads").insert({ ...payload, owner_id: uid } as never);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      setOpen(false); setEditing(null);
      toast.success(editing ? "Лид обновлён" : "Лид создан");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("leads").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      toast.success("Лид удалён");
    },
  });

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const title = String(fd.get("title") ?? "").trim();
    if (!title) return toast.error("Укажите название");
    upsertMut.mutate({
      title,
      contact_name: String(fd.get("contact_name") ?? "") || null,
      email: String(fd.get("email") ?? "") || null,
      phone: String(fd.get("phone") ?? "") || null,
      company_name: String(fd.get("company_name") ?? "") || null,
      source_id: (String(fd.get("source_id") ?? "") === "none" ? null : String(fd.get("source_id") ?? "") || null),
      status: fd.get("status") as LeadStatus,
      notes: String(fd.get("notes") ?? "") || null,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Лиды</h1>
          <p className="text-sm text-muted-foreground">Входящие обращения и потенциальные клиенты</p>
        </div>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setEditing(null); }}>
          <DialogTrigger asChild>
            <Button><Plus className="mr-2 h-4 w-4" /> Новый лид</Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader><DialogTitle>{editing ? "Редактировать лид" : "Новый лид"}</DialogTitle></DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-3">
              <div><Label>Название</Label><Input name="title" defaultValue={editing?.title ?? ""} required maxLength={200} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Контакт</Label><Input name="contact_name" defaultValue={editing?.contact_name ?? ""} /></div>
                <div><Label>Компания</Label><Input name="company_name" defaultValue={editing?.company_name ?? ""} /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Email</Label><Input name="email" type="email" defaultValue={editing?.email ?? ""} /></div>
                <div><Label>Телефон</Label><Input name="phone" defaultValue={editing?.phone ?? ""} /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Источник</Label>
                  <Select name="source_id" defaultValue={editing?.source_id ?? "none"}>
                    <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">—</SelectItem>
                      {sources.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Статус</Label>
                  <Select name="status" defaultValue={editing?.status ?? "new"}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {LEAD_STATUSES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div><Label>Заметки</Label><Textarea name="notes" defaultValue={editing?.notes ?? ""} rows={3} /></div>
              <DialogFooter><Button type="submit" disabled={upsertMut.isPending}>Сохранить</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Название</TableHead>
              <TableHead>Контакт</TableHead>
              <TableHead>Компания</TableHead>
              <TableHead>Источник</TableHead>
              <TableHead>Статус</TableHead>
              <TableHead className="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">Загрузка…</TableCell></TableRow>}
            {!isLoading && leads.length === 0 && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">Лидов пока нет</TableCell></TableRow>}
            {leads.map((l) => {
              const st = LEAD_STATUSES.find((s) => s.value === l.status);
              const sourceName = l.source_id ? sources.find((s) => s.id === l.source_id)?.name : l.source;
              return (
                <TableRow key={l.id}>
                  <TableCell className="font-medium">{l.title}</TableCell>
                  <TableCell>{l.contact_name ?? "—"}</TableCell>
                  <TableCell>{l.company_name ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground">{sourceName ?? "—"}</TableCell>
                  <TableCell><Badge variant={st?.variant ?? "default"}>{st?.label}</Badge></TableCell>
                  <TableCell className="text-right">
                    <ActivitySheet entityType="leads" entityId={l.id} entityTitle={l.title} />
                    <Button size="icon" variant="ghost" onClick={() => { setEditing(l); setOpen(true); }}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" onClick={() => { if (confirm("Удалить лид?")) deleteMut.mutate(l.id); }}><Trash2 className="h-4 w-4" /></Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

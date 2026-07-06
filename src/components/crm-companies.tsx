import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Pencil, Trash2, ExternalLink } from "lucide-react";
import { ActivitySheet } from "@/components/activity-sheet";
import { toast } from "sonner";

type Company = {
  id: string;
  name: string;
  industry: string | null;
  industry_id: string | null;
  website: string | null;
  phone: string | null;
  address: string | null;
  notes: string | null;
};

type IndustryRef = { id: string; name: string };

export function CrmCompanies() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Company | null>(null);

  const { data: companies = [], isLoading } = useQuery({
    queryKey: ["companies"],
    queryFn: async () => {
      const { data, error } = await supabase.from("companies").select("*").order("name");
      if (error) throw error;
      return data as Company[];
    },
  });

  const { data: industries = [] } = useQuery({
    queryKey: ["industries-lite"],
    queryFn: async () => {
      const { data } = await supabase.from("industries").select("id, name").eq("is_active", true).order("sort_order").order("name");
      return (data ?? []) as IndustryRef[];
    },
  });

  const upsertMut = useMutation({
    mutationFn: async (payload: Partial<Company>) => {
      const { data: userRes } = await supabase.auth.getUser();
      const uid = userRes.user!.id;
      if (editing) {
        const { error } = await supabase.from("companies").update(payload).eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("companies").insert({ ...payload, owner_id: uid } as never);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["companies"] });
      qc.invalidateQueries({ queryKey: ["companies-lite"] });
      setOpen(false); setEditing(null);
      toast.success(editing ? "Обновлено" : "Создано");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("companies").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["companies"] });
      qc.invalidateQueries({ queryKey: ["companies-lite"] });
      toast.success("Удалено");
    },
  });

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get("name") ?? "").trim();
    if (!name) return toast.error("Укажите название");
    upsertMut.mutate({
      name,
      industry_id: (String(fd.get("industry_id") ?? "") === "none" ? null : String(fd.get("industry_id") ?? "") || null),
      website: String(fd.get("website") ?? "") || null,
      phone: String(fd.get("phone") ?? "") || null,
      address: String(fd.get("address") ?? "") || null,
      notes: String(fd.get("notes") ?? "") || null,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Компании</h1>
          <p className="text-sm text-muted-foreground">Организации-клиенты и партнёры</p>
        </div>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setEditing(null); }}>
          <DialogTrigger asChild><Button><Plus className="mr-2 h-4 w-4" /> Новая компания</Button></DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader><DialogTitle>{editing ? "Редактировать компанию" : "Новая компания"}</DialogTitle></DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-3">
              <div><Label>Название</Label><Input name="name" defaultValue={editing?.name ?? ""} required /></div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Отрасль</Label>
                  <Select name="industry_id" defaultValue={editing?.industry_id ?? "none"}>
                    <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">—</SelectItem>
                      {industries.map((i) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div><Label>Телефон</Label><Input name="phone" defaultValue={editing?.phone ?? ""} /></div>
              </div>
              <div><Label>Сайт</Label><Input name="website" defaultValue={editing?.website ?? ""} placeholder="https://" /></div>
              <div><Label>Адрес</Label><Input name="address" defaultValue={editing?.address ?? ""} /></div>
              <div><Label>Заметки</Label><Textarea name="notes" defaultValue={editing?.notes ?? ""} rows={3} /></div>
              <DialogFooter><Button type="submit" disabled={upsertMut.isPending}>Сохранить</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Название</TableHead><TableHead>Отрасль</TableHead>
            <TableHead>Сайт</TableHead><TableHead>Телефон</TableHead><TableHead className="w-24" />
          </TableRow></TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">Загрузка…</TableCell></TableRow>}
            {!isLoading && companies.length === 0 && <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">Компаний пока нет</TableCell></TableRow>}
            {companies.map((c) => {
              const industryName = c.industry_id ? industries.find((i) => i.id === c.industry_id)?.name : c.industry;
              return (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">{c.name}</TableCell>
                  <TableCell className="text-muted-foreground">{industryName ?? "—"}</TableCell>
                  <TableCell>{c.website ? <a className="inline-flex items-center gap-1 text-primary hover:underline" target="_blank" rel="noreferrer" href={c.website}>{c.website}<ExternalLink className="h-3 w-3" /></a> : "—"}</TableCell>
                  <TableCell>{c.phone ?? "—"}</TableCell>
                  <TableCell className="text-right">
                    <ActivitySheet entityType="companies" entityId={c.id} entityTitle={c.name} />
                    <Button size="icon" variant="ghost" onClick={() => { setEditing(c); setOpen(true); }}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" onClick={() => { if (confirm("Удалить компанию?")) deleteMut.mutate(c.id); }}><Trash2 className="h-4 w-4" /></Button>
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

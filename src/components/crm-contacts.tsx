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
import { Plus, Pencil, Trash2 } from "lucide-react";
import { ActivitySheet } from "@/components/activity-sheet";
import { toast } from "sonner";

type Contact = {
  id: string;
  first_name: string;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  position: string | null;
  company_id: string | null;
  notes: string | null;
};

type Co = { id: string; name: string };

export function CrmContacts() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Contact | null>(null);

  const { data: contacts = [], isLoading } = useQuery({
    queryKey: ["contacts"],
    queryFn: async () => {
      const { data, error } = await supabase.from("contacts").select("*").order("first_name");
      if (error) throw error;
      return data as Contact[];
    },
  });

  const { data: companies = [] } = useQuery({
    queryKey: ["companies-lite"],
    queryFn: async () => {
      const { data } = await supabase.from("companies").select("id, name").order("name");
      return (data ?? []) as Co[];
    },
  });

  const upsertMut = useMutation({
    mutationFn: async (payload: Partial<Contact>) => {
      const { data: userRes } = await supabase.auth.getUser();
      const uid = userRes.user!.id;
      if (editing) {
        const { error } = await supabase.from("contacts").update(payload).eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("contacts").insert({ ...payload, owner_id: uid } as never);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["contacts"] });
      qc.invalidateQueries({ queryKey: ["contacts-lite"] });
      qc.invalidateQueries({ queryKey: ["dashboard-stats"] });
      setOpen(false); setEditing(null);
      toast.success(editing ? "Обновлено" : "Создано");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("contacts").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["contacts"] });
      qc.invalidateQueries({ queryKey: ["contacts-lite"] });
      toast.success("Удалено");
    },
  });

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const first_name = String(fd.get("first_name") ?? "").trim();
    if (!first_name) return toast.error("Укажите имя");
    upsertMut.mutate({
      first_name,
      last_name: String(fd.get("last_name") ?? "") || null,
      email: String(fd.get("email") ?? "") || null,
      phone: String(fd.get("phone") ?? "") || null,
      position: String(fd.get("position") ?? "") || null,
      company_id: (String(fd.get("company_id") ?? "") || null) as string | null,
      notes: String(fd.get("notes") ?? "") || null,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Контакты</h1>
          <p className="text-sm text-muted-foreground">База клиентов и сотрудников компаний</p>
        </div>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setEditing(null); }}>
          <DialogTrigger asChild><Button><Plus className="mr-2 h-4 w-4" /> Новый контакт</Button></DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader><DialogTitle>{editing ? "Редактировать контакт" : "Новый контакт"}</DialogTitle></DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Имя</Label><Input name="first_name" defaultValue={editing?.first_name ?? ""} required /></div>
                <div><Label>Фамилия</Label><Input name="last_name" defaultValue={editing?.last_name ?? ""} /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Email</Label><Input name="email" type="email" defaultValue={editing?.email ?? ""} /></div>
                <div><Label>Телефон</Label><Input name="phone" defaultValue={editing?.phone ?? ""} /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Должность</Label><Input name="position" defaultValue={editing?.position ?? ""} /></div>
                <div>
                  <Label>Компания</Label>
                  <Select name="company_id" defaultValue={editing?.company_id ?? "none"}>
                    <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">—</SelectItem>
                      {companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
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
          <TableHeader><TableRow>
            <TableHead>Имя</TableHead><TableHead>Должность</TableHead><TableHead>Компания</TableHead>
            <TableHead>Email</TableHead><TableHead>Телефон</TableHead><TableHead className="w-24" />
          </TableRow></TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">Загрузка…</TableCell></TableRow>}
            {!isLoading && contacts.length === 0 && <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">Контактов пока нет</TableCell></TableRow>}
            {contacts.map((c) => {
              const co = companies.find((x) => x.id === c.company_id);
              return (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">{[c.first_name, c.last_name].filter(Boolean).join(" ")}</TableCell>
                  <TableCell className="text-muted-foreground">{c.position ?? "—"}</TableCell>
                  <TableCell>{co?.name ?? "—"}</TableCell>
                  <TableCell>{c.email ?? "—"}</TableCell>
                  <TableCell>{c.phone ?? "—"}</TableCell>
                  <TableCell className="text-right">
                    <ActivitySheet entityType="contacts" entityId={c.id} entityTitle={[c.first_name, c.last_name].filter(Boolean).join(" ")} />
                    <Button size="icon" variant="ghost" onClick={() => { setEditing(c); setOpen(true); }}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" onClick={() => { if (confirm("Удалить контакт?")) deleteMut.mutate(c.id); }}><Trash2 className="h-4 w-4" /></Button>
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

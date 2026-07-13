import { useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Plus, Pencil, Trash2, FileText, AlertTriangle, CheckCircle2, Eye, Code2 } from "lucide-react";
import { toast } from "sonner";
import { AVAILABLE_VARS, VAR_DESCRIPTIONS, validateTemplate, renderTemplate, buildClientVars, type TemplateIssue } from "@/lib/document-templates";

type Template = {
  id: string;
  name: string;
  doc_type: string | null;
  body: string;
  owner_id: string;
  updated_at: string;
};

const db = supabase as unknown as { from: (t: string) => ReturnType<typeof supabase.from> };

const SAMPLE_CLIENT = {
  first_name: "Иван",
  last_name: "Петров",
  phone: "+7 (999) 123-45-67",
  email: "ivan@example.com",
  birth_date: "1990-05-15",
  gender: "мужской",
};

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
          <TemplateEditor
            key={editing?.id ?? "new"}
            editing={editing}
            onSubmit={(p) => upsertMut.mutate(p)}
            submitting={upsertMut.isPending}
          />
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

function TemplateEditor({
  editing,
  onSubmit,
  submitting,
}: {
  editing: Template | null;
  onSubmit: (p: Partial<Template>) => void;
  submitting: boolean;
}) {
  const [name, setName] = useState(editing?.name ?? "");
  const [docType, setDocType] = useState(editing?.doc_type ?? "");
  const [body, setBody] = useState(editing?.body ?? "");
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [autocomplete, setAutocomplete] = useState<{ open: boolean; query: string } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const issues = useMemo(() => validateTemplate(body), [body]);
  const errors = issues.filter((i) => i.kind !== "unknown");
  const warnings = issues.filter((i) => i.kind === "unknown");

  const sampleVars = useMemo(() => buildClientVars(SAMPLE_CLIENT), []);
  const preview = useMemo(() => renderTemplate(body, sampleVars), [body, sampleVars]);

  const insertAtCursor = (text: string) => {
    const ta = textareaRef.current;
    if (!ta) { setBody((b) => b + text); return; }
    const start = ta.selectionStart ?? body.length;
    const end = ta.selectionEnd ?? body.length;
    const next = body.slice(0, start) + text + body.slice(end);
    setBody(next);
    requestAnimationFrame(() => {
      ta.focus();
      const pos = start + text.length;
      ta.setSelectionRange(pos, pos);
    });
  };

  const insertVariable = (name: string) => insertAtCursor(`{{${name}}}`);

  const handleBodyChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setBody(val);
    const caret = e.target.selectionStart ?? val.length;
    // Detect if the user is typing inside an open `{{` without a matching `}}` after caret
    const before = val.slice(0, caret);
    const lastOpen = before.lastIndexOf("{{");
    if (lastOpen >= 0) {
      const between = before.slice(lastOpen + 2);
      const hasClose = between.includes("}}");
      if (!hasClose && /^[\w]*$/.test(between)) {
        setAutocomplete({ open: true, query: between });
        return;
      }
    }
    setAutocomplete(null);
  };

  const acceptSuggestion = (varName: string) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const caret = ta.selectionStart ?? body.length;
    const before = body.slice(0, caret);
    const lastOpen = before.lastIndexOf("{{");
    if (lastOpen < 0) return;
    const rest = body.slice(caret);
    // If `}}` already exists later on same tag context, don't duplicate
    const needsClose = !rest.startsWith("}}");
    const insert = varName + (needsClose ? "}}" : "");
    const next = body.slice(0, lastOpen + 2) + insert + rest;
    setBody(next);
    setAutocomplete(null);
    requestAnimationFrame(() => {
      ta.focus();
      const pos = lastOpen + 2 + insert.length;
      ta.setSelectionRange(pos, pos);
    });
  };

  const filteredSuggestions = autocomplete
    ? AVAILABLE_VARS.filter((v) => v.toLowerCase().includes(autocomplete.query.toLowerCase()))
    : [];

  const handleSave = () => {
    if (!name.trim()) { toast.error("Укажите название"); return; }
    if (errors.length > 0) {
      toast.error(`Исправьте ошибки синтаксиса (${errors.length})`);
      return;
    }
    onSubmit({ name: name.trim(), doc_type: docType.trim() || null, body });
  };

  return (
    <DialogContent className="max-w-5xl">
      <DialogHeader><DialogTitle>{editing ? "Редактировать шаблон" : "Новый шаблон"}</DialogTitle></DialogHeader>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div><Label>Название</Label><Input value={name} onChange={(e) => setName(e.target.value)} required /></div>
          <div><Label>Тип</Label><Input value={docType} onChange={(e) => setDocType(e.target.value)} placeholder="Договор / Согласие / Памятка" /></div>
        </div>

        <div className="grid grid-cols-[1fr_260px] gap-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Текст шаблона</Label>
              <div className="flex gap-1">
                <Button type="button" size="sm" variant={mode === "edit" ? "default" : "outline"} onClick={() => setMode("edit")}>
                  <Code2 className="mr-1 h-3.5 w-3.5" />Редактор
                </Button>
                <Button type="button" size="sm" variant={mode === "preview" ? "default" : "outline"} onClick={() => setMode("preview")}>
                  <Eye className="mr-1 h-3.5 w-3.5" />Предпросмотр
                </Button>
              </div>
            </div>

            {mode === "edit" ? (
              <div className="relative">
                <Popover open={!!autocomplete?.open && filteredSuggestions.length > 0}>
                  <PopoverTrigger asChild>
                    <Textarea
                      ref={textareaRef}
                      value={body}
                      onChange={handleBodyChange}
                      onBlur={() => setTimeout(() => setAutocomplete(null), 150)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setAutocomplete(null);
                        if (e.key === "Enter" && autocomplete?.open && filteredSuggestions[0]) {
                          e.preventDefault();
                          acceptSuggestion(filteredSuggestions[0]);
                        }
                      }}
                      rows={18}
                      className="font-mono text-sm"
                      placeholder={"Договор №___ от {{today}}\n\nПациент: {{full_name}}\nТелефон: {{phone}}\nEmail: {{email}}"}
                    />
                  </PopoverTrigger>
                  <PopoverContent align="start" side="bottom" className="w-64 p-1" onOpenAutoFocus={(e) => e.preventDefault()}>
                    <div className="max-h-64 overflow-auto">
                      {filteredSuggestions.map((v) => (
                        <button
                          key={v}
                          type="button"
                          className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-accent"
                          onMouseDown={(e) => { e.preventDefault(); acceptSuggestion(v); }}
                        >
                          <div className="font-mono text-xs">{`{{${v}}}`}</div>
                          <div className="text-xs text-muted-foreground">{VAR_DESCRIPTIONS[v]}</div>
                        </button>
                      ))}
                    </div>
                  </PopoverContent>
                </Popover>
                <div className="mt-1 text-xs text-muted-foreground">
                  Совет: наберите <code>{"{{"}</code> для автоподсказки, Enter — вставить, Esc — закрыть.
                </div>
              </div>
            ) : (
              <div className="min-h-[420px] rounded-md border bg-white p-4 text-sm text-black whitespace-pre-wrap">
                {preview || <span className="text-muted-foreground">Пусто</span>}
              </div>
            )}

            <IssuesPanel errors={errors} warnings={warnings} />
          </div>

          <div className="space-y-3">
            <div className="rounded-md border bg-muted/40 p-3">
              <div className="mb-2 text-xs font-medium">Переменные</div>
              <div className="space-y-1">
                {AVAILABLE_VARS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => insertVariable(v)}
                    className="w-full rounded px-2 py-1 text-left text-xs hover:bg-background"
                    title="Вставить в текст"
                  >
                    <div className="font-mono">{`{{${v}}}`}</div>
                    <div className="text-[11px] text-muted-foreground">{VAR_DESCRIPTIONS[v]}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      <DialogFooter>
        <div className="mr-auto flex items-center gap-2 text-xs">
          {errors.length === 0 && warnings.length === 0 ? (
            <span className="flex items-center gap-1 text-emerald-600"><CheckCircle2 className="h-3.5 w-3.5" />Синтаксис в порядке</span>
          ) : (
            <span className="flex items-center gap-1 text-amber-600">
              <AlertTriangle className="h-3.5 w-3.5" />
              {errors.length} ошибок, {warnings.length} предупреждений
            </span>
          )}
        </div>
        <Button onClick={handleSave} disabled={submitting || errors.length > 0}>Сохранить</Button>
      </DialogFooter>
    </DialogContent>
  );
}

function IssuesPanel({ errors, warnings }: { errors: TemplateIssue[]; warnings: TemplateIssue[] }) {
  if (errors.length === 0 && warnings.length === 0) return null;
  return (
    <div className="space-y-1 rounded-md border p-2 text-xs">
      {errors.map((i, idx) => (
        <div key={`e${idx}`} className="flex items-start gap-2 text-destructive">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <div>
            <span className="font-medium">Строка {i.line}:{i.column}</span> — {i.message}
            <code className="ml-1 rounded bg-muted px-1">{i.snippet}</code>
          </div>
        </div>
      ))}
      {warnings.map((i, idx) => (
        <div key={`w${idx}`} className="flex items-start gap-2 text-amber-600">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <div>
            <span className="font-medium">Строка {i.line}:{i.column}</span> — {i.message}
            <code className="ml-1 rounded bg-muted px-1">{i.snippet}</code>
          </div>
        </div>
      ))}
    </div>
  );
}

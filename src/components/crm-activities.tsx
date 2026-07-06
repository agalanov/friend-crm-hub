import { useMemo, useState, useEffect, useRef } from "react";
import { useInfiniteQuery, useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Handshake, Target, Users, Building2, CheckSquare, Plus, Pencil, Trash2, ArrowRightLeft, MessageSquare, Loader2,
} from "lucide-react";
import { toast } from "sonner";

type Activity = {
  id: string;
  entity_type: string;
  entity_id: string;
  entity_title: string | null;
  action: string;
  actor_id: string | null;
  owner_id: string | null;
  changes: Record<string, unknown> | null;
  comment: string | null;
  created_at: string;
};

type Profile = { id: string; full_name: string | null; email: string | null; avatar_url: string | null };

const PAGE_SIZE = 30;

const ENTITY_META: Record<string, { label: string; icon: React.ComponentType<{ className?: string }>; color: string }> = {
  leads:     { label: "Лид",      icon: Target,     color: "text-blue-600" },
  deals:     { label: "Сделка",   icon: Handshake,  color: "text-violet-600" },
  contacts:  { label: "Контакт",  icon: Users,      color: "text-emerald-600" },
  companies: { label: "Компания", icon: Building2,  color: "text-amber-600" },
  tasks:     { label: "Задача",   icon: CheckSquare, color: "text-orange-600" },
};

const ACTION_META: Record<string, { label: string; icon: React.ComponentType<{ className?: string }>; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  created:         { label: "создал",         icon: Plus,           variant: "default" },
  updated:         { label: "изменил",        icon: Pencil,         variant: "secondary" },
  stage_changed:   { label: "сменил стадию",  icon: ArrowRightLeft, variant: "outline" },
  status_changed:  { label: "сменил статус",  icon: ArrowRightLeft, variant: "outline" },
  deleted:         { label: "удалил",         icon: Trash2,         variant: "destructive" },
  comment:         { label: "прокомментировал", icon: MessageSquare, variant: "secondary" },
};

function fmt(ts: string) {
  const d = new Date(ts);
  return d.toLocaleString("ru-RU", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

function ChangesSummary({ changes, action }: { changes: Activity["changes"]; action: string }) {
  if (!changes) return null;
  if (action === "created" || action === "deleted") return null;
  const entries = Object.entries(changes).filter(([k]) => k !== "id" && k !== "owner_id");
  if (entries.length === 0) return null;
  return (
    <div className="mt-2 space-y-1 text-xs">
      {entries.slice(0, 6).map(([k, v]) => {
        const val = v as { old?: unknown; new?: unknown };
        return (
          <div key={k} className="flex flex-wrap items-center gap-1 text-muted-foreground">
            <span className="font-medium text-foreground">{k}:</span>
            <span className="line-through opacity-70">{String(val.old ?? "—")}</span>
            <span>→</span>
            <span className="text-foreground">{String(val.new ?? "—")}</span>
          </div>
        );
      })}
    </div>
  );
}

export function CrmActivities({ entityType, entityId, compact }: { entityType?: string; entityId?: string; compact?: boolean }) {
  const qc = useQueryClient();
  const [filterEntity, setFilterEntity] = useState<string>(entityType ?? "all");
  const [filterAction, setFilterAction] = useState<string>("all");
  const [q, setQ] = useState("");
  const [comment, setComment] = useState("");
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const {
    data,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ["activities", entityType, entityId, filterEntity, filterAction],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const from = (pageParam as number) * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      let query = supabase
        .from("activities")
        .select("*")
        .order("created_at", { ascending: false })
        .range(from, to);
      if (entityId) query = query.eq("entity_id", entityId);
      if (entityType) query = query.eq("entity_type", entityType);
      else if (filterEntity !== "all") query = query.eq("entity_type", filterEntity);
      if (filterAction !== "all") query = query.eq("action", filterAction);
      const { data, error } = await query;
      if (error) throw error;
      return data as Activity[];
    },
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length < PAGE_SIZE ? undefined : allPages.length,
  });

  const activities = useMemo(() => data?.pages.flat() ?? [], [data]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
        fetchNextPage();
      }
    }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, activities.length]);

  const actorIds = useMemo(() => Array.from(new Set(activities.map((a) => a.actor_id).filter(Boolean))) as string[], [activities]);
  const { data: profiles = [] } = useQuery({
    queryKey: ["profiles-lite", actorIds],
    queryFn: async () => {
      if (actorIds.length === 0) return [];
      const { data } = await supabase.from("profiles").select("id, full_name, email, avatar_url").in("id", actorIds);
      return (data ?? []) as Profile[];
    },
    enabled: actorIds.length > 0,
  });
  const profileMap = useMemo(() => Object.fromEntries(profiles.map((p) => [p.id, p])), [profiles]);

  const addComment = useMutation({
    mutationFn: async () => {
      if (!entityType || !entityId) throw new Error("Комментарии доступны в контексте сущности");
      const text = comment.trim();
      if (!text) throw new Error("Пустой комментарий");
      const { data: u } = await supabase.auth.getUser();
      const { error } = await supabase.from("activities").insert({
        entity_type: entityType, entity_id: entityId, entity_title: null,
        action: "comment", actor_id: u.user!.id, owner_id: u.user!.id, comment: text,
      } as never);
      if (error) throw error;
    },
    onSuccess: () => { setComment(""); qc.invalidateQueries({ queryKey: ["activities"] }); toast.success("Комментарий добавлен"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const filtered = q
    ? activities.filter((a) => (a.entity_title ?? "").toLowerCase().includes(q.toLowerCase()) || (a.comment ?? "").toLowerCase().includes(q.toLowerCase()))
    : activities;

  return (
    <div className="space-y-4">
      {!compact && (
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">История активностей</h1>
          <p className="text-sm text-muted-foreground">Все изменения по сделкам, лидам, контактам, компаниям и задачам</p>
        </div>
      )}

      {!entityId && (
        <div className="flex flex-wrap items-center gap-2">
          <Input placeholder="Поиск по названию или комментарию…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
          <Select value={filterEntity} onValueChange={setFilterEntity}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Все сущности</SelectItem>
              {Object.entries(ENTITY_META).map(([k, m]) => <SelectItem key={k} value={k}>{m.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filterAction} onValueChange={setFilterAction}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Все действия</SelectItem>
              {Object.entries(ACTION_META).map(([k, m]) => <SelectItem key={k} value={k}>{m.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )}

      {entityType && entityId && (
        <Card className="p-3">
          <div className="flex items-start gap-2">
            <Textarea placeholder="Оставьте комментарий…" value={comment} onChange={(e) => setComment(e.target.value)} rows={2} />
            <Button onClick={() => addComment.mutate()} disabled={addComment.isPending || !comment.trim()}>Отправить</Button>
          </div>
        </Card>
      )}

      <div className="relative space-y-3">
        {isLoading && <div className="text-center text-muted-foreground py-6">Загрузка…</div>}
        {!isLoading && filtered.length === 0 && <div className="text-center text-muted-foreground py-10 border rounded-lg bg-card">Событий пока нет</div>}
        {filtered.map((a) => {
          const em = ENTITY_META[a.entity_type] ?? { label: a.entity_type, icon: Pencil, color: "text-muted-foreground" };
          const am = ACTION_META[a.action] ?? { label: a.action, icon: Pencil, variant: "outline" as const };
          const actor = a.actor_id ? profileMap[a.actor_id] : undefined;
          const actorName = actor?.full_name ?? actor?.email ?? "Система";
          const initials = actorName.slice(0, 2).toUpperCase();
          const EIcon = em.icon;
          const AIcon = am.icon;
          return (
            <Card key={a.id} className="p-3">
              <div className="flex items-start gap-3">
                <Avatar className="h-9 w-9">
                  {actor?.avatar_url && <img src={actor.avatar_url} alt="" />}
                  <AvatarFallback>{initials}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">{actorName}</span>
                    <Badge variant={am.variant} className="gap-1"><AIcon className="h-3 w-3" />{am.label}</Badge>
                    <span className={`inline-flex items-center gap-1 text-xs ${em.color}`}><EIcon className="h-3.5 w-3.5" />{em.label}</span>
                    {a.entity_title && <span className="truncate font-medium text-foreground">«{a.entity_title}»</span>}
                    <span className="ml-auto text-xs text-muted-foreground">{fmt(a.created_at)}</span>
                  </div>
                  {a.comment && <p className="mt-1 whitespace-pre-wrap text-sm text-foreground/90">{a.comment}</p>}
                  <ChangesSummary changes={a.changes} action={a.action} />
                </div>
              </div>
            </Card>
          );
        })}

        <div ref={sentinelRef} />

        {hasNextPage && (
          <div className="flex justify-center py-2">
            <Button variant="outline" size="sm" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
              {isFetchingNextPage ? (<><Loader2 className="h-4 w-4 mr-2 animate-spin" />Загрузка…</>) : "Показать ещё"}
            </Button>
          </div>
        )}
        {!hasNextPage && activities.length > 0 && (
          <div className="text-center text-xs text-muted-foreground py-2">Больше событий нет</div>
        )}
      </div>
    </div>
  );
}

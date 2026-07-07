import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend,
  Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { DEAL_STAGES, formatMoney } from "@/lib/crm-constants";
import {
  TrendingUp, Target, Handshake, DollarSign, Percent, Users, Trophy,
  Clock, CheckSquare, AlertCircle, Award, Medal, Crown,
} from "lucide-react";

type Deal = {
  id: string; title: string; amount: number; currency: string;
  stage: string; probability: number;
  expected_close_date: string | null;
  owner_id: string; created_at: string; updated_at: string;
};
type Lead = { id: string; status: string; owner_id: string; created_at: string };
type Task = { id: string; status: string; owner_id: string; due_at: string | null; created_at: string };
type Profile = { id: string; full_name: string | null; email: string | null; avatar_url: string | null };

const PERIODS = [
  { value: "30", label: "30 дней" },
  { value: "90", label: "90 дней" },
  { value: "180", label: "6 месяцев" },
  { value: "365", label: "12 месяцев" },
];

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const monthLabel = (k: string) => {
  const [y, m] = k.split("-");
  return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString("ru-RU", { month: "short", year: "2-digit" });
};
const initials = (name: string) =>
  name.split(/\s+/).map((s) => s[0]).filter(Boolean).slice(0, 2).join("").toUpperCase() || "?";

export function CrmReports() {
  const [period, setPeriod] = useState("90");
  const [meId, setMeId] = useState<string | null>(null);
  const [selectedEmployee, setSelectedEmployee] = useState<string>("me");
  const [personalPlan, setPersonalPlan] = useState<number>(500000);
  const [teamPlan, setTeamPlan] = useState<number>(3000000);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setMeId(data.user?.id ?? null));
  }, []);

  const days = Number(period);
  const since = useMemo(() => {
    const d = new Date(); d.setDate(d.getDate() - days); return d.toISOString();
  }, [days]);

  const { data: deals = [] } = useQuery({
    queryKey: ["reports-deals"],
    queryFn: async () => {
      const { data, error } = await supabase.from("deals").select("*");
      if (error) throw error;
      return data as Deal[];
    },
  });
  const { data: leads = [] } = useQuery({
    queryKey: ["reports-leads"],
    queryFn: async () => {
      const { data, error } = await supabase.from("leads").select("id, status, owner_id, created_at");
      if (error) throw error;
      return data as Lead[];
    },
  });
  const { data: tasks = [] } = useQuery({
    queryKey: ["reports-tasks"],
    queryFn: async () => {
      const { data, error } = await supabase.from("tasks").select("id, status, owner_id, due_at, created_at");
      if (error) throw error;
      return data as Task[];
    },
  });
  const { data: profiles = [] } = useQuery({
    queryKey: ["reports-profiles"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, full_name, email, avatar_url");
      if (error) throw error;
      return data as Profile[];
    },
  });

  const profileName = (id: string) => {
    const p = profiles.find((x) => x.id === id);
    return p?.full_name || p?.email || "—";
  };

  // ============ ДИНАМИКА СДЕЛОК ============
  const dynamics = useMemo(() => {
    const buckets = new Map<string, { month: string; created: number; won: number; lost: number; wonAmount: number; winRate: number }>();
    const from = new Date(since);
    for (let d = new Date(from); d <= new Date(); d.setMonth(d.getMonth() + 1)) {
      const k = monthKey(d);
      buckets.set(k, { month: monthLabel(k), created: 0, won: 0, lost: 0, wonAmount: 0, winRate: 0 });
    }
    deals.forEach((d) => {
      const created = new Date(d.created_at);
      if (created >= from) {
        const b = buckets.get(monthKey(created)); if (b) b.created += 1;
      }
      if (d.stage === "won" || d.stage === "lost") {
        const closed = new Date(d.updated_at);
        if (closed >= from) {
          const b = buckets.get(monthKey(closed));
          if (b) {
            if (d.stage === "won") { b.won += 1; b.wonAmount += Number(d.amount ?? 0); }
            else b.lost += 1;
          }
        }
      }
    });
    buckets.forEach((b) => { const closed = b.won + b.lost; b.winRate = closed ? Math.round((b.won / closed) * 100) : 0; });
    return Array.from(buckets.values());
  }, [deals, since]);

  const avgCycleDays = useMemo(() => {
    const closed = deals.filter((d) => d.stage === "won" || d.stage === "lost");
    if (!closed.length) return 0;
    const total = closed.reduce((s, d) => s + (new Date(d.updated_at).getTime() - new Date(d.created_at).getTime()), 0);
    return Math.round(total / closed.length / 86_400_000);
  }, [deals]);

  const avgWonCycleDays = useMemo(() => {
    const won = deals.filter((d) => d.stage === "won");
    if (!won.length) return 0;
    const total = won.reduce((s, d) => s + (new Date(d.updated_at).getTime() - new Date(d.created_at).getTime()), 0);
    return Math.round(total / won.length / 86_400_000);
  }, [deals]);

  const stageFunnel = useMemo(() => {
    return DEAL_STAGES.filter((s) => s.value !== "lost").map((s, idx, arr) => {
      const list = deals.filter((d) => d.stage === s.value);
      const cumulative = deals.filter((d) => {
        const order = arr.findIndex((x) => x.value === d.stage);
        return order >= idx || d.stage === "won";
      });
      return {
        stage: s.label, value: s.value, count: list.length,
        amount: list.reduce((a, d) => a + Number(d.amount ?? 0), 0),
        cumulative: cumulative.length,
        color: s.value === "won" ? "#10b981" : "#6366f1",
      };
    });
  }, [deals]);

  // ============ ПРОГНОЗ ПОСТУПЛЕНИЙ ============
  const forecast = useMemo(() => {
    const buckets = new Map<string, {
      month: string; monthKey: string;
      best: number; base: number; pessimistic: number;
      weighted: number; total: number; count: number;
      overdue: number;
    }>();
    const now = new Date();
    for (let i = 0; i < 6; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
      const k = monthKey(d);
      buckets.set(k, { month: monthLabel(k), monthKey: k, best: 0, base: 0, pessimistic: 0, weighted: 0, total: 0, count: 0, overdue: 0 });
    }
    const overdueBucket = { month: "Просрочено", monthKey: "overdue", best: 0, base: 0, pessimistic: 0, weighted: 0, total: 0, count: 0, overdue: 0 };
    deals.forEach((d) => {
      if (!d.expected_close_date || d.stage === "won" || d.stage === "lost") return;
      const date = new Date(d.expected_close_date);
      const amt = Number(d.amount ?? 0);
      const prob = Number(d.probability ?? 0);
      const isOverdue = date < new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const b = isOverdue ? overdueBucket : buckets.get(monthKey(date));
      if (!b) return;
      b.total += amt;
      b.weighted += amt * (prob / 100);
      b.count += 1;
      if (prob >= 70) { b.best += amt; b.base += amt; b.pessimistic += amt; }
      else if (prob >= 30) { b.best += amt; b.base += amt; }
      else b.best += amt;
      if (isOverdue) b.overdue += amt;
    });
    const monthly = Array.from(buckets.values());
    // Cumulative
    let cumBase = 0;
    const cumulative = monthly.map((m) => { cumBase += m.base; return { month: m.month, cumulative: cumBase, monthly: m.base }; });
    return { monthly, overdue: overdueBucket, cumulative };
  }, [deals]);

  const scenarioTotals = useMemo(() => {
    const t = { best: 0, base: 0, pessimistic: 0, weighted: 0 };
    forecast.monthly.forEach((m) => { t.best += m.best; t.base += m.base; t.pessimistic += m.pessimistic; t.weighted += m.weighted; });
    return t;
  }, [forecast]);

  // Фактические поступления по месяцам (выигранные сделки)
  const actualReceipts = useMemo(() => {
    const buckets = new Map<string, { month: string; fact: number; plan: number }>();
    const from = new Date(since);
    for (let d = new Date(from); d <= new Date(); d.setMonth(d.getMonth() + 1)) {
      const k = monthKey(d);
      buckets.set(k, { month: monthLabel(k), fact: 0, plan: personalPlan });
    }
    deals.filter((d) => d.stage === "won").forEach((d) => {
      const closed = new Date(d.updated_at);
      if (closed < from) return;
      const b = buckets.get(monthKey(closed));
      if (b) b.fact += Number(d.amount ?? 0);
    });
    return Array.from(buckets.values());
  }, [deals, since, personalPlan]);

  // ============ ПО СОТРУДНИКАМ ============
  const bySales = useMemo(() => {
    const map = new Map<string, {
      id: string; name: string;
      dealsOpen: number; dealsWon: number; dealsLost: number;
      pipeline: number; won: number; forecast: number;
      leads: number; leadsConverted: number;
      tasksOpen: number; tasksDone: number; tasksOverdue: number;
    }>();
    const get = (id: string) => {
      if (!map.has(id)) map.set(id, {
        id, name: profileName(id),
        dealsOpen: 0, dealsWon: 0, dealsLost: 0,
        pipeline: 0, won: 0, forecast: 0,
        leads: 0, leadsConverted: 0,
        tasksOpen: 0, tasksDone: 0, tasksOverdue: 0,
      });
      return map.get(id)!;
    };
    // include all known profiles so employee selector isn't empty
    profiles.forEach((p) => get(p.id));
    const now = Date.now();
    deals.forEach((d) => {
      const r = get(d.owner_id);
      const amt = Number(d.amount ?? 0);
      if (d.stage === "won") { r.dealsWon++; r.won += amt; }
      else if (d.stage === "lost") r.dealsLost++;
      else {
        r.dealsOpen++; r.pipeline += amt;
        r.forecast += amt * (Number(d.probability ?? 0) / 100);
      }
    });
    leads.forEach((l) => {
      const r = get(l.owner_id);
      r.leads++;
      if (l.status === "converted") r.leadsConverted++;
    });
    tasks.forEach((t) => {
      const r = get(t.owner_id);
      if (t.status === "done") r.tasksDone++;
      else if (t.status === "open") {
        r.tasksOpen++;
        if (t.due_at && new Date(t.due_at).getTime() < now) r.tasksOverdue++;
      }
    });
    return Array.from(map.values()).sort((a, b) => b.won - a.won);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deals, leads, tasks, profiles]);

  // Сотрудник для дашборда
  const employeeOptions = useMemo(() => {
    const opts = bySales.map((r) => ({ id: r.id, name: r.name }));
    if (meId && !opts.some((o) => o.id === meId)) opts.unshift({ id: meId, name: "Я" });
    return opts;
  }, [bySales, meId]);
  const currentEmpId = selectedEmployee === "me" ? meId : selectedEmployee;
  const me = bySales.find((r) => r.id === currentEmpId);

  // Персональная воронка
  const myFunnel = useMemo(() => {
    if (!currentEmpId) return [] as { stage: string; count: number; amount: number; color: string }[];
    return DEAL_STAGES.map((s) => {
      const list = deals.filter((d) => d.owner_id === currentEmpId && d.stage === s.value);
      return {
        stage: s.label, count: list.length,
        amount: list.reduce((a, d) => a + Number(d.amount ?? 0), 0),
        color: s.value === "won" ? "#10b981" : s.value === "lost" ? "#ef4444" : "#6366f1",
      };
    });
  }, [deals, currentEmpId]);

  // Мои задачи на сегодня / просроченные
  const myTasksBreakdown = useMemo(() => {
    if (!currentEmpId) return { today: 0, overdue: 0, upcoming: 0, done: 0 };
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const tomorrowStart = todayStart + 86_400_000;
    let today = 0, overdue = 0, upcoming = 0, done = 0;
    tasks.filter((t) => t.owner_id === currentEmpId).forEach((t) => {
      if (t.status === "done") { done++; return; }
      if (t.status !== "open") return;
      if (!t.due_at) { upcoming++; return; }
      const due = new Date(t.due_at).getTime();
      if (due < todayStart) overdue++;
      else if (due < tomorrowStart) today++;
      else upcoming++;
    });
    return { today, overdue, upcoming, done };
  }, [tasks, currentEmpId]);

  // ============ Итоги ============
  const totalPipeline = deals.filter((d) => d.stage !== "won" && d.stage !== "lost").reduce((a, d) => a + Number(d.amount ?? 0), 0);
  const totalWon = deals.filter((d) => d.stage === "won").reduce((a, d) => a + Number(d.amount ?? 0), 0);
  const totalWeighted = deals
    .filter((d) => d.stage !== "won" && d.stage !== "lost")
    .reduce((a, d) => a + Number(d.amount ?? 0) * (Number(d.probability ?? 0) / 100), 0);
  const teamWinRate = (() => {
    const closed = deals.filter((d) => d.stage === "won" || d.stage === "lost").length;
    const won = deals.filter((d) => d.stage === "won").length;
    return closed ? (won / closed) * 100 : 0;
  })();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Отчёты</h1>
          <p className="text-sm text-muted-foreground">Аналитика продаж, прогноз поступлений и эффективность команды</p>
        </div>
        <Select value={period} onValueChange={setPeriod}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            {PERIODS.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Воронка" value={formatMoney(totalPipeline)} icon={Handshake} color="text-indigo-600" />
        <KpiCard label="Выиграно" value={formatMoney(totalWon)} icon={DollarSign} color="text-emerald-600" />
        <KpiCard label="Взвешенный прогноз" value={formatMoney(totalWeighted)} icon={TrendingUp} color="text-blue-600" />
        <KpiCard label="Конверсия сделок" value={`${teamWinRate.toFixed(1)}%`} icon={Percent} color="text-amber-600" />
      </div>

      <Tabs defaultValue="dynamics">
        <TabsList className="flex flex-wrap h-auto">
          <TabsTrigger value="dynamics">Динамика сделок</TabsTrigger>
          <TabsTrigger value="forecast">Прогноз поступлений</TabsTrigger>
          <TabsTrigger value="conversion">Конверсия</TabsTrigger>
          <TabsTrigger value="sales">Дашборд сотрудника</TabsTrigger>
          <TabsTrigger value="manager">Дашборд руководителя</TabsTrigger>
        </TabsList>

        {/* ================= ДИНАМИКА ================= */}
        <TabsContent value="dynamics" className="space-y-4 mt-4">
          <div className="grid gap-4 md:grid-cols-3">
            <KpiCard label="Средний цикл сделки" value={`${avgCycleDays} дн.`} icon={Clock} color="text-blue-600" />
            <KpiCard label="Цикл выигранной" value={`${avgWonCycleDays} дн.`} icon={Trophy} color="text-emerald-600" />
            <KpiCard label="Win rate" value={`${teamWinRate.toFixed(1)}%`} icon={Percent} color="text-amber-600" />
          </div>

          <Card>
            <CardHeader><CardTitle className="text-base">Создано / Выиграно / Проиграно по месяцам</CardTitle></CardHeader>
            <CardContent style={{ height: 320 }}>
              <ResponsiveContainer>
                <BarChart data={dynamics}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="month" fontSize={12} />
                  <YAxis fontSize={12} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="created" name="Создано" fill="#6366f1" />
                  <Bar dataKey="won" name="Выиграно" fill="#10b981" />
                  <Bar dataKey="lost" name="Проиграно" fill="#ef4444" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="text-base">Сумма выигранных сделок</CardTitle></CardHeader>
              <CardContent style={{ height: 280 }}>
                <ResponsiveContainer>
                  <AreaChart data={dynamics}>
                    <defs>
                      <linearGradient id="won-grad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.8} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0.05} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="month" fontSize={12} />
                    <YAxis fontSize={12} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v: number) => formatMoney(v)} />
                    <Area type="monotone" dataKey="wonAmount" name="Выиграно, ₽" stroke="#10b981" fill="url(#won-grad)" />
                  </AreaChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">Win rate по месяцам</CardTitle></CardHeader>
              <CardContent style={{ height: 280 }}>
                <ResponsiveContainer>
                  <LineChart data={dynamics}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="month" fontSize={12} />
                    <YAxis fontSize={12} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
                    <Tooltip formatter={(v: number) => `${v}%`} />
                    <Line type="monotone" dataKey="winRate" name="Win rate" stroke="#f59e0b" strokeWidth={2} dot />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader><CardTitle className="text-base">Воронка по стадиям</CardTitle></CardHeader>
            <CardContent style={{ height: 320 }}>
              <ResponsiveContainer>
                <BarChart data={stageFunnel} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis type="number" fontSize={12} />
                  <YAxis type="category" dataKey="stage" fontSize={12} width={140} />
                  <Tooltip />
                  <Bar dataKey="count" name="Количество">
                    {stageFunnel.map((s, i) => <Cell key={i} fill={s.color} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ================= ПРОГНОЗ ================= */}
        <TabsContent value="forecast" className="space-y-4 mt-4">
          <div className="grid gap-4 md:grid-cols-4">
            <KpiCard label="Оптимистичный" value={formatMoney(scenarioTotals.best)} icon={TrendingUp} color="text-emerald-600" />
            <KpiCard label="Базовый" value={formatMoney(scenarioTotals.base)} icon={Target} color="text-blue-600" />
            <KpiCard label="Пессимистичный" value={formatMoney(scenarioTotals.pessimistic)} icon={AlertCircle} color="text-amber-600" />
            <KpiCard label="Взвешенный" value={formatMoney(scenarioTotals.weighted)} icon={Percent} color="text-indigo-600" />
          </div>

          {forecast.overdue.total > 0 && (
            <Card className="border-amber-300 bg-amber-50 dark:bg-amber-950/20">
              <CardContent className="pt-6 flex items-center gap-3">
                <AlertCircle className="h-6 w-6 text-amber-600" />
                <div className="flex-1">
                  <div className="font-medium">Просроченные сделки: {forecast.overdue.count}</div>
                  <div className="text-sm text-muted-foreground">На сумму {formatMoney(forecast.overdue.total)} — требуют обновления даты закрытия</div>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader><CardTitle className="text-base">Прогноз поступлений на 6 месяцев — 3 сценария</CardTitle></CardHeader>
            <CardContent style={{ height: 340 }}>
              <ResponsiveContainer>
                <BarChart data={forecast.monthly}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="month" fontSize={12} />
                  <YAxis fontSize={12} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                  <Tooltip formatter={(v: number) => formatMoney(v)} />
                  <Legend />
                  <Bar dataKey="pessimistic" name="Пессимистичный (≥70%)" fill="#f59e0b" />
                  <Bar dataKey="base" name="Базовый (≥30%)" fill="#6366f1" />
                  <Bar dataKey="best" name="Оптимистичный (все открытые)" fill="#c7d2fe" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="text-base">Накопительный прогноз (базовый)</CardTitle></CardHeader>
              <CardContent style={{ height: 280 }}>
                <ResponsiveContainer>
                  <AreaChart data={forecast.cumulative}>
                    <defs>
                      <linearGradient id="cum-grad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#6366f1" stopOpacity={0.8} />
                        <stop offset="95%" stopColor="#6366f1" stopOpacity={0.05} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="month" fontSize={12} />
                    <YAxis fontSize={12} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v: number) => formatMoney(v)} />
                    <Area type="monotone" dataKey="cumulative" name="Накопительно, ₽" stroke="#6366f1" fill="url(#cum-grad)" />
                  </AreaChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">Факт поступлений vs план</CardTitle></CardHeader>
              <CardContent style={{ height: 280 }}>
                <ResponsiveContainer>
                  <BarChart data={actualReceipts}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="month" fontSize={12} />
                    <YAxis fontSize={12} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v: number) => formatMoney(v)} />
                    <Legend />
                    <Bar dataKey="fact" name="Факт" fill="#10b981" />
                    <Bar dataKey="plan" name="План (единый)" fill="#e5e7eb" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader><CardTitle className="text-base">Детализация прогноза</CardTitle></CardHeader>
            <CardContent>
              <Table>
                <TableHeader><TableRow>
                  <TableHead>Месяц</TableHead><TableHead>Сделок</TableHead>
                  <TableHead>Сумма</TableHead><TableHead>Взвешенно</TableHead>
                  <TableHead>Пессим.</TableHead><TableHead>Базовый</TableHead><TableHead>Оптим.</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {forecast.monthly.map((f) => (
                    <TableRow key={f.monthKey}>
                      <TableCell className="font-medium">{f.month}</TableCell>
                      <TableCell>{f.count}</TableCell>
                      <TableCell>{formatMoney(f.total)}</TableCell>
                      <TableCell className="text-indigo-600 font-medium">{formatMoney(f.weighted)}</TableCell>
                      <TableCell>{formatMoney(f.pessimistic)}</TableCell>
                      <TableCell>{formatMoney(f.base)}</TableCell>
                      <TableCell className="text-muted-foreground">{formatMoney(f.best)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ================= КОНВЕРСИЯ ================= */}
        <TabsContent value="conversion" className="space-y-4 mt-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="text-base flex items-center gap-2"><Target className="h-4 w-4" /> Конверсия лидов</CardTitle></CardHeader>
              <CardContent>
                <div className="text-4xl font-semibold mb-4">
                  {(() => { const t = leads.length || 1; const c = leads.filter((l) => l.status === "converted").length; return ((c / t) * 100).toFixed(1); })()}%
                </div>
                <div className="space-y-2 text-sm">
                  <Row label="Всего лидов" value={leads.length} />
                  <Row label="В работе" value={leads.filter((l) => l.status !== "converted" && l.status !== "rejected").length} />
                  <Row label="Конвертировано" value={leads.filter((l) => l.status === "converted").length} accent="text-emerald-600" />
                  <Row label="Отклонено" value={leads.filter((l) => l.status === "rejected").length} accent="text-rose-600" />
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base flex items-center gap-2"><Handshake className="h-4 w-4" /> Конверсия сделок</CardTitle></CardHeader>
              <CardContent>
                <div className="text-4xl font-semibold mb-4">{teamWinRate.toFixed(1)}%</div>
                <div className="space-y-2 text-sm">
                  <Row label="Всего сделок" value={deals.length} />
                  <Row label="Закрыто" value={deals.filter((d) => d.stage === "won" || d.stage === "lost").length} />
                  <Row label="Выиграно" value={deals.filter((d) => d.stage === "won").length} accent="text-emerald-600" />
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* ================= ДАШБОРД СОТРУДНИКА ================= */}
        <TabsContent value="sales" className="space-y-4 mt-4">
          <div className="flex flex-wrap items-end gap-4">
            <div className="w-64">
              <Label className="text-xs">Сотрудник</Label>
              <Select value={selectedEmployee} onValueChange={setSelectedEmployee}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="me">Я</SelectItem>
                  {employeeOptions.filter((o) => o.id !== meId).map((o) => (
                    <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-56">
              <Label className="text-xs">Личный план, ₽ / мес</Label>
              <Input type="number" value={personalPlan} onChange={(e) => setPersonalPlan(Number(e.target.value) || 0)} />
            </div>
          </div>

          {!me ? (
            <Card><CardContent className="pt-6 text-center text-muted-foreground">Нет данных по выбранному сотруднику</CardContent></Card>
          ) : (
            <>
              <div className="flex items-center gap-3 rounded-lg border bg-card p-4">
                <Avatar className="h-12 w-12"><AvatarFallback>{initials(me.name)}</AvatarFallback></Avatar>
                <div>
                  <div className="font-semibold">{me.name}</div>
                  <div className="text-sm text-muted-foreground">Менеджер по продажам</div>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard label="Мои лиды" value={String(me.leads)} sub={`конв. ${me.leads ? Math.round((me.leadsConverted / me.leads) * 100) : 0}%`} icon={Target} color="text-blue-600" />
                <KpiCard label="Открытые сделки" value={String(me.dealsOpen)} sub={formatMoney(me.pipeline)} icon={Handshake} color="text-indigo-600" />
                <KpiCard label="Выиграно" value={String(me.dealsWon)} sub={formatMoney(me.won)} icon={Trophy} color="text-emerald-600" />
                <KpiCard label="Прогноз" value={formatMoney(me.forecast)} sub="взвешенно" icon={TrendingUp} color="text-amber-600" />
              </div>

              <Card>
                <CardHeader><CardTitle className="text-base">Выполнение плана (за период)</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex justify-between text-sm">
                    <span>Факт: <b>{formatMoney(me.won)}</b></span>
                    <span className="text-muted-foreground">План: {formatMoney(personalPlan)}</span>
                  </div>
                  <Progress value={Math.min(100, (me.won / Math.max(1, personalPlan)) * 100)} />
                  <div className="text-xs text-muted-foreground">
                    {personalPlan > 0 ? `${((me.won / personalPlan) * 100).toFixed(1)}% от плана` : "Задайте план для расчёта"}
                  </div>
                </CardContent>
              </Card>

              <div className="grid gap-4 md:grid-cols-2">
                <Card>
                  <CardHeader><CardTitle className="text-base">Моя воронка</CardTitle></CardHeader>
                  <CardContent style={{ height: 280 }}>
                    <ResponsiveContainer>
                      <BarChart data={myFunnel} layout="vertical">
                        <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                        <XAxis type="number" fontSize={12} />
                        <YAxis type="category" dataKey="stage" fontSize={12} width={130} />
                        <Tooltip />
                        <Bar dataKey="count" name="Сделок">
                          {myFunnel.map((s, i) => <Cell key={i} fill={s.color} />)}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader><CardTitle className="text-base flex items-center gap-2"><CheckSquare className="h-4 w-4" /> Мои задачи</CardTitle></CardHeader>
                  <CardContent className="space-y-3">
                    <TaskRow label="Просроченные" value={myTasksBreakdown.overdue} icon={AlertCircle} color="text-rose-600" />
                    <TaskRow label="На сегодня" value={myTasksBreakdown.today} icon={Clock} color="text-amber-600" />
                    <TaskRow label="Предстоящие" value={myTasksBreakdown.upcoming} icon={Target} color="text-blue-600" />
                    <TaskRow label="Выполнено" value={myTasksBreakdown.done} icon={CheckSquare} color="text-emerald-600" />
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </TabsContent>

        {/* ================= ДАШБОРД РУКОВОДИТЕЛЯ ================= */}
        <TabsContent value="manager" className="space-y-4 mt-4">
          <div className="flex flex-wrap items-end gap-4">
            <div className="w-64">
              <Label className="text-xs">План команды, ₽</Label>
              <Input type="number" value={teamPlan} onChange={(e) => setTeamPlan(Number(e.target.value) || 0)} />
            </div>
          </div>

          <Card>
            <CardHeader><CardTitle className="text-base">Выполнение плана командой</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="flex justify-between text-sm">
                <span>Факт: <b>{formatMoney(totalWon)}</b></span>
                <span className="text-muted-foreground">План: {formatMoney(teamPlan)}</span>
              </div>
              <Progress value={Math.min(100, (totalWon / Math.max(1, teamPlan)) * 100)} className="h-3" />
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>{teamPlan > 0 ? `${((totalWon / teamPlan) * 100).toFixed(1)}% выполнено` : "Задайте план"}</span>
                <span>Осталось: {formatMoney(Math.max(0, teamPlan - totalWon))}</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base flex items-center gap-2"><Trophy className="h-4 w-4" /> Рейтинг сотрудников</CardTitle></CardHeader>
            <CardContent>
              <Table>
                <TableHeader><TableRow>
                  <TableHead className="w-12">#</TableHead>
                  <TableHead>Сотрудник</TableHead>
                  <TableHead>Лидов</TableHead>
                  <TableHead>Открытых</TableHead>
                  <TableHead>Выиграно</TableHead>
                  <TableHead>Сумма выигранных</TableHead>
                  <TableHead>Воронка</TableHead>
                  <TableHead>Прогноз</TableHead>
                  <TableHead>Задачи</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {bySales.length === 0 && (
                    <TableRow><TableCell colSpan={9} className="text-center text-muted-foreground py-8">Нет данных</TableCell></TableRow>
                  )}
                  {bySales.map((r, i) => (
                    <TableRow key={r.id}>
                      <TableCell>
                        {i === 0 ? <Crown className="h-4 w-4 text-amber-500" /> :
                         i === 1 ? <Medal className="h-4 w-4 text-slate-400" /> :
                         i === 2 ? <Award className="h-4 w-4 text-orange-600" /> :
                         <span className="text-muted-foreground">{i + 1}</span>}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Avatar className="h-7 w-7"><AvatarFallback className="text-xs">{initials(r.name)}</AvatarFallback></Avatar>
                          <span className="font-medium">{r.name}</span>
                        </div>
                      </TableCell>
                      <TableCell>{r.leads}</TableCell>
                      <TableCell>{r.dealsOpen}</TableCell>
                      <TableCell className="text-emerald-600 font-medium">{r.dealsWon}</TableCell>
                      <TableCell className="font-medium">{formatMoney(r.won)}</TableCell>
                      <TableCell>{formatMoney(r.pipeline)}</TableCell>
                      <TableCell className="text-indigo-600">{formatMoney(r.forecast)}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {r.tasksDone} / {r.tasksOpen + r.tasksDone}
                        {r.tasksOverdue > 0 && <Badge variant="destructive" className="ml-2">{r.tasksOverdue} проср.</Badge>}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="text-base flex items-center gap-2"><Users className="h-4 w-4" /> Выигранные сделки по сотрудникам</CardTitle></CardHeader>
              <CardContent style={{ height: 300 }}>
                <ResponsiveContainer>
                  <BarChart data={bySales.filter((r) => r.won > 0 || r.pipeline > 0)}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="name" fontSize={11} interval={0} angle={-15} textAnchor="end" height={60} />
                    <YAxis fontSize={12} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                    <Tooltip formatter={(v: number) => formatMoney(v)} />
                    <Legend />
                    <Bar dataKey="won" name="Выиграно" fill="#10b981" />
                    <Bar dataKey="forecast" name="Прогноз" fill="#6366f1" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">Распределение воронки</CardTitle></CardHeader>
              <CardContent style={{ height: 300 }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={bySales.filter((r) => r.pipeline > 0)} dataKey="pipeline" nameKey="name" outerRadius={100} label>
                      {bySales.map((_, i) => <Cell key={i} fill={["#6366f1", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4"][i % 6]} />)}
                    </Pie>
                    <Tooltip formatter={(v: number) => formatMoney(v)} />
                  </PieChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader><CardTitle className="text-base">Динамика команды</CardTitle></CardHeader>
            <CardContent style={{ height: 300 }}>
              <ResponsiveContainer>
                <LineChart data={dynamics}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="month" fontSize={12} />
                  <YAxis fontSize={12} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="created" name="Создано" stroke="#6366f1" strokeWidth={2} />
                  <Line type="monotone" dataKey="won" name="Выиграно" stroke="#10b981" strokeWidth={2} />
                  <Line type="monotone" dataKey="lost" name="Проиграно" stroke="#ef4444" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function KpiCard({ label, value, sub, icon: Icon, color }: { label: string; value: string; sub?: string; icon: React.ComponentType<{ className?: string }>; color: string }) {
  return (
    <Card>
      <CardContent className="flex items-center justify-between pt-6">
        <div className="min-w-0">
          <div className="text-sm text-muted-foreground">{label}</div>
          <div className="text-xl font-semibold truncate">{value}</div>
          {sub && <div className="text-xs text-muted-foreground mt-0.5">{sub}</div>}
        </div>
        <Icon className={`h-8 w-8 shrink-0 ${color}`} />
      </CardContent>
    </Card>
  );
}

function Row({ label, value, accent }: { label: string; value: number; accent?: string }) {
  return (
    <div className="flex justify-between border-b py-1 last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className={`font-medium ${accent ?? ""}`}>{value}</span>
    </div>
  );
}

function TaskRow({ label, value, icon: Icon, color }: { label: string; value: number; icon: React.ComponentType<{ className?: string }>; color: string }) {
  return (
    <div className="flex items-center justify-between rounded-md border p-3">
      <div className="flex items-center gap-2">
        <Icon className={`h-4 w-4 ${color}`} />
        <span className="text-sm">{label}</span>
      </div>
      <span className="text-lg font-semibold">{value}</span>
    </div>
  );
}

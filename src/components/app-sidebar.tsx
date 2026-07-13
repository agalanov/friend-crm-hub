import { Link, useRouterState } from "@tanstack/react-router";
import { LayoutDashboard, Users, Building2, Handshake, Target, CheckSquare, Activity, BookOpen, BarChart3, HeartPulse, CalendarDays, Stethoscope, FileText } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

const salesItems = [
  { title: "Дашборд", url: "/dashboard", icon: LayoutDashboard },
  { title: "Лиды", url: "/leads", icon: Target },
  { title: "Сделки", url: "/deals", icon: Handshake },
  { title: "Контакты", url: "/contacts", icon: Users },
  { title: "Компании", url: "/companies", icon: Building2 },
  { title: "Задачи", url: "/tasks", icon: CheckSquare },
  { title: "История", url: "/activities", icon: Activity },
  { title: "Отчёты", url: "/reports", icon: BarChart3 },
  { title: "Справочники", url: "/references", icon: BookOpen },
];

const clinicalItems = [
  { title: "Клиенты", url: "/clients", icon: HeartPulse },
  { title: "Расписание", url: "/schedule", icon: CalendarDays },
  { title: "Кабинеты и врачи", url: "/clinical-directory", icon: Stethoscope },
  { title: "Шаблоны документов", url: "/document-templates", icon: FileText },
];

export function AppSidebar() {
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const isActive = (url: string) => pathname === url || pathname.startsWith(url + "/");

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border">
        <div className="flex items-center gap-2 px-2 py-1.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground font-bold">C</div>
          <div className="flex flex-col group-data-[collapsible=icon]:hidden">
            <span className="text-sm font-semibold text-sidebar-foreground">CRM</span>
            <span className="text-xs text-sidebar-foreground/60">Управление продажами</span>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        {[{ label: "Продажи", items: salesItems }, { label: "Клиника", items: clinicalItems }].map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => (
                  <SidebarMenuItem key={item.url}>
                    <SidebarMenuButton asChild isActive={isActive(item.url)} tooltip={item.title}>
                      <Link to={item.url as "/dashboard"}>
                        <item.icon />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
    </Sidebar>
  );
}

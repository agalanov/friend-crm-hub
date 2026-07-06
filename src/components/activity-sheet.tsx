import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { History } from "lucide-react";
import { CrmActivities } from "@/components/crm-activities";

type Props = {
  entityType: "leads" | "deals" | "contacts" | "companies" | "tasks";
  entityId: string;
  entityTitle?: string | null;
  size?: "icon" | "sm";
};

export function ActivitySheet({ entityType, entityId, entityTitle, size = "icon" }: Props) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        {size === "icon" ? (
          <Button size="icon" variant="ghost" title="История и комментарии">
            <History className="h-4 w-4" />
          </Button>
        ) : (
          <Button size="sm" variant="ghost" className="h-6 w-6 p-0" title="История и комментарии">
            <History className="h-3 w-3" />
          </Button>
        )}
      </SheetTrigger>
      <SheetContent side="right" className="w-full sm:max-w-xl overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="truncate">История{entityTitle ? ` — ${entityTitle}` : ""}</SheetTitle>
        </SheetHeader>
        <div className="mt-4">
          <CrmActivities entityType={entityType} entityId={entityId} compact />
        </div>
      </SheetContent>
    </Sheet>
  );
}

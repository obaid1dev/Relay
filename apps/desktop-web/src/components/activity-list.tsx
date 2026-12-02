import type { ActivityEvent } from "@relay/shared";
import {
  Activity,
  AlertTriangle,
  Boxes,
  CheckCircle2,
  CircleDot,
  Globe,
  Settings2,
  Shield,
  Trash2,
  Zap,
} from "lucide-react";
import { Link } from "react-router-dom";
import { cn, timeAgo } from "../lib/utils";

const icons: Record<string, typeof Activity> = {
  "project.created": Boxes,
  "project.deleted": Trash2,
  "project.updated": Settings2,
  "server.started": Zap,
  "server.stopped": CircleDot,
  "server.crashed": AlertTriangle,
  "tool.executed": CheckCircle2,
  "tool.failed": AlertTriangle,
  "browser.session": Globe,
  "browser.inspected": Globe,
  "settings.updated": Settings2,
  "security.action": Shield,
  generation: Boxes,
  error: AlertTriangle,
};

const statusColor: Record<ActivityEvent["status"], string> = {
  info: "text-info bg-info/10 border-info/20",
  success: "text-success bg-success/10 border-success/20",
  warning: "text-warning bg-warning/10 border-warning/20",
  error: "text-danger bg-danger/10 border-danger/20",
};

export function ActivityItem({
  event,
  connected,
  dense,
}: {
  event: ActivityEvent;
  connected?: boolean;
  dense?: boolean;
}) {
  const Icon = icons[event.type] ?? Activity;
  const body = (
    <div className={cn("flex items-start gap-3 px-3", dense ? "py-2" : "py-2.5")}>
      <span
        className={cn(
          "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] border",
          statusColor[event.status],
        )}
      >
        <Icon size={12.5} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] font-medium leading-5 text-ink">{event.title}</p>
        {event.message ? <p className="truncate text-[11.5px] leading-4 text-muted">{event.message}</p> : null}
      </div>
      <time className="shrink-0 pt-0.5 font-mono text-[10.5px] text-faint" dateTime={event.createdAt}>
        {timeAgo(event.createdAt)}
      </time>
    </div>
  );

  return (
    <div className={cn("relative", connected && "border-b border-border last:border-b-0")}>
      {event.projectId ? (
        <Link to={`/mcps/${event.projectId}`} className="block rounded-[8px] transition-colors hover:bg-hover">
          {body}
        </Link>
      ) : (
        <div className="rounded-[8px] hover:bg-hover">{body}</div>
      )}
    </div>
  );
}

export function ActivityList({ events, dense }: { events: ActivityEvent[]; dense?: boolean }) {
  return (
    <div>
      {events.map((event, index) => (
        <ActivityItem key={event.id} event={event} dense={dense} connected={index < events.length - 1} />
      ))}
    </div>
  );
}

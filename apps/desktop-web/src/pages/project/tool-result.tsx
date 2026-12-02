import { useState } from "react";
import { AlertTriangle, Check, Clock, Image as ImageIcon, ChevronDown } from "lucide-react";
import type { ToolTestResult } from "@relay/shared";
import { cn } from "../../lib/utils";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Notice } from "../../components/ui/card";

interface ContentItem {
  type?: string;
  text?: unknown;
  data?: unknown;
  mimeType?: unknown;
}

export function ToolResultView({ result }: { result: ToolTestResult }) {
  const [showRaw, setShowRaw] = useState(false);
  const [showStderr, setShowStderr] = useState(false);
  const content = Array.isArray(result.content) ? (result.content as ContentItem[]) : [];
  const textItems = content.filter((item) => item.type === "text" && typeof item.text === "string");
  const imageItems = content.filter(
    (item) => item.type === "image" && typeof item.data === "string" && typeof item.mimeType === "string",
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={result.ok ? "success" : "danger"} dot>
          {result.ok ? "Tool call succeeded" : "Tool call failed"}
        </Badge>
        <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-faint">
          <Clock size={10} /> {result.durationMs}ms
        </span>
        <span className="font-mono text-[10.5px] text-faint">{result.toolName}</span>
        <span className="ml-auto font-mono text-[10.5px] text-faint">
          {new Date(result.testedAt).toLocaleTimeString()}
        </span>
      </div>

      {result.error ? (
        <Notice tone="danger" icon={<AlertTriangle size={13} />} title="Error">
          <pre className="mt-1 whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed">{result.error}</pre>
        </Notice>
      ) : null}

      {content.length === 0 && result.ok ? (
        <p className="rounded-[8px] border border-border bg-elevated/40 px-3 py-3 text-[12px] text-muted">
          The tool returned no content.
        </p>
      ) : null}

      {textItems.map((item, index) => (
        <div key={index} className="overflow-hidden rounded-[9px] border border-border">
          <div className="flex items-center justify-between border-b border-border bg-elevated/50 px-3 py-1.5">
            <span className="inline-flex items-center gap-1.5 text-[10.5px] uppercase tracking-[0.06em] text-faint">
              <Check size={10} className="text-success" /> Text result
            </span>
          </div>
          <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap break-words bg-[color:var(--input)] p-3 font-mono text-[11.5px] leading-[1.7] text-[color:var(--text)]">
            {String(item.text)}
          </pre>
        </div>
      ))}

      {imageItems.map((item, index) => (
        <div key={index} className="overflow-hidden rounded-[9px] border border-border">
          <div className="flex items-center gap-1.5 border-b border-border bg-elevated/50 px-3 py-1.5 text-[10.5px] uppercase tracking-[0.06em] text-faint">
            <ImageIcon size={10} /> Screenshot
          </div>
          <div className="bg-[color:var(--input)] p-2">
            <img
              src={`data:${String(item.mimeType)};base64,${String(item.data)}`}
              alt="Tool screenshot result"
              className="max-h-[420px] w-full object-contain"
            />
          </div>
        </div>
      ))}

      {result.ok && content.length > 0 ? (
        <div>
          <button
            type="button"
            onClick={() => setShowRaw((current) => !current)}
            className="inline-flex items-center gap-1 text-[11px] text-faint transition-colors hover:text-muted"
          >
            <ChevronDown size={11} className={cn("transition-transform", showRaw && "rotate-180")} />
            {showRaw ? "Hide raw content" : "Show raw MCP content"}
          </button>
          {showRaw ? (
            <pre className="mt-1.5 max-h-[260px] overflow-auto rounded-[8px] border border-border bg-[color:var(--input)] p-3 font-mono text-[10.5px] leading-relaxed text-muted">
              {JSON.stringify(result.content, null, 2)}
            </pre>
          ) : null}
        </div>
      ) : null}

      {result.stderrTail ? (
        <div>
          <Button variant="ghost" size="sm" className="h-6 text-[11px]" onClick={() => setShowStderr((current) => !current)}>
            {showStderr ? "Hide" : "Show"} server stderr
          </Button>
          {showStderr ? (
            <pre className="mt-1.5 max-h-[220px] overflow-auto whitespace-pre-wrap rounded-[8px] border border-border bg-[color:var(--input)] p-2.5 font-mono text-[10.5px] leading-relaxed text-faint">
              {result.stderrTail}
            </pre>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

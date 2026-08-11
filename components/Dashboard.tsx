"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import CustomSelect from "@/components/CustomSelect";
import ErrorToastViewport, { SuccessToastViewport } from "@/components/ErrorToast";
import { AlarmClock, AlertTriangle, BarChart3, Bold, CalendarDays, Check, ChevronLeft, ChevronRight, CircleDot, Clipboard, Clock3, Code2, Coffee, Copy, Droplets, ExternalLink, FileText, FlaskConical, GitBranch, GitPullRequest, Italic, LayoutDashboard, Link2, List, ListOrdered, Lock, MessageSquare, Minus, Moon, NotebookPen, Paperclip, Pilcrow, Play, Plus, RefreshCw, Reply, Save, Search, Send, Sparkles, Square, Sun, ThumbsUp, TimerReset, Volume2, VolumeX, X } from "lucide-react";
import type { ActiveTimer, InProgressTask, JiraAdfDocument, JiraAttachment, JiraComment, JiraTask, JiraWorkActivity, TaskStatusOverview, TimeEntry } from "@/lib/types";
import { DEFAULT_WORK_SCHEDULE, formatDuration, formatWorkSchedule, isWorkTime, localDateKey, previousWorkday, type WorkWindow, workSecondsBetween } from "@/lib/workTime";

const STORAGE_ENTRIES = "jira-focus:entries";
const STORAGE_ACTIVE = "jira-focus:active";
const STORAGE_SOUND_ALERTS = "jira-focus:sound-alerts";
const STORAGE_WATER = "jira-focus:water-ml";
const STORAGE_NOTES = "jira-focus:notes";
const STORAGE_ALARM = "jira-focus:alarm";
type TaskModal = { kind: "details" | "description" | "implementation" | "comments" | "attachments"; task: JiraTask };

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatJiraDuration(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.round((seconds % 3600) / 60);
  return [hours ? `${hours}h` : "", minutes ? `${minutes}m` : "", !hours && !minutes ? "0m" : ""].filter(Boolean).join(" ");
}

function formatCommentDate(value: string) {
  const date = new Date(value);
  const today = new Date();
  const commentDay = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const todayDay = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const dayDifference = Math.round((todayDay - commentDay) / 86_400_000);
  const time = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(date);

  if (dayDifference === 0) return `Hoje, ${time}`;
  if (dayDifference === 1) return `Ontem, ${time}`;

  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(date);
}

function isImageAttachment(attachment: JiraAttachment) {
  return attachment.mimeType.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(attachment.filename);
}

function RejectionMetrics({ task, inverted = false }: { task: JiraTask; inverted?: boolean }) {
  const background = inverted ? "rgba(255,255,255,.1)" : "var(--surface-soft)";
  const color = inverted ? "#d5e4de" : "var(--muted)";
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
      <span title="Quantidade de Pull Requests rejeitados" style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 7px", borderRadius: 7, background, color, fontSize: 9, fontWeight: 700 }}>
        <GitPullRequest size={12} /> PR rejeitados <b style={{ color: inverted ? "var(--lime)" : "var(--green)" }}>{task.rejectedPullRequests ?? 0}</b>
      </span>
      <span title="Quantidade de testes rejeitados" style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 7px", borderRadius: 7, background, color, fontSize: 9, fontWeight: 700 }}>
        <FlaskConical size={12} /> Testes rejeitados <b style={{ color: inverted ? "var(--lime)" : "var(--green)" }}>{task.rejectedTests ?? 0}</b>
      </span>
    </div>
  );
}

function CompactRejectionMetrics({ task }: { task?: JiraTask }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, marginLeft: 7, color: "var(--muted)", verticalAlign: "middle" }}>
      <span title="PRs rejeitados" style={{ display: "inline-flex", alignItems: "center", gap: 2 }}><GitPullRequest size={9} /><b style={{ fontSize: 8 }}>{task?.rejectedPullRequests ?? 0}</b></span>
      <span title="Testes rejeitados" style={{ display: "inline-flex", alignItems: "center", gap: 2 }}><FlaskConical size={9} /><b style={{ fontSize: 8 }}>{task?.rejectedTests ?? 0}</b></span>
    </span>
  );
}

function CompactTaskStatus({ task }: { task?: JiraTask }) {
  if (!task?.status) return null;
  return (
    <span title="Coluna atual da task" style={{ display: "inline-flex", marginLeft: 6, padding: "2px 5px", borderRadius: 99, background: "var(--surface-soft)", color: "var(--muted)", fontSize: 7, fontWeight: 800, letterSpacing: ".35px", textTransform: "uppercase", verticalAlign: "middle" }}>
      {task.status}
    </span>
  );
}

function CopyTaskKeyButton({ taskKey, inverted = false }: { taskKey: string; inverted?: boolean }) {
  const [copiedKey, setCopiedKey] = useState(false);
  async function copyKey() {
    await navigator.clipboard.writeText(taskKey);
    setCopiedKey(true);
    window.setTimeout(() => setCopiedKey(false), 1600);
  }
  return (
    <button
      type="button"
      onClick={copyKey}
      aria-label={`Copiar chave ${taskKey}`}
      title={copiedKey ? "Chave copiada" : `Copiar ${taskKey}`}
      style={{ width: 20, height: 20, display: "inline-grid", placeItems: "center", padding: 0, border: `1px solid ${inverted ? "rgba(255,255,255,.2)" : "var(--line)"}`, borderRadius: 6, background: inverted ? "rgba(255,255,255,.08)" : "var(--surface-soft)", color: copiedKey ? (inverted ? "var(--lime)" : "var(--green)") : "inherit", cursor: "pointer", verticalAlign: "middle" }}
    >
      {copiedKey ? <Check size={11} /> : <Copy size={11} />}
    </button>
  );
}

function FormattedDescription({ text }: { text?: string }) {
  if (!text?.trim()) return <p style={{ color: "var(--muted)", fontSize: 12 }}>Esta tarefa não possui descrição.</p>;
  const blocks = text.trim().split(/\n{2,}/);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, color: "var(--ink)", fontSize: 12, lineHeight: 1.7 }}>
      {blocks.map((block, index) => {
        const lines = block.split("\n");
        const heading = block.match(/^(#{1,6})\s+(.+)$/s);
        if (heading) {
          const level = heading[1].length;
          return <h3 key={index} style={{ margin: 0, font: `700 ${Math.max(13, 18 - level)}px/1.4 var(--font-display)`, color: "var(--ink)" }}>{heading[2]}</h3>;
        }
        if (block.startsWith("```") && block.endsWith("```")) {
          return <pre key={index} style={{ margin: 0, padding: 13, border: "1px solid var(--line)", borderRadius: 9, background: "var(--surface-soft)", font: "11px/1.6 ui-monospace,SFMono-Regular,Consolas,monospace", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{block.slice(3, -3).trim()}</pre>;
        }
        if (lines.every((line) => /^\s*•\s+/.test(line))) {
          return <ul key={index} style={{ margin: 0, paddingLeft: 20 }}>{lines.map((line, lineIndex) => <li key={lineIndex} style={{ marginBottom: 5 }}>{line.replace(/^\s*•\s+/, "")}</li>)}</ul>;
        }
        if (lines.every((line) => /^\s*\d+\.\s+/.test(line))) {
          return <ol key={index} style={{ margin: 0, paddingLeft: 22 }}>{lines.map((line, lineIndex) => <li key={lineIndex} style={{ marginBottom: 5 }}>{line.replace(/^\s*\d+\.\s+/, "")}</li>)}</ol>;
        }
        if (lines.every((line) => /^\s*>\s?/.test(line))) {
          return <blockquote key={index} style={{ margin: 0, padding: "10px 13px", borderLeft: "3px solid var(--green)", borderRadius: "0 8px 8px 0", background: "var(--surface-soft)", color: "var(--muted)" }}>{lines.map((line) => line.replace(/^\s*>\s?/, "")).join("\n")}</blockquote>;
        }
        return <p key={index} style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{block}</p>;
      })}
    </div>
  );
}

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function adfToHtml(node: any): string {
  if (!node || typeof node !== "object") return "";
  if (node.type === "text") {
    let html = escapeHtml(node.text ?? "");
    for (const mark of node.marks ?? []) {
      if (mark.type === "strong") html = `<strong>${html}</strong>`;
      if (mark.type === "em") html = `<em>${html}</em>`;
      if (mark.type === "underline") html = `<u>${html}</u>`;
    }
    return html;
  }
  if (node.type === "hardBreak") return "<br>";
  const content = (node.content ?? []).map(adfToHtml).join("");
  if (node.type === "doc") return content;
  if (node.type === "paragraph") return `<p>${content || "<br>"}</p>`;
  if (node.type === "heading") return `<h${Math.min(6, Math.max(1, node.attrs?.level ?? 2))}>${content}</h${Math.min(6, Math.max(1, node.attrs?.level ?? 2))}>`;
  if (node.type === "bulletList") return `<ul>${content}</ul>`;
  if (node.type === "orderedList") return `<ol>${content}</ol>`;
  if (node.type === "listItem") return `<li>${content}</li>`;
  if (node.type === "blockquote") return `<blockquote>${content}</blockquote>`;
  return content;
}

function htmlToAdf(html: string): { adf: JiraAdfDocument; text: string } {
  const root = document.createElement("div");
  root.innerHTML = html;
  const inline = (nodes: NodeListOf<ChildNode> | ChildNode[], marks: Array<{ type: string }> = []): any[] =>
    Array.from(nodes).flatMap((node) => {
      if (node.nodeType === Node.TEXT_NODE) return node.textContent ? [{ type: "text", text: node.textContent, ...(marks.length ? { marks } : {}) }] : [];
      if (!(node instanceof HTMLElement)) return [];
      if (node.tagName === "BR") return [{ type: "hardBreak" }];
      const mark = node.matches("B,STRONG") ? "strong" : node.matches("I,EM") ? "em" : node.matches("U") ? "underline" : null;
      return inline(Array.from(node.childNodes), mark ? [...marks, { type: mark }] : marks);
    });
  const blocks = (nodes: ChildNode[]): any[] => nodes.flatMap((node) => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent?.trim() ? [{ type: "paragraph", content: inline([node]) }] : [];
    if (!(node instanceof HTMLElement)) return [];
    if (node.matches("UL,OL")) return [{
      type: node.tagName === "UL" ? "bulletList" : "orderedList",
      content: Array.from(node.children).filter((item) => item.tagName === "LI").map((item) => ({
        type: "listItem",
        content: blocks(Array.from(item.childNodes)).length ? blocks(Array.from(item.childNodes)) : [{ type: "paragraph", content: inline(Array.from(item.childNodes)) }]
      }))
    }];
    if (node.matches("H1,H2,H3,H4,H5,H6")) return [{ type: "heading", attrs: { level: Number(node.tagName[1]) }, content: inline(Array.from(node.childNodes)) }];
    if (node.tagName === "BLOCKQUOTE") return [{ type: "blockquote", content: blocks(Array.from(node.childNodes)) }];
    return [{ type: "paragraph", content: inline(Array.from(node.childNodes)) }];
  });
  const content = blocks(Array.from(root.childNodes));
  return {
    adf: { type: "doc", version: 1, content: content.length ? content : [{ type: "paragraph", content: [] }] },
    text: root.innerText.replace(/\n{3,}/g, "\n\n").trim()
  };
}

function FormattedImplementation({ task }: { task: JiraTask }) {
  if (!task.implementation?.trim()) return <p style={{ color: "var(--muted)", fontSize: 12 }}>Nenhuma implementação informada.</p>;
  if (!task.implementationAdf) return <FormattedDescription text={task.implementation} />;
  return <div className="adf-content" dangerouslySetInnerHTML={{ __html: adfToHtml(task.implementationAdf) }} />;
}

function WorkTimeline({ activities, schedule, now, onOpenTask }: { activities: JiraWorkActivity[]; schedule: WorkWindow[]; now: number; onOpenTask: (taskId: string) => void }) {
  const [open, setOpen] = useState(false);
  const [dateKey, setDateKey] = useState(() => localDateKey());
  const [highlightedTaskId, setHighlightedTaskId] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });
  const dayStart = new Date(`${dateKey}T00:00:00`).getTime();
  const dayEnd = new Date(`${dateKey}T23:59:59.999`).getTime();
  const scheduleStart = schedule[0]?.[0] ?? 9 * 60;
  const scheduleEnd = schedule.at(-1)?.[1] ?? 18 * 60;
  const rangeMinutes = Math.max(1, scheduleEnd - scheduleStart);
  const minutePosition = (timestamp: number) => {
    const date = new Date(timestamp);
    const minute = date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
    return Math.max(0, Math.min(100, ((minute - scheduleStart) / rangeMinutes) * 100));
  };
  const rows = activities.flatMap(({ task, intervals }) => {
    const dayIntervals = intervals
      .map((interval) => ({ start: Math.max(interval.start, dayStart), end: Math.min(interval.end ?? now, dayEnd) }))
      .filter((interval) => interval.end > interval.start && workSecondsBetween(interval.start, interval.end, schedule) > 0);
    const workedSeconds = dayIntervals.reduce(
      (total, interval) => total + workSecondsBetween(interval.start, interval.end, schedule),
      0
    );
    return workedSeconds > 120 ? [{ task, intervals: dayIntervals }] : [];
  });
  const ticks = Array.from({ length: Math.max(2, Math.floor(rangeMinutes / 60) + 1) }, (_, index) => {
    const minute = Math.min(scheduleEnd, scheduleStart + index * 60);
    return { minute, left: ((minute - scheduleStart) / rangeMinutes) * 100 };
  });
  const selectedIsToday = dateKey === localDateKey();
  const selectedDate = new Date(`${dateKey}T12:00:00`);
  const todayKey = localDateKey();
  const today = new Date();
  const firstCalendarDay = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
  const calendarDays = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(firstCalendarDay);
    date.setDate(index - firstCalendarDay.getDay() + 1);
    return date;
  });
  const laneEnds: number[] = [];
  const timelineItems = rows
    .flatMap(({ task, intervals }) => intervals.map((interval) => ({ task, interval })))
    .sort((a, b) => a.interval.start - b.interval.start)
    .map((item) => {
      let lane = laneEnds.findIndex((end) => end <= item.interval.start);
      if (lane < 0) {
        lane = laneEnds.length;
        laneEnds.push(item.interval.end);
      } else {
        laneEnds[lane] = item.interval.end;
      }
      return { ...item, lane };
    });
  const highlightedRow = rows.find(({ task }) => task.id === highlightedTaskId) ?? rows[0];
  const highlightedActivity = highlightedRow
    ? activities.find(({ task }) => task.id === highlightedRow.task.id)
    : undefined;
  const highlightedDaySeconds = highlightedRow?.intervals.reduce(
    (total, interval) => total + workSecondsBetween(interval.start, interval.end, schedule),
    0
  ) ?? 0;
  const highlightedTotalSeconds = highlightedActivity?.intervals.reduce(
    (total, interval) => total + workSecondsBetween(interval.start, interval.end ?? now, schedule),
    0
  ) ?? 0;

  return (
    <div className="work-timeline">
      <button type="button" className="timeline-toggle" onClick={() => setOpen((current) => !current)} aria-expanded={open}>
        <Clock3 size={15} /> {open ? "Ocultar timeline" : "Ver timeline"} <ChevronRight size={14} className={open ? "timeline-chevron-open" : ""} />
      </button>
      {open && <section className="timeline-panel" aria-label="Timeline do horário de trabalho">
        <header>
          <div><small>TIMELINE DO EXPEDIENTE</small><strong>{selectedIsToday ? "Hoje em tempo real" : "Histórico do dia"}</strong></div>
          <div className="timeline-calendar">
            <button type="button" className="timeline-date-button" onClick={() => { setCalendarMonth(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1)); setCalendarOpen((current) => !current); }} aria-expanded={calendarOpen}>
              <CalendarDays size={14} />
              <span>{new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).format(selectedDate).replace(".", "")}</span>
              <ChevronRight size={12} className={calendarOpen ? "calendar-chevron-open" : ""} />
            </button>
            {calendarOpen && <div className="timeline-calendar-popover">
              <div className="calendar-month-head">
                <button type="button" onClick={() => setCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))} aria-label="Mês anterior"><ChevronLeft size={14} /></button>
                <strong>{new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(calendarMonth)}</strong>
                <button type="button" onClick={() => setCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))} disabled={calendarMonth.getFullYear() === today.getFullYear() && calendarMonth.getMonth() >= today.getMonth()} aria-label="Próximo mês"><ChevronRight size={14} /></button>
              </div>
              <div className="calendar-weekdays">{["D", "S", "T", "Q", "Q", "S", "S"].map((day, index) => <span key={`${day}-${index}`}>{day}</span>)}</div>
              <div className="calendar-grid">
                {calendarDays.map((date) => {
                  const key = localDateKey(date);
                  const outsideMonth = date.getMonth() !== calendarMonth.getMonth();
                  const future = key > todayKey;
                  const weekend = date.getDay() === 0 || date.getDay() === 6;
                  return <button
                    type="button"
                    key={key}
                    className={`${outsideMonth ? "outside-month " : ""}${weekend ? "calendar-weekend " : ""}${key === todayKey ? "calendar-today " : ""}${key === dateKey ? "calendar-selected" : ""}`}
                    disabled={future || weekend}
                    onClick={() => { setDateKey(key); setCalendarOpen(false); }}
                    aria-label={new Intl.DateTimeFormat("pt-BR", { dateStyle: "full" }).format(date)}
                  >{date.getDate()}</button>;
                })}
              </div>
              <button type="button" className="calendar-today-button" onClick={() => { setDateKey(todayKey); setCalendarMonth(new Date(today.getFullYear(), today.getMonth(), 1)); setCalendarOpen(false); }}>Ir para hoje</button>
            </div>}
          </div>
        </header>
        <div className="timeline-axis timeline-axis-single">
          {ticks.map((tick) => <span key={tick.minute} style={{ left: `${tick.left}%` }}>{String(Math.floor(tick.minute / 60)).padStart(2, "0")}:00</span>)}
        </div>
        {rows.length ? <div className="timeline-single-track" style={{ height: `${Math.max(1, laneEnds.length) * 55 + 7}px` }}>
          {schedule.slice(0, -1).map((window, index) => <i className="timeline-break" key={`${window[1]}-${index}`} style={{ left: `${((window[1] - scheduleStart) / rangeMinutes) * 100}%`, width: `${((schedule[index + 1][0] - window[1]) / rangeMinutes) * 100}%` }} />)}
          {timelineItems.map(({ task, interval, lane }, index) => {
            const startLabel = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(interval.start);
            const endLabel = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(interval.end);
            return <button
              type="button"
              className={`timeline-task-card timeline-color-${task.key.split("").reduce((sum, character) => sum + character.charCodeAt(0), 0) % 5}`}
              key={`${task.id}-${interval.start}-${index}`}
              onClick={() => onOpenTask(task.id)}
              onMouseEnter={() => setHighlightedTaskId(task.id)}
              onFocus={() => setHighlightedTaskId(task.id)}
              title={`${task.key} · ${task.title} · ${startLabel}–${endLabel}`}
              style={{ top: `${7 + lane * 55}px`, left: `${minutePosition(interval.start)}%`, width: `${Math.max(2, minutePosition(interval.end) - minutePosition(interval.start))}%` }}
            >
              <b>{task.key}</b>
              <span>{task.title}</span>
              <small>{startLabel}–{endLabel}</small>
            </button>;
          })}
          {selectedIsToday && now >= dayStart && now <= dayEnd && <i className="timeline-now" style={{ left: `${minutePosition(now)}%` }}><span>Agora</span></i>}
        </div> : <p className="timeline-empty">Nenhuma atividade registrada neste dia.</p>}
        {highlightedRow && <aside className="timeline-task-summary">
          <div className="timeline-summary-title">
            <span>RESUMO DA TASK</span>
            <button type="button" onClick={() => onOpenTask(highlightedRow.task.id)}>
              <b>{highlightedRow.task.key}</b>
              <small>{highlightedRow.task.title}</small>
            </button>
          </div>
          <div className="timeline-summary-metrics">
            <div><span>Trabalhado no dia</span><strong>{formatDuration(highlightedDaySeconds).slice(0, 5)}</strong></div>
            <div><span>Total calculado</span><strong>{formatDuration(highlightedTotalSeconds).slice(0, 5)}</strong></div>
            <div><span>Tempo estimado</span><strong>{highlightedRow.task.originalEstimate || "Não informado"}</strong></div>
            <div><span>Registrado no Jira</span><strong>{highlightedRow.task.timeSpent || "00:00"}</strong></div>
            <div><span>Status atual</span><strong>{highlightedRow.task.status || "Sem status"}</strong></div>
          </div>
        </aside>}
      </section>}
    </div>
  );
}

function SummaryWidget({ title, subtitle, entries, testTaskIds, inProgressTaskIds, taskById, onOpenTask, onOpenTestedTask, accent }: { title: string; subtitle: string; entries: TimeEntry[]; testTaskIds: Set<string>; inProgressTaskIds: Set<string>; taskById: Map<string, JiraTask>; onOpenTask: (taskId: string) => void; onOpenTestedTask: (parentKey: string) => void; accent?: boolean }) {
  const [testModalOpen, setTestModalOpen] = useState(false);
  const positiveEntries = entries.filter((entry) => entry.seconds > 120);
  const total = positiveEntries.reduce((sum, item) => sum + item.seconds, 0);
  const testEntries = positiveEntries.filter((entry) => testTaskIds.has(entry.taskId));
  const regularEntries = positiveEntries.filter((entry) => !testTaskIds.has(entry.taskId));
  const taskCount = new Set(regularEntries.map((entry) => entry.taskId)).size;
  const testTaskCount = new Set(testEntries.map((entry) => entry.taskId)).size;
  const testTime = testEntries.reduce((sum, entry) => sum + entry.seconds, 0);
  return (
    <section className={`summary-card ${accent ? "accent-card" : ""}`}>
      <div className="summary-head">
        <div className="summary-icon">{accent ? <CircleDot size={18} /> : <Clock3 size={18} />}</div>
        <div><h3>{title} <span style={{ display: "inline-block", marginLeft: 5, padding: "2px 6px", borderRadius: 99, background: "var(--surface-soft)", color: "var(--muted)", fontFamily: "var(--font-body)", fontSize: 8, fontWeight: 700, verticalAlign: 1 }}>{taskCount} {taskCount === 1 ? "task" : "tasks"}</span></h3><p>{subtitle}</p></div>
        <strong>{formatDuration(total).slice(0, 5)}</strong>
      </div>
      <button type="button" onClick={() => testTaskCount > 0 && setTestModalOpen(true)} disabled={testTaskCount === 0} style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, marginTop: 14, padding: "9px 10px", border: 0, borderRadius: 9, background: "var(--surface-soft)", color: "var(--muted)", textAlign: "left", cursor: testTaskCount > 0 ? "pointer" : "default", opacity: testTaskCount > 0 ? 1 : .7 }}>
        <FlaskConical size={14} style={{ color: "var(--green)", flexShrink: 0 }} />
        <span style={{ fontSize: 9, flex: 1 }}><b style={{ color: "var(--ink)" }}>Testes realizados</b> · {testTaskCount} {testTaskCount === 1 ? "task" : "tasks"}</span>
        <time style={{ fontSize: 10, fontWeight: 800, color: "var(--green)", fontVariantNumeric: "tabular-nums" }}>{formatDuration(testTime).slice(0, 5)}</time>
      </button>
      <div className="summary-list">
        {regularEntries.length ? regularEntries.map((entry) => (
          <button type="button" className="summary-row" key={`${entry.taskId}-${entry.date}`} onClick={() => onOpenTask(entry.taskId)} aria-label={`Ver detalhes de ${entry.key}`} style={{ width: "100%", border: 0, background: "transparent", color: "inherit", textAlign: "left", cursor: "pointer" }}>
            <span className={`task-dot ${accent && inProgressTaskIds.has(entry.taskId) ? "live-task-dot" : ""}`} title={accent && inProgressTaskIds.has(entry.taskId) ? "Task em andamento agora" : undefined} /><div><b style={{ color: "var(--green)", fontSize: 9 }}>{entry.key}</b><CompactRejectionMetrics task={taskById.get(entry.taskId)} /><CompactTaskStatus task={taskById.get(entry.taskId)} /><p style={{ whiteSpace: "normal", overflow: "visible", textOverflow: "clip", maxWidth: "none", lineHeight: 1.35, overflowWrap: "anywhere" }}>{entry.title}</p></div><time style={{ alignSelf: "start", marginTop: 8 }}>{formatDuration(entry.seconds).slice(0, 5)}</time>
          </button>
        )) : <p className="empty-small">{testTaskCount > 0 ? "Nenhuma outra task neste dia." : "Nenhum registro neste dia."}</p>}
      </div>
      {testModalOpen && <div className="modal-backdrop" onMouseDown={() => setTestModalOpen(false)}>
        <section className="modal" onMouseDown={(event) => event.stopPropagation()} style={{ width: "min(620px, 100%)" }}>
          <div className="modal-head">
            <div className="modal-icon"><FlaskConical size={20} /></div>
            <div><p className="eyebrow">{title.toUpperCase()}</p><h2>Testes realizados</h2></div>
            <button onClick={() => setTestModalOpen(false)} aria-label="Fechar">×</button>
          </div>
          <p className="modal-intro">{testTaskCount} {testTaskCount === 1 ? "task de teste" : "tasks de teste"} · {formatDuration(testTime)} no total</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 16 }}>
            {testEntries.map((entry) => {
              const testTask = taskById.get(entry.taskId);
              return <div key={`${entry.taskId}-${entry.date}`} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 12, padding: "13px 14px", border: "1px solid var(--line)", borderRadius: 10, background: "var(--surface-soft)", color: "var(--ink)" }}>
                <button type="button" onClick={() => onOpenTask(entry.taskId)} style={{ minWidth: 0, padding: 0, border: 0, background: "transparent", color: "inherit", textAlign: "left", cursor: "pointer" }}>
                  <b style={{ color: "var(--green)", fontSize: 10, fontWeight: 800 }}>{entry.key}</b><CompactRejectionMetrics task={testTask} /><CompactTaskStatus task={testTask} />
                  <p style={{ margin: "4px 0 0", color: "var(--ink)", fontSize: 12, lineHeight: 1.4 }}>{entry.title}</p>
                  {testTask?.parentTask && <p style={{ margin: "5px 0 0", color: "var(--muted)", fontSize: 10, lineHeight: 1.4 }}><b style={{ color: "var(--green)" }}>Task testada:</b> {testTask.parentTask.title}{testTask.parentTask.assignee && ` (${testTask.parentTask.assignee})`}</p>}
                </button>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", justifyContent: "space-between", gap: 9 }}>
                  <time style={{ fontSize: 12, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{formatDuration(entry.seconds)}</time>
                  {testTask?.parentTask && <button type="button" onClick={() => onOpenTestedTask(testTask.parentTask!.key)} title={`Abrir ${testTask.parentTask.key}`} style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "6px 8px", border: "1px solid var(--line)", borderRadius: 7, background: "var(--surface)", color: "var(--green)", fontSize: 9, fontWeight: 800, whiteSpace: "nowrap", cursor: "pointer" }}><ExternalLink size={11} /> Task testada</button>}
                </div>
              </div>;
            })}
          </div>
        </section>
      </div>}
    </section>
  );
}

function TaskStatusWidget({ overview, onOpenTask }: { overview: TaskStatusOverview; onOpenTask: (task: JiraTask) => void }) {
  const [selectedGroup, setSelectedGroup] = useState<keyof TaskStatusOverview | null>(null);
  const groups: Array<{ key: keyof TaskStatusOverview; label: string; icon: React.ReactNode; color: string }> = [
    { key: "blocked", label: "Impedimentos", icon: <AlertTriangle size={15} />, color: "#df6f62" },
    { key: "review", label: "Revisão de PR", icon: <GitPullRequest size={15} />, color: "#e3a94b" },
    { key: "testing", label: "Para testes", icon: <FlaskConical size={15} />, color: "#5b8def" },
    { key: "done", label: "Done", icon: <Check size={15} />, color: "#56a675" }
  ];
  const selected = groups.find((group) => group.key === selectedGroup);
  return (
    <>
      <section className="summary-card">
        <div style={{ marginBottom: 13 }}>
          <p className="eyebrow">VISÃO RÁPIDA</p>
          <h3 style={{ margin: 0, font: "700 14px var(--font-display)" }}>Suas tasks em</h3>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {groups.map((group) => (
            <button key={group.key} type="button" onClick={() => setSelectedGroup(group.key)} style={{ minWidth: 0, padding: "11px 10px", border: "1px solid var(--line)", borderRadius: 10, background: "var(--surface-soft)", color: "var(--ink)", textAlign: "left", cursor: "pointer" }}>
              <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 7 }}>
                <span style={{ color: group.color, display: "grid", placeItems: "center" }}>{group.icon}</span>
                <strong style={{ color: group.color, font: "800 18px var(--font-display)" }}>{overview[group.key].length}</strong>
              </span>
              <span style={{ display: "block", marginTop: 7, color: "var(--muted)", fontSize: 9, fontWeight: 800, lineHeight: 1.25 }}>{group.label}</span>
            </button>
          ))}
        </div>
      </section>
      {selected && <div className="modal-backdrop" onMouseDown={() => setSelectedGroup(null)}>
        <section className="modal" onMouseDown={(event) => event.stopPropagation()} style={{ width: "min(650px, 100%)" }}>
          <div className="modal-head">
            <div className="modal-icon" style={{ color: selected.color }}>{selected.icon}</div>
            <div><p className="eyebrow">SUAS TASKS EM</p><h2>{selected.label}</h2></div>
            <button onClick={() => setSelectedGroup(null)} aria-label="Fechar">×</button>
          </div>
          <p className="modal-intro">{overview[selected.key].length} {overview[selected.key].length === 1 ? "task encontrada" : "tasks encontradas"}</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 16 }}>
            {overview[selected.key].length ? overview[selected.key].map((task) => (
              <button key={task.id} type="button" onClick={() => { setSelectedGroup(null); onOpenTask(task); }} style={{ width: "100%", padding: "12px 13px", border: "1px solid var(--line)", borderRadius: 10, background: "var(--surface-soft)", color: "inherit", textAlign: "left", cursor: "pointer" }}>
                <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <b style={{ color: "var(--green)", fontSize: 10 }}>{task.key}</b>
                  <small style={{ color: "var(--muted)", fontSize: 8, fontWeight: 800, textTransform: "uppercase" }}>{task.priority}</small>
                </span>
                <span style={{ display: "block", marginTop: 5, fontSize: 11, fontWeight: 700, lineHeight: 1.4 }}>{task.title}</span>
              </button>
            )) : <p className="empty-small">Nenhuma task neste status.</p>}
          </div>
        </section>
      </div>}
    </>
  );
}

export default function Dashboard() {
  const [tasks, setTasks] = useState<JiraTask[]>([]);
  const [inProgressTasks, setInProgressTasks] = useState<InProgressTask[]>([]);
  const [testingTasks, setTestingTasks] = useState<JiraTask[]>([]);
  const [testingTotalCount, setTestingTotalCount] = useState(0);
  const [testingMyCount, setTestingMyCount] = useState(0);
  const [statusOverview, setStatusOverview] = useState<TaskStatusOverview>({ blocked: [], review: [], testing: [], done: [] });
  const [workActivity, setWorkActivity] = useState<JiraWorkActivity[]>([]);
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [active, setActive] = useState<ActiveTimer | null>(null);
  const [now, setNow] = useState(0);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState<string | null>(null);
  const [stopping, setStopping] = useState<string | null>(null);
  const [finishing, setFinishing] = useState<string | null>(null);
  const [finishConfirmation, setFinishConfirmation] = useState<InProgressTask | null>(null);
  const [finishEstimate, setFinishEstimate] = useState("");
  const [finishTimeSpent, setFinishTimeSpent] = useState("");
  const [estimateTask, setEstimateTask] = useState<InProgressTask | null>(null);
  const [estimateDraft, setEstimateDraft] = useState("");
  const [savingEstimate, setSavingEstimate] = useState(false);
  const [error, setError] = useState("");
  const [successToast, setSuccessToast] = useState<{ id: number; message: string; title?: string } | null>(null);
  const [demo, setDemo] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);
  const [generatedPrompt, setGeneratedPrompt] = useState("");
  const [promptTask, setPromptTask] = useState<JiraTask | null>(null);
  const [generatingPrompt, setGeneratingPrompt] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedCommentId, setCopiedCommentId] = useState<string | null>(null);
  const [likingCommentId, setLikingCommentId] = useState<string | null>(null);
  const [replyingToCommentId, setReplyingToCommentId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [implementationDraft, setImplementationDraft] = useState("");
  const [implementationHtml, setImplementationHtml] = useState("");
  const [savingImplementation, setSavingImplementation] = useState(false);
  const [bugClassificationId, setBugClassificationId] = useState("");
  const [bugClassificationOptions, setBugClassificationOptions] = useState<Array<{ id: string; value: string }>>([]);
  const [loadingBugClassifications, setLoadingBugClassifications] = useState(false);
  const [bugClassificationError, setBugClassificationError] = useState("");
  const [causedByQuery, setCausedByQuery] = useState("");
  const [causedByResults, setCausedByResults] = useState<Array<{ key: string; title: string; status?: string; type?: string }>>([]);
  const [selectedCausedByTask, setSelectedCausedByTask] = useState<{ key: string; title: string; status?: string } | null>(null);
  const [searchingCausedBy, setSearchingCausedBy] = useState(false);
  const [taskModal, setTaskModal] = useState<TaskModal | null>(null);
  const [previousTaskModal, setPreviousTaskModal] = useState<TaskModal | null>(null);
  const [taskBranches, setTaskBranches] = useState<Array<{ name: string; url?: string; updatedAt?: string }>>([]);
  const [branchesByTaskKey, setBranchesByTaskKey] = useState<Record<string, Array<{ name: string; url?: string; updatedAt?: string }>>>({});
  const [activeProjectBranch, setActiveProjectBranch] = useState("");
  const [loadingTaskBranches, setLoadingTaskBranches] = useState(false);
  const [activatingBranch, setActivatingBranch] = useState<string | null>(null);
  const [branchResult, setBranchResult] = useState("");
  const [proposedBranch, setProposedBranch] = useState<{ task: JiraTask; name: string } | null>(null);
  const [generatingBranchName, setGeneratingBranchName] = useState(false);
  const [creatingBranch, setCreatingBranch] = useState(false);
  const [attachmentPreview, setAttachmentPreview] = useState<JiraAttachment | null>(null);
  const [attachmentText, setAttachmentText] = useState("");
  const [attachmentError, setAttachmentError] = useState("");
  const [copyingImage, setCopyingImage] = useState(false);
  const [imageCopied, setImageCopied] = useState(false);
  const [darkTheme, setDarkTheme] = useState(false);
  const [workSchedule, setWorkSchedule] = useState<WorkWindow[]>(DEFAULT_WORK_SCHEDULE);
  const [jiraBaseUrl, setJiraBaseUrl] = useState("");
  const [topbarSearch, setTopbarSearch] = useState("");
  const [searchingTopbar, setSearchingTopbar] = useState(false);
  const [newTaskAlert, setNewTaskAlert] = useState<JiraTask[]>([]);
  const [soundAlertsEnabled, setSoundAlertsEnabled] = useState(true);
  const [waterMl, setWaterMl] = useState(0);
  const [alarmTarget, setAlarmTarget] = useState<number | null>(null);
  const [alarmTime, setAlarmTime] = useState("");
  const [alarmOpen, setAlarmOpen] = useState(false);
  const [alarmRinging, setAlarmRinging] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const todoKeysRef = useRef<Set<string> | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const implementationEditorRef = useRef<HTMLDivElement | null>(null);
  const alertIntervalRef = useRef<number | null>(null);
  const alarmIntervalRef = useRef<number | null>(null);

  function notifySuccess(message: string, title?: string) {
    setSuccessToast({ id: Date.now(), message, title });
  }

  async function copyTaskTitle(task: JiraTask) {
    try {
      await navigator.clipboard.writeText(task.title);
      notifySuccess(`O título de ${task.key} foi copiado para a área de transferência.`, "Título copiado");
    } catch {
      setError("Não foi possível copiar o título da task.");
    }
  }

  const playNewTaskAlert = useCallback(() => {
    try {
      const AudioContextClass = window.AudioContext;
      const context = audioContextRef.current ?? new AudioContextClass();
      audioContextRef.current = context;
      if (context.state === "suspended") void context.resume();
      const start = context.currentTime;
      [0, 0.18].forEach((offset, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.value = index === 0 ? 740 : 988;
        gain.gain.setValueAtTime(0.0001, start + offset);
        gain.gain.exponentialRampToValueAtTime(0.16, start + offset + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.14);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(start + offset);
        oscillator.stop(start + offset + 0.15);
      });
    } catch {
      // Alguns navegadores bloqueiam áudio antes da primeira interação.
    }
  }, []);

  const startNewTaskAlert = useCallback((newTasks: JiraTask[]) => {
    setNewTaskAlert((current) => {
      const byKey = new Map([...current, ...newTasks].map((task) => [task.key, task]));
      return [...byKey.values()];
    });
    playNewTaskAlert();
    if (alertIntervalRef.current === null) {
      alertIntervalRef.current = window.setInterval(playNewTaskAlert, 1_500);
    }
  }, [playNewTaskAlert]);

  const confirmNewTaskAlert = useCallback(() => {
    if (alertIntervalRef.current !== null) {
      window.clearInterval(alertIntervalRef.current);
      alertIntervalRef.current = null;
    }
    setNewTaskAlert([]);
  }, []);

  const playAlarmSound = useCallback(() => {
    try {
      const context = audioContextRef.current ?? new window.AudioContext();
      audioContextRef.current = context;
      if (context.state === "suspended") void context.resume();
      const start = context.currentTime;
      [0, .16, .32].forEach((offset, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "square";
        oscillator.frequency.value = index === 1 ? 440 : 330;
        gain.gain.setValueAtTime(.0001, start + offset);
        gain.gain.exponentialRampToValueAtTime(.11, start + offset + .02);
        gain.gain.exponentialRampToValueAtTime(.0001, start + offset + .13);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(start + offset);
        oscillator.stop(start + offset + .14);
      });
    } catch { /* o navegador pode exigir uma interação antes de liberar áudio */ }
  }, []);

  const triggerAlarm = useCallback(() => {
    setAlarmRinging(true);
    setAlarmOpen(false);
    setAlarmTarget(null);
    localStorage.removeItem(STORAGE_ALARM);
    playAlarmSound();
    if (alarmIntervalRef.current === null) alarmIntervalRef.current = window.setInterval(playAlarmSound, 1_600);
  }, [playAlarmSound]);

  const confirmAlarm = useCallback(() => {
    if (alarmIntervalRef.current !== null) window.clearInterval(alarmIntervalRef.current);
    alarmIntervalRef.current = null;
    setAlarmRinging(false);
  }, []);

  function scheduleAlarm(target: number) {
    setAlarmTarget(target);
    setAlarmRinging(false);
    setAlarmOpen(false);
    localStorage.setItem(STORAGE_ALARM, String(target));
    notifySuccess(`Despertador programado para ${new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(target)}.`, "Despertador ativado");
  }

  function scheduleAlarmAtTime() {
    if (!alarmTime) return;
    const [hours, minutes] = alarmTime.split(":").map(Number);
    const target = new Date();
    target.setHours(hours, minutes, 0, 0);
    if (target.getTime() <= Date.now()) target.setDate(target.getDate() + 1);
    scheduleAlarm(target.getTime());
  }

  function cancelAlarm() {
    setAlarmTarget(null);
    localStorage.removeItem(STORAGE_ALARM);
    notifySuccess("O despertador foi cancelado.");
  }

  const toggleSoundAlerts = useCallback(() => {
    const next = !soundAlertsEnabled;
    localStorage.setItem(STORAGE_SOUND_ALERTS, String(next));
    if (!next) {
      if (alertIntervalRef.current !== null) {
        window.clearInterval(alertIntervalRef.current);
        alertIntervalRef.current = null;
      }
      setNewTaskAlert([]);
    }
    setSoundAlertsEnabled(next);
  }, [soundAlertsEnabled]);

  const openTaskModal = useCallback((modal: TaskModal) => {
    setPreviousTaskModal(null);
    setTaskModal(modal);
  }, []);

  function openNestedTaskModal(modal: TaskModal) {
    setPreviousTaskModal(taskModal);
    setTaskModal(modal);
  }

  function closeTaskModal() {
    if (previousTaskModal) {
      setTaskModal(previousTaskModal);
      setPreviousTaskModal(null);
    } else {
      setTaskModal(null);
    }
  }

  async function activateTaskBranch(task: JiraTask, branch: string) {
    setActivatingBranch(branch);
    setBranchResult("");
    setError("");
    try {
      const response = await fetch(`/api/tasks/${encodeURIComponent(task.key)}/activate-branch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branch })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      const message = result.changed
        ? `Branch alterada de ${result.previousBranch || "HEAD destacado"} para ${result.branch}.`
        : `A branch ${result.branch} já estava ativa.`;
      setBranchResult(message);
      setActiveProjectBranch(result.branch);
      notifySuccess(message, "Branch ativada");
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Não foi possível ativar a branch.";
      setBranchResult(message);
      setError(message);
    } finally {
      setActivatingBranch(null);
    }
  }

  async function prepareTaskBranch(task: JiraTask) {
    setGeneratingBranchName(true);
    setError("");
    try {
      const response = await fetch(`/api/tasks/${encodeURIComponent(task.key)}/branch-name`, { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setProposedBranch({ task, name: result.branch });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível gerar o nome da branch.");
    } finally {
      setGeneratingBranchName(false);
    }
  }

  async function confirmCreateTaskBranch() {
    if (!proposedBranch) return;
    setCreatingBranch(true);
    setError("");
    try {
      const response = await fetch(`/api/tasks/${encodeURIComponent(proposedBranch.task.key)}/create-branch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branch: proposedBranch.name })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      const message = `Master atualizada e branch ${result.branch} criada e ativada.`;
      setTaskBranches([{ name: result.branch }]);
      setBranchesByTaskKey((current) => ({ ...current, [proposedBranch.task.key]: [{ name: result.branch }] }));
      setActiveProjectBranch(result.branch);
      setBranchResult(message);
      setProposedBranch(null);
      notifySuccess(message, "Branch criada");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível criar a branch.");
    } finally {
      setCreatingBranch(false);
    }
  }

  function openImplementationModal(task: JiraTask, nested = false) {
    setImplementationDraft(task.implementation ?? "");
    setImplementationHtml(task.implementationAdf
      ? adfToHtml(task.implementationAdf)
      : (task.implementation ?? "").split(/\n{2,}/).map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`).join(""));
    setCausedByQuery("");
    setCausedByResults([]);
    setSelectedCausedByTask(null);
    setSearchingCausedBy(false);
    const modal: TaskModal = { kind: "implementation", task };
    if (nested) openNestedTaskModal(modal);
    else openTaskModal(modal);
    if (task.canEditImplementation) loadBugClassifications(task);
  }

  function loadBugClassifications(task: JiraTask) {
    setBugClassificationId(task.bugClassification?.id ?? "");
    setBugClassificationOptions(task.bugClassification ? [task.bugClassification] : []);
    setBugClassificationError("");
    setLoadingBugClassifications(true);
    fetch(`/api/tasks/${encodeURIComponent(task.key)}/implementation`)
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        setBugClassificationOptions(result.options ?? []);
      })
      .catch((reason) => setBugClassificationError(reason instanceof Error ? reason.message : "Não foi possível carregar as classificações."))
      .finally(() => setLoadingBugClassifications(false));
  }

  const load = useCallback(async (options: { silent?: boolean; background?: boolean } = {}) => {
    if (!options.background) setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/tasks");
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      const nextTasks = (data.tasks ?? []) as JiraTask[];
      const nextKeys = new Set(nextTasks.map((task) => task.key));
      const previousKeys = todoKeysRef.current;
      const newTasks = previousKeys ? nextTasks.filter((task) => !previousKeys.has(task.key)) : [];
      if (soundAlertsEnabled && !options.silent && newTasks.length > 0) startNewTaskAlert(newTasks);
      todoKeysRef.current = nextKeys;
      setTasks(nextTasks);
      setInProgressTasks(data.inProgressTasks ?? []);
      setTestingTasks(data.testingTasks ?? []);
      setTestingTotalCount(data.testingTotalCount ?? 0);
      setTestingMyCount(data.testingMyCount ?? 0);
      setStatusOverview(data.statusOverview ?? { blocked: [], review: [], testing: [], done: [] });
      setWorkActivity(data.workActivity ?? []);
      setDemo(data.demo);
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar as tarefas."); }
    finally { if (!options.background) setLoading(false); }
  }, [soundAlertsEnabled, startNewTaskAlert]);

  useEffect(() => {
    // Hidrata fontes externas (API e localStorage) somente após o mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    try {
      setEntries(JSON.parse(localStorage.getItem(STORAGE_ENTRIES) || "[]"));
      setActive(JSON.parse(localStorage.getItem(STORAGE_ACTIVE) || "null"));
      setSoundAlertsEnabled(localStorage.getItem(STORAGE_SOUND_ALERTS) !== "false");
      setNotes(localStorage.getItem(STORAGE_NOTES) || "");
      const storedAlarm = Number(localStorage.getItem(STORAGE_ALARM));
      if (Number.isFinite(storedAlarm) && storedAlarm > 0) setAlarmTarget(storedAlarm);
      const storedWaterValue = localStorage.getItem(STORAGE_WATER);
      if (storedWaterValue) {
        const storedWater = JSON.parse(storedWaterValue);
        const waterForToday = typeof storedWater === "number"
          ? storedWater
          : storedWater.date === localDateKey() ? Number(storedWater.ml) : 0;
        const validWater = Number.isFinite(waterForToday) && waterForToday > 0 ? waterForToday : 0;
        setWaterMl(validWater);
        localStorage.setItem(STORAGE_WATER, JSON.stringify({ date: localDateKey(), ml: validWater }));
      }
      // O script do layout já aplicou o tema antes da primeira pintura.
      setDarkTheme(document.documentElement.dataset.theme === "dark");
    } catch { /* ignora armazenamento inválido */ }
  }, [load]);

  useEffect(() => {
    const interval = window.setInterval(() => void load({ background: true }), 60_000);
    return () => window.clearInterval(interval);
  }, [load]);

  useEffect(() => {
    let midnightTimer: number;

    const scheduleReset = () => {
      const currentTime = new Date();
      const nextMidnight = new Date(currentTime.getFullYear(), currentTime.getMonth(), currentTime.getDate() + 1);
      midnightTimer = window.setTimeout(() => {
        setWaterMl(0);
        localStorage.setItem(STORAGE_WATER, JSON.stringify({ date: localDateKey(), ml: 0 }));
        scheduleReset();
      }, nextMidnight.getTime() - currentTime.getTime() + 100);
    };

    scheduleReset();
    return () => window.clearTimeout(midnightTimer);
  }, []);

  useEffect(() => {
    if (!notesOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNotesOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [notesOpen]);

  useEffect(() => {
    const unlockAudio = () => {
      try {
        audioContextRef.current ??= new window.AudioContext();
        if (audioContextRef.current.state === "suspended") void audioContextRef.current.resume();
      } catch {
        // Mantém o dashboard funcional em navegadores sem Web Audio.
      }
    };
    window.addEventListener("pointerdown", unlockAudio, { once: true });
    window.addEventListener("keydown", unlockAudio, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
    };
  }, []);

  useEffect(() => () => {
    if (alertIntervalRef.current !== null) window.clearInterval(alertIntervalRef.current);
    if (alarmIntervalRef.current !== null) window.clearInterval(alarmIntervalRef.current);
    if (audioContextRef.current) void audioContextRef.current.close();
    audioContextRef.current = null;
  }, []);

  useEffect(() => {
    if (alarmTarget !== null && now >= alarmTarget) triggerAlarm();
  }, [alarmTarget, now, triggerAlarm]);

  useEffect(() => {
    const initialTick = window.setTimeout(() => setNow(Date.now()), 0);
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearTimeout(initialTick);
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!attachmentPreview) return;
    const isText = attachmentPreview.mimeType.startsWith("text/") ||
      /\.(csv|txt|log|json|xml|md)$/i.test(attachmentPreview.filename);
    if (!isText) return;
    const controller = new AbortController();
    fetch(`/api/attachments/${encodeURIComponent(attachmentPreview.id)}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Não foi possível abrir este anexo.");
        setAttachmentText(await response.text());
      })
      .catch((error) => {
        if (error instanceof Error && error.name !== "AbortError") setAttachmentError(error.message);
      });
    return () => controller.abort();
  }, [attachmentPreview]);

  useEffect(() => {
    if (taskModal?.kind !== "details") return;
    const controller = new AbortController();
    setTaskBranches([]);
    setBranchResult("");
    setLoadingTaskBranches(true);
    fetch(`/api/tasks/${encodeURIComponent(taskModal.task.key)}/branches`, { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        setTaskBranches(result.branches ?? []);
        setBranchesByTaskKey((current) => ({ ...current, [taskModal.task.key]: result.branches ?? [] }));
        setActiveProjectBranch(result.activeBranch ?? "");
      })
      .catch((reason) => {
        if (reason instanceof Error && reason.name !== "AbortError") setError(reason.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingTaskBranches(false);
      });
    return () => controller.abort();
  }, [taskModal?.kind, taskModal?.task.key]);

  useEffect(() => {
    if (!inProgressTasks.length) return;
    const controller = new AbortController();
    Promise.all(inProgressTasks.map(async (task) => {
      const response = await fetch(`/api/tasks/${encodeURIComponent(task.key)}/branches`, { signal: controller.signal });
      if (!response.ok) return null;
      const result = await response.json();
      return { key: task.key, branches: result.branches ?? [], activeBranch: result.activeBranch ?? "" };
    })).then((results) => {
      if (controller.signal.aborted) return;
      setBranchesByTaskKey((current) => {
        const next = { ...current };
        results.forEach((result) => { if (result) next[result.key] = result.branches; });
        return next;
      });
      const activeBranch = results.find((result) => result?.activeBranch)?.activeBranch;
      if (activeBranch) setActiveProjectBranch(activeBranch);
    }).catch(() => undefined);
    return () => controller.abort();
  }, [inProgressTasks]);

  useEffect(() => {
    if (taskModal?.kind !== "implementation" || !implementationEditorRef.current) return;
    if (implementationEditorRef.current.innerHTML !== implementationHtml) {
      implementationEditorRef.current.innerHTML = implementationHtml;
    }
  }, [taskModal?.kind, taskModal?.task.id, implementationHtml]);

  useEffect(() => {
    if (taskModal?.kind !== "implementation" || !taskModal.task.canEditImplementation || selectedCausedByTask || causedByQuery.trim().length < 2) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      setSearchingCausedBy(true);
      fetch(`/api/tasks/search?q=${encodeURIComponent(causedByQuery.trim())}&current=${encodeURIComponent(taskModal.task.key)}`, { signal: controller.signal })
        .then(async (response) => {
          const result = await response.json();
          if (!response.ok) throw new Error(result.error);
          setCausedByResults(result.tasks ?? []);
        })
        .catch((reason) => {
          if (reason instanceof Error && reason.name !== "AbortError") setError(reason.message);
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearchingCausedBy(false);
        });
    }, 350);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [causedByQuery, selectedCausedByTask, taskModal]);

  useEffect(() => {
    fetch("/api/config")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        setWorkSchedule(data.workSchedule);
        setJiraBaseUrl(data.jiraBaseUrl);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Não foi possível carregar o horário de trabalho."));
  }, []);

  const saveElapsed = useCallback((timer: ActiveTimer, end = Date.now()) => {
    setEntries((current) => {
      const additions: TimeEntry[] = [];
      const cursor = new Date(timer.startedAt);
      cursor.setHours(0, 0, 0, 0);
      const lastDay = new Date(end);
      lastDay.setHours(0, 0, 0, 0);

      while (cursor <= lastDay) {
        const dayStart = cursor.getTime();
        const dayEnd = new Date(cursor);
        dayEnd.setHours(23, 59, 59, 999);
        const seconds = workSecondsBetween(
          Math.max(timer.startedAt, dayStart),
          Math.min(end, dayEnd.getTime()),
          workSchedule
        );
        if (seconds > 0) {
          additions.push({
            taskId: timer.task.id,
            key: timer.task.key,
            title: timer.task.title,
            date: localDateKey(cursor),
            seconds
          });
        }
        cursor.setDate(cursor.getDate() + 1);
      }

      const next = [...current];
      additions.forEach((addition) => {
        const index = next.findIndex((item) => item.taskId === addition.taskId && item.date === addition.date);
        if (index >= 0) next[index] = { ...next[index], seconds: next[index].seconds + addition.seconds };
        else next.push(addition);
      });
      localStorage.setItem(STORAGE_ENTRIES, JSON.stringify(next));
      return next;
    });
  }, [workSchedule]);

  async function startTask(task: JiraTask) {
    if (inProgressTasks.length > 0) {
      setError("Finalize ou pare a tarefa em andamento antes de iniciar outra.");
      return;
    }
    setStarting(task.id); setError("");
    try {
      const response = await fetch(`/api/tasks/${encodeURIComponent(task.key)}/start`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (active) saveElapsed(active);
      // Captura o instante exato da ação do usuário.
      const next = { task, startedAt: Date.now(), accumulatedSeconds: 0 };
      setActive(next); localStorage.setItem(STORAGE_ACTIVE, JSON.stringify(next));
      setTasks((items) => items.filter((item) => item.id !== task.id));
      setInProgressTasks((items) => [...items.filter((item) => item.id !== task.id), { ...task, startedAt: next.startedAt }]);
      notifySuccess(`${task.key} foi iniciada.`);
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível iniciar."); }
    finally { setStarting(null); }
  }

  function stopTask() {
    if (!active) return;
    saveElapsed(active); setActive(null); localStorage.removeItem(STORAGE_ACTIVE); setPromptOpen(false);
  }

  async function returnTaskToTodo(task: InProgressTask) {
    setStopping(task.id);
    setError("");
    try {
      const response = await fetch(`/api/tasks/${encodeURIComponent(task.key)}/stop`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (active?.task.id === task.id) stopTask();
      setInProgressTasks((items) => items.filter((item) => item.id !== task.id));
      setWorkActivity((items) => items.map((activity) => activity.task.id === task.id
        ? {
            ...activity,
            task: { ...activity.task, status: data.status || "TO DO" },
            intervals: activity.intervals.map((interval) => interval.end === null ? { ...interval, end: Date.now() } : interval)
          }
        : activity
      ));
      setTasks((items) => [
        { ...task, status: data.status || "TO DO" },
        ...items.filter((item) => item.id !== task.id)
      ]);
      notifySuccess(`${task.key} retornou para Tarefas pendentes.`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Não foi possível retornar a tarefa para TODO.");
    } finally {
      setStopping(null);
    }
  }

  async function finishTask(task: InProgressTask) {
    setFinishing(task.id);
    setError("");
    try {
      const response = await fetch(`/api/tasks/${encodeURIComponent(task.key)}/finish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ originalEstimate: finishEstimate, timeSpent: finishTimeSpent, bugClassificationId: bugClassificationId || null })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (active?.task.id === task.id) stopTask();
      await load({ silent: true });
      setFinishConfirmation(null);
      notifySuccess(`${task.key} foi enviada para Revisão PR.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível finalizar a tarefa.");
    } finally {
      setFinishing(null);
    }
  }

  async function saveTaskEstimate() {
    if (!estimateTask || !estimateDraft.trim()) return;
    setSavingEstimate(true);
    setError("");
    try {
      const response = await fetch(`/api/tasks/${encodeURIComponent(estimateTask.key)}/estimate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ originalEstimate: estimateDraft })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      const updateTask = <T extends JiraTask>(task: T): T => task.id === estimateTask.id
        ? { ...task, originalEstimate: data.originalEstimate, originalEstimateSeconds: data.originalEstimateSeconds }
        : task;
      setInProgressTasks((items) => items.map(updateTask));
      setWorkActivity((items) => items.map((activity) => ({ ...activity, task: updateTask(activity.task) })));
      setActive((current) => current?.task.id === estimateTask.id ? { ...current, task: updateTask(current.task) } : current);
      setEstimateTask(null);
      setEstimateDraft("");
      notifySuccess(`Estimativa de ${estimateTask.key} atualizada.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível salvar o tempo estimado.");
    } finally {
      setSavingEstimate(false);
    }
  }

  async function copyPrompt() {
    if (!generatedPrompt) return;
    await navigator.clipboard.writeText(generatedPrompt);
    setCopied(true); window.setTimeout(() => setCopied(false), 1800);
  }

  async function copyComment(commentId: string, body: string) {
    await navigator.clipboard.writeText(body);
    setCopiedCommentId(commentId);
    window.setTimeout(() => setCopiedCommentId((current) => current === commentId ? null : current), 1800);
  }

  async function likeJiraComment(task: JiraTask, comment: JiraComment) {
    if (comment.likedByCurrentUser || likingCommentId) return;
    setLikingCommentId(comment.id);
    setError("");
    try {
      const response = await fetch(`/api/tasks/${encodeURIComponent(task.key)}/comments/${encodeURIComponent(comment.id)}/like`, {
        method: "POST"
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      const updateComment = (item: JiraTask): JiraTask => item.id === task.id
        ? { ...item, comments: (item.comments ?? []).map((existing) => existing.id === comment.id ? { ...existing, likedByCurrentUser: true } : existing) }
        : item;
      setTasks((items) => items.map(updateComment));
      setInProgressTasks((items) => items.map(updateComment) as InProgressTask[]);
      setTestingTasks((items) => items.map(updateComment));
      setWorkActivity((activities) => activities.map((activity) =>
        activity.task.id === task.id ? { ...activity, task: updateComment(activity.task) } : activity
      ));
      setTaskModal((current) => current?.task.id === task.id ? { ...current, task: updateComment(current.task) } : current);
      notifySuccess("Curtida registrada no comentário.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível curtir o comentário.");
    } finally {
      setLikingCommentId(null);
    }
  }

  async function sendCommentReply(task: JiraTask, comment: JiraComment) {
    if (!replyText.trim()) return;
    setSendingReply(true);
    setError("");
    try {
      const response = await fetch(`/api/tasks/${encodeURIComponent(task.key)}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: replyText, replyTo: { id: comment.id, author: comment.author } })
      });
      const updatedComment = await response.json();
      if (!response.ok) throw new Error(updatedComment.error);
      const replaceComment = <T extends JiraTask,>(item: T): T =>
        item.id === task.id ? { ...item, comments: (item.comments ?? []).map((existing) => existing.id === comment.id ? updatedComment : existing) } : item;
      setTasks((items) => items.map(replaceComment));
      setInProgressTasks((items) => items.map(replaceComment));
      setTestingTasks((items) => items.map(replaceComment));
      setWorkActivity((activities) => activities.map((activity) =>
        activity.task.id === task.id ? { ...activity, task: replaceComment(activity.task) } : activity
      ));
      setTaskModal((current) => current?.task.id === task.id
          ? { ...current, task: replaceComment(current.task) }
        : current
      );
      setReplyText("");
      setReplyingToCommentId(null);
      notifySuccess("Resposta publicada no comentário.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível responder ao comentário.");
    } finally {
      setSendingReply(false);
    }
  }

  async function saveImplementation(task: JiraTask) {
    setSavingImplementation(true);
    setError("");
    try {
      const formatted = htmlToAdf(implementationEditorRef.current?.innerHTML ?? implementationHtml);
      if (formatted.text.length > 30000) throw new Error("O texto de implementação deve ter no máximo 30.000 caracteres.");
      const response = await fetch(`/api/tasks/${encodeURIComponent(task.key)}/implementation`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          implementation: formatted.text,
          implementationAdf: formatted.adf,
          bugClassificationId: bugClassificationId || null,
          causedByTaskKey: selectedCausedByTask?.key ?? null
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      const updateTask = <T extends JiraTask,>(item: T): T =>
        item.id === task.id ? {
          ...item,
          implementation: result.implementation,
          implementationAdf: result.implementationAdf,
          bugClassification: result.bugClassification,
          causedByTasks: result.causedByTasks
        } : item;
      setTasks((items) => items.map(updateTask));
      setInProgressTasks((items) => items.map(updateTask));
      setTestingTasks((items) => items.map(updateTask));
      setWorkActivity((activities) => activities.map((activity) =>
        activity.task.id === task.id ? { ...activity, task: updateTask(activity.task) } : activity
      ));
      setTaskModal((current) => current?.task.id === task.id ? { ...current, task: updateTask(current.task) } : current);
      notifySuccess(`Informações de ${task.key} atualizadas.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível salvar a implementação.");
    } finally {
      setSavingImplementation(false);
    }
  }

  function formatImplementation(command: string, value?: string) {
    implementationEditorRef.current?.focus();
    document.execCommand(command, false, value);
    setImplementationHtml(implementationEditorRef.current?.innerHTML ?? "");
    setImplementationDraft(implementationEditorRef.current?.innerText ?? "");
  }

  async function copyAttachmentImage(attachment: JiraAttachment) {
    setCopyingImage(true);
    setAttachmentError("");
    try {
      const response = await fetch(`/api/attachments/${encodeURIComponent(attachment.id)}`);
      if (!response.ok) throw new Error("Não foi possível carregar a imagem.");
      const sourceBlob = await response.blob();
      const bitmap = await createImageBitmap(sourceBlob);
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Não foi possível preparar a imagem para cópia.");
      context.drawImage(bitmap, 0, 0);
      bitmap.close();
      const pngBlob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Não foi possível converter a imagem.")), "image/png")
      );
      await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob })]);
      setImageCopied(true);
      window.setTimeout(() => setImageCopied(false), 1800);
    } catch (error) {
      setAttachmentError(error instanceof Error ? error.message : "Não foi possível copiar a imagem.");
    } finally {
      setCopyingImage(false);
    }
  }

  function openAttachment(attachment: JiraAttachment) {
    setAttachmentText("");
    setAttachmentError("");
    setImageCopied(false);
    setAttachmentPreview(attachment);
  }

  async function generatePrompt(task: JiraTask) {
    setGeneratingPrompt(true); setError("");
    try {
      const response = await fetch("/api/prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: task.title,
          description: task.description
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setGeneratedPrompt(data.prompt);
      setPromptTask(task);
      setPromptOpen(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível gerar o prompt.");
    } finally {
      setGeneratingPrompt(false);
    }
  }

  function toggleTheme() {
    const next = !darkTheme;
    setDarkTheme(next);
    document.documentElement.dataset.theme = next ? "dark" : "light";
    localStorage.setItem("jira-focus:theme", next ? "dark" : "light");
  }

  function changeWater(amount: number) {
    setWaterMl((current) => {
      const today = localDateKey();
      let base = current;

      try {
        const storedWater = JSON.parse(localStorage.getItem(STORAGE_WATER) || "null");
        if (storedWater && typeof storedWater === "object" && storedWater.date !== today) base = 0;
      } catch { /* usa o valor atual caso o armazenamento esteja invÃ¡lido */ }

      const next = Math.max(0, base + amount);
      localStorage.setItem(STORAGE_WATER, JSON.stringify({ date: today, ml: next }));
      return next;
    });
    notifySuccess("Consumo de água atualizado neste navegador.");
  }

  function updateNotes(value: string) {
    setNotes(value);
    localStorage.setItem(STORAGE_NOTES, value);
  }

  const entriesForDay = useCallback((dateKey: string) => {
    const dayStart = new Date(`${dateKey}T00:00:00`).getTime();
    const dayEnd = new Date(`${dateKey}T23:59:59.999`).getTime();
    const activitiesForDay = workActivity
      .map(({ task, intervals }) => ({
        task,
        intervals: intervals.filter((interval) =>
          interval.start <= dayEnd && (interval.end ?? now) >= dayStart
        )
      }))
      .filter(({ intervals }) => intervals.length > 0);
    const eligibleTaskIds = new Set(activitiesForDay.map(({ task }) => task.id));
    inProgressTasks.forEach((task) => {
      if (task.startedAt <= dayEnd) eligibleTaskIds.add(task.id);
    });

    const activityEntries = activitiesForDay.flatMap(({ task, intervals }) => {
      const seconds = intervals.reduce((sum, interval) => {
        const start = Math.max(interval.start, dayStart);
        const end = Math.min(interval.end ?? now, dayEnd);
        return sum + workSecondsBetween(start, end, workSchedule);
      }, 0);
      if (seconds <= 0) return [];
      return [{ taskId: task.id, key: task.key, title: task.title, date: dateKey, seconds }];
    });

    const activityTaskIds = new Set(activityEntries.map((entry) => entry.taskId));
    const localFallback = entries.filter(
      (entry) => entry.date === dateKey &&
        eligibleTaskIds.has(entry.taskId) &&
        !activityTaskIds.has(entry.taskId)
    ).map((entry) => ({ ...entry }));

    if (active && dateKey === localDateKey() && !activityTaskIds.has(active.task.id)) {
      const runningSeconds = workSecondsBetween(
        Math.max(active.startedAt, dayStart),
        Math.min(now, dayEnd),
        workSchedule
      );
      const existing = localFallback.find((entry) => entry.taskId === active.task.id);
      if (existing) existing.seconds += runningSeconds;
      else if (runningSeconds > 0) {
        localFallback.push({
          taskId: active.task.id,
          key: active.task.key,
          title: active.task.title,
          date: dateKey,
          seconds: runningSeconds
        });
      }
    }

    return [...activityEntries, ...localFallback];
  }, [active, entries, inProgressTasks, now, workActivity, workSchedule]);

  const groupedToday = useMemo(() => entriesForDay(localDateKey()), [entriesForDay]);
  const groupedPrevious = useMemo(() => entriesForDay(previousWorkday()), [entriesForDay]);
  const testTaskIds = useMemo(() => {
    return new Set(
      workActivity
        .filter(({ task }) => /ambiente de testes?/i.test(task.title))
        .map(({ task }) => task.id)
    );
  }, [workActivity]);
  const elapsedByTask = useMemo(() => {
    const elapsed = new Map<string, number>();
    for (const activity of workActivity) {
      elapsed.set(
        activity.task.id,
        activity.intervals.reduce(
          (total, interval) =>
            total + workSecondsBetween(interval.start, interval.end ?? now, workSchedule),
          0
        )
      );
    }
    return elapsed;
  }, [now, workActivity, workSchedule]);
  const orderedTasks = useMemo(
    () => [...tasks].sort((a, b) =>
      Number((elapsedByTask.get(b.id) ?? 0) > 0) -
      Number((elapsedByTask.get(a.id) ?? 0) > 0)
    ),
    [elapsedByTask, tasks]
  );
  const inProgressTaskIds = useMemo(
    () => new Set(inProgressTasks.map((task) => task.id)),
    [inProgressTasks]
  );
  const taskById = useMemo(() => {
    const byId = new Map<string, JiraTask>();
    workActivity.forEach(({ task }) => byId.set(task.id, task));
    tasks.forEach((task) => byId.set(task.id, task));
    inProgressTasks.forEach((task) => byId.set(task.id, task));
    testingTasks.forEach((task) => byId.set(task.id, task));
    return byId;
  }, [inProgressTasks, tasks, testingTasks, workActivity]);
  const openTaskDetails = useCallback((taskId: string) => {
    const task = taskById.get(taskId);
    if (task) openTaskModal({ kind: "details", task });
  }, [openTaskModal, taskById]);

  const openTestedTask = useCallback(async (parentKey: string) => {
    setError("");
    try {
      const response = await fetch(`/api/tasks/lookup?key=${encodeURIComponent(parentKey)}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      openTaskModal({ kind: "details", task: result.task });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível abrir a task testada.");
    }
  }, [openTaskModal]);

  async function searchTaskFromTopbar(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const key = topbarSearch.trim().toUpperCase();
    if (!key) return;
    setSearchingTopbar(true);
    setError("");
    try {
      const response = await fetch(`/api/tasks/lookup?key=${encodeURIComponent(key)}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setTopbarSearch(result.task.key);
      openTaskModal({ kind: "details", task: result.task });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível consultar a task.");
    } finally {
      setSearchingTopbar(false);
    }
  }

  return (
    <main>
      <ErrorToastViewport items={[
        { id: "global", message: error, onDismiss: () => setError("") },
        { id: "classification", message: bugClassificationError, onDismiss: () => setBugClassificationError("") },
        { id: "attachment", message: attachmentError, onDismiss: () => setAttachmentError("") }
      ]} />
      <SuccessToastViewport toast={successToast} onDismiss={() => setSuccessToast(null)} />
      <style>{`
        @keyframes liveTaskPulse {
          0%, 100% { box-shadow: 0 0 0 0 rgba(105, 197, 157, .65); transform: scale(1); }
          50% { box-shadow: 0 0 0 5px rgba(105, 197, 157, 0); transform: scale(1.2); }
        }
        .task-dot.live-task-dot {
          background: #69c59d;
          animation: liveTaskPulse 1.4s ease-in-out infinite;
        }
        .main-nav{display:flex;align-items:center;gap:4px;padding:4px;background:var(--surface-soft);border-radius:10px}
        .main-nav a{display:flex;align-items:center;gap:6px;padding:7px 10px;border-radius:7px;color:var(--muted);font-size:10px;font-weight:700;text-decoration:none}
        .main-nav a.active{background:var(--surface);color:var(--green);box-shadow:0 2px 7px rgba(0,0,0,.06)}
        .topbar-search{position:relative;width:min(250px,24vw)}
        .topbar-search svg{position:absolute;left:10px;top:50%;transform:translateY(-50%);color:var(--muted);pointer-events:none}
        .topbar-search input{width:100%;height:36px;padding:0 12px 0 34px;border:1px solid var(--line);border-radius:10px;outline:0;background:var(--surface-soft);color:var(--ink);font-size:10px;font-weight:700;text-transform:uppercase;transition:.2s}
        .topbar-search input:focus{border-color:var(--green);background:var(--surface);box-shadow:0 0 0 3px color-mix(in srgb,var(--green) 12%,transparent)}
        .modal {
          max-height: calc(100dvh - 40px);
          overflow-y: auto;
          overflow-x: hidden;
          overscroll-behavior: contain;
          scrollbar-gutter: stable;
        }
        @media (max-width: 620px) {
          .modal {
            max-height: calc(100dvh - 24px);
          }
          .main-nav a span{display:none}
          .topbar-search{width:180px}
          .top-actions .status-pill,.top-actions .live-clock{display:none!important}
        }
        @media(max-width:620px){
          .topbar-search{width:min(155px,42vw)}
          .topbar-search input{font-size:9px}
          .main-nav{display:none}
        }
      `}</style>
      <header className="topbar">
        <a className="brand" href="#"><span><TimerReset size={20} /></span>jira<b>focus</b></a>
        <nav className="main-nav" aria-label="Navegação principal">
          <Link href="/" className="active"><LayoutDashboard size={14} /><span>Dashboard</span></Link>
          <Link href="/metrics"><BarChart3 size={14} /><span>Métricas</span></Link>
        </nav>
        <form className="topbar-search" onSubmit={searchTaskFromTopbar} role="search">
          <Search size={14} />
          <input value={topbarSearch} onChange={(event) => setTopbarSearch(event.target.value)} placeholder="Buscar número ou chave" aria-label="Buscar task pelo número ou chave" disabled={searchingTopbar} autoComplete="off" spellCheck={false} />
        </form>
        <div className="top-actions"><span className={`status-pill ${now > 0 && isWorkTime(new Date(now), workSchedule) ? "online" : ""}`}><i />{now > 0 && isWorkTime(new Date(now), workSchedule) ? "Expediente ativo" : "Fora do expediente"}</span><span className="live-clock" aria-label="Hora atual" style={{ display: "flex", alignItems: "center", gap: 7, fontFamily: "var(--font-display)", fontSize: 13, fontWeight: 700, letterSpacing: "0.7px", fontVariantNumeric: "tabular-nums", color: "var(--muted)" }}><Clock3 size={15} />{now > 0 ? new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date(now)) : "--:--:--"}</span><button className="theme-toggle" onClick={toggleSoundAlerts} aria-label={soundAlertsEnabled ? "Desativar alertas sonoros" : "Ativar alertas sonoros"} title={soundAlertsEnabled ? "Alertas sonoros ativados" : "Alertas sonoros desativados"} style={{ color: soundAlertsEnabled ? "var(--green)" : "var(--muted)" }}>{soundAlertsEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}</button><button className="theme-toggle" onClick={toggleTheme} aria-label={darkTheme ? "Ativar tema claro" : "Ativar tema escuro"} title={darkTheme ? "Tema claro" : "Tema escuro"}>{darkTheme ? <Sun size={18} /> : <Moon size={18} />}</button></div>
      </header>

      <div className="page">
        <section className="welcome">
          <div><p className="eyebrow">MEU PAINEL</p><h1>Bom trabalho, Douglas <span>✦</span></h1><p>Organize seu foco e transforme tarefas em entregas.</p></div>
          <div className="date-card"><span>{new Intl.DateTimeFormat("pt-BR", { weekday: "long" }).format(new Date())}</span><b>{new Date().getDate()}</b><small>{new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(new Date())}</small></div>
        </section>

        {demo && <div className="demo-banner"><Sparkles size={17} /><span><b>Modo demonstração.</b> Configure o arquivo <code>.env</code> para conectar seu Jira.</span><ChevronRight size={18} /></div>}

        {inProgressTasks.length ? (
          <div className="focus-list" style={{ display: "flex", flexDirection: "column" }}>
            {inProgressTasks.map((progressTask) => {
              const taskElapsed = workSecondsBetween(progressTask.startedAt, now, workSchedule);
              const activity = workActivity.find(({ task }) => task.id === progressTask.id);
              const totalTaskElapsed = activity?.intervals.reduce(
                (total, interval) => total + workSecondsBetween(interval.start, interval.end ?? now, workSchedule),
                0
              ) ?? taskElapsed;
              const linkedBranch = branchesByTaskKey[progressTask.key]?.[0];
              const branchIsActive = Boolean(linkedBranch && activeProjectBranch === linkedBranch.name);
              return <section className="focus-card" key={progressTask.id}>
                <div className="focus-glow" />
                <div className="focus-label"><i /> EM ANDAMENTO</div>
                <div className="focus-grid">
                  <div className="focus-copy">
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>{progressTask.key} <CopyTaskKeyButton taskKey={progressTask.key} inverted /> · {progressTask.type}</span>
                    <h2>
                      <button
                        type="button"
                        onClick={() => copyTaskTitle(progressTask)}
                        aria-label={`Copiar título da task ${progressTask.key}`}
                        title="Copiar título da task"
                        style={{ display: "block", width: "100%", padding: 0, border: 0, background: "transparent", color: "inherit", font: "inherit", lineHeight: "inherit", textAlign: "left", cursor: "copy" }}
                      >
                        {progressTask.title}
                      </button>
                    </h2>
                    <small className="started-at" style={{ display: "block", marginTop: 12, color: "#a9c5ba" }}>Em andamento desde {formatCommentDate(new Date(progressTask.startedAt).toISOString())}</small>
                    {!progressTask.originalEstimate && <button type="button" className="missing-estimate-button" onClick={() => { setEstimateTask(progressTask); setEstimateDraft(""); }}><Clock3 size={13} /> Informar tempo estimado</button>}
                    <div style={{ marginTop: 12 }}><RejectionMetrics task={progressTask} inverted /></div>
                  </div>
                  <div className="timer-box">
                    <small>TEMPO ATUAL EM EXPEDIENTE</small>
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <div className="timer">{formatDuration(taskElapsed)}</div>
                      <button
                        type="button"
                        onClick={() => returnTaskToTodo(progressTask)}
                        disabled={stopping === progressTask.id}
                        aria-label={`Parar ${progressTask.key} e retornar para TODO`}
                        title="Parar e retornar para TODO"
                        style={{ width: 38, height: 38, flexShrink: 0, display: "grid", placeItems: "center", padding: 0, border: "1px solid rgba(255,255,255,.25)", borderRadius: "50%", background: "rgba(255,255,255,.12)", color: "var(--lime)", cursor: stopping === progressTask.id ? "wait" : "pointer" }}
                      >
                        {stopping === progressTask.id ? <RefreshCw className="spin" size={16} /> : <Square size={15} fill="currentColor" />}
                      </button>
                    </div>
                    <span><i className={isWorkTime(new Date(now), workSchedule) ? "pulse" : ""} />{isWorkTime(new Date(now), workSchedule) ? "Cronômetro ativo" : "Pausado pelo expediente"}</span>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18, borderTop: "1px solid rgba(255,255,255,.16)", marginTop: 16, paddingTop: 13 }}>
                      <div>
                        <small>TEMPO TOTAL</small>
                        <div style={{ fontFamily: "var(--font-display)", fontSize: 19, fontWeight: 700, letterSpacing: 1, marginTop: 3, fontVariantNumeric: "tabular-nums" }}>{formatDuration(totalTaskElapsed)}</div>
                      </div>
                      <div>
                        <small>TEMPO ESTIMADO</small>
                        <div style={{ fontFamily: "var(--font-display)", fontSize: 19, fontWeight: 700, letterSpacing: 1, marginTop: 3, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                          {progressTask.originalEstimateSeconds != null
                            ? formatDuration(progressTask.originalEstimateSeconds)
                            : progressTask.originalEstimate ?? "NÃO INFORMADO"}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="focus-actions">
                  <button className="prompt-button" onClick={() => openTaskModal({ kind: "description", task: progressTask })}><FileText size={16} /> Descrição</button>
                  <button className="stop-button" onClick={() => openImplementationModal(progressTask)}><Code2 size={15} /> Implementação</button>
                  <button className="stop-button" onClick={() => openTaskModal({ kind: "comments", task: progressTask })}><MessageSquare size={15} /> Comentários <span>{progressTask.comments?.length ?? 0}</span></button>
                  <button className="stop-button" onClick={() => openTaskModal({ kind: "attachments", task: progressTask })}><Paperclip size={15} /> Anexos <span>{progressTask.attachments?.length ?? 0}</span></button>
                  {progressTask.latestPullRequest && <a href={progressTask.latestPullRequest.url} target="_blank" rel="noopener noreferrer" title={progressTask.latestPullRequest.title} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", borderRadius: 9, background: "rgba(200,240,77,.16)", color: "var(--lime)", fontSize: 12, fontWeight: 700, textDecoration: "none" }}><GitPullRequest size={15} /> Ver PR</a>}
                  {linkedBranch && <button
                    type="button"
                    onClick={() => !branchIsActive && activateTaskBranch(progressTask, linkedBranch.name)}
                    disabled={branchIsActive || activatingBranch !== null}
                    title={linkedBranch.name}
                    style={{ background: branchIsActive ? "rgba(200,240,77,.18)" : "rgba(255,255,255,.1)", color: branchIsActive ? "var(--lime)" : "#fff", cursor: branchIsActive ? "default" : activatingBranch ? "wait" : "pointer" }}
                  >
                    {activatingBranch === linkedBranch.name ? <RefreshCw className="spin" size={15} /> : branchIsActive ? <Check size={15} /> : <GitBranch size={15} />}
                    {activatingBranch === linkedBranch.name ? "Ativando..." : branchIsActive ? "Branch ativada" : "Ativar Branch"}
                  </button>}
                  <a href={`${jiraBaseUrl}/browse/${encodeURIComponent(progressTask.key)}`} target="_blank" rel="noopener noreferrer" aria-label={`Abrir ${progressTask.key} no Jira em nova aba`} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", borderRadius: 9, background: "rgba(255,255,255,.1)", color: "#fff", fontSize: 12, fontWeight: 700, textDecoration: "none" }}><ExternalLink size={15} /> Abrir no Jira</a>
                  <button type="button" onClick={() => {
                    setFinishEstimate(progressTask.originalEstimate ?? "");
                    setFinishTimeSpent(formatJiraDuration(Math.max(progressTask.timeSpentSeconds ?? 0, totalTaskElapsed)));
                    if (!progressTask.bugClassification) loadBugClassifications(progressTask);
                    setFinishConfirmation(progressTask);
                  }} disabled={finishing === progressTask.id} style={{ marginLeft: "auto", background: "#fff", color: "#145c43", cursor: finishing === progressTask.id ? "wait" : "pointer" }}>
                    {finishing === progressTask.id ? <RefreshCw className="spin" size={15} /> : <Check size={15} />}
                    {finishing === progressTask.id ? "Finalizando..." : "Finalizar"}
                  </button>
                </div>
              </section>;
            })}
          </div>
        ) : <section className="no-focus"><Coffee size={22} /><div><b>Nenhuma tarefa em andamento</b><p>Escolha uma tarefa abaixo para iniciar seu foco.</p></div></section>}

        <WorkTimeline activities={workActivity} schedule={workSchedule} now={now} onOpenTask={openTaskDetails} />

        <section className="content-grid">
          <div className="todo-panel">
            <div className="section-head"><div><p className="eyebrow">PRÓXIMOS PASSOS</p><h2>A fazer <span>{tasks.length}</span></h2></div><button className="refresh" onClick={() => void load()} disabled={loading}><RefreshCw size={16} className={loading ? "spin" : ""} /> Atualizar</button></div>
            <div className="task-list">
              {loading ? [1,2,3].map((i) => <div className="task-skeleton" key={i} />) : orderedTasks.length ? orderedTasks.map((task) => {
                const elapsed = elapsedByTask.get(task.id) ?? 0;
                return <article className="task-card" key={task.id} style={{ position: "relative" }}>
                  {elapsed === 0 && <span style={{ position: "absolute", top: -9, left: 16, zIndex: 1, display: "inline-flex", padding: "3px 8px", border: "3px solid var(--paper)", borderRadius: 99, background: "var(--lime)", color: "#30451f", fontSize: 9, fontWeight: 900, letterSpacing: ".7px" }}>NOVO!</span>}
                  <div className="type-icon"><Clipboard size={18} /></div>
                  <div className="task-main">
                    <div className="task-meta"><b>{task.key}</b><CopyTaskKeyButton taskKey={task.key} /><span>{task.type}</span><span className={`priority ${task.priority.toLowerCase()}`}>{task.priority}</span></div>
                    <h3 style={{ whiteSpace: "normal", overflow: "visible", textOverflow: "clip", lineHeight: 1.35, overflowWrap: "anywhere" }}>{task.title}</h3>
                    <p>{task.description || "Sem descrição."}</p>
                    {elapsed > 0 && (
                      <div className="task-work-time" title="Tempo total no status Em andamento, contabilizado somente durante o horário de trabalho" style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 9, color: "var(--muted)", fontSize: 9 }}>
                        <Clock3 size={12} style={{ color: "var(--green)" }} />
                        <span>Em andamento</span>
                        <time style={{ color: "var(--green)", fontSize: 10, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{formatDuration(elapsed).slice(0, 5)}</time>
                        <small style={{ fontSize: 9 }}>horas úteis</small>
                      </div>
                    )}
                    {elapsed > 0 && <div style={{ marginTop: 9 }}><RejectionMetrics task={task} /></div>}
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginTop: 10 }}>
                      <button type="button" onClick={() => openTaskModal({ kind: "description", task })} style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 9px", border: 0, borderRadius: 7, background: "var(--green)", color: "var(--white)", fontSize: 9, fontWeight: 700, cursor: "pointer" }}><FileText size={12} /> Descrição</button>
                      {elapsed > 0 && <button type="button" onClick={() => openImplementationModal(task)} style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 9px", border: "1px solid var(--line)", borderRadius: 7, background: "var(--surface-soft)", color: "var(--ink)", fontSize: 9, fontWeight: 700, cursor: "pointer" }}><Code2 size={12} /> Implementação</button>}
                      <button type="button" onClick={() => openTaskModal({ kind: "comments", task })} style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 9px", border: "1px solid var(--line)", borderRadius: 7, background: "var(--surface-soft)", color: "var(--ink)", fontSize: 9, fontWeight: 700, cursor: "pointer" }}><MessageSquare size={12} /> Comentários <span>{task.comments?.length ?? 0}</span></button>
                      <button type="button" onClick={() => openTaskModal({ kind: "attachments", task })} style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 9px", border: "1px solid var(--line)", borderRadius: 7, background: "var(--surface-soft)", color: "var(--ink)", fontSize: 9, fontWeight: 700, cursor: "pointer" }}><Paperclip size={12} /> Anexos <span>{task.attachments?.length ?? 0}</span></button>
                      {task.latestPullRequest && <a href={task.latestPullRequest.url} target="_blank" rel="noopener noreferrer" title={task.latestPullRequest.title} style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 9px", border: "1px solid var(--line)", borderRadius: 7, background: "var(--surface-soft)", color: "var(--green)", fontSize: 9, fontWeight: 700, textDecoration: "none" }}><GitPullRequest size={12} /> Ver PR</a>}
                      <a href={`${jiraBaseUrl}/browse/${encodeURIComponent(task.key)}`} target="_blank" rel="noopener noreferrer" aria-label={`Abrir ${task.key} no Jira em nova aba`} style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 9px", border: "1px solid var(--line)", borderRadius: 7, background: "var(--surface-soft)", color: "var(--ink)", fontSize: 9, fontWeight: 700, textDecoration: "none" }}><ExternalLink size={12} /> Abrir no Jira</a>
                    </div>
                  </div>
                  <button type="button" className="play-button" onClick={() => startTask(task)} disabled={Boolean(starting) || inProgressTasks.length > 0} aria-label={`Iniciar ${task.key}`} title={inProgressTasks.length > 0 ? "Pare ou finalize a tarefa em andamento para iniciar outra" : `Iniciar ${task.key}`}>{starting === task.id ? <RefreshCw className="spin" size={20} /> : <Play size={20} fill="currentColor" />}</button>
                </article>;
              }) : <div className="empty-state"><Check size={28} /><b>Tudo em dia!</b><p>Não há tarefas na coluna A fazer.</p></div>}
            </div>
            <section style={{ marginTop: 34 }}>
              <div className="section-head">
                <div>
                  <p className="eyebrow">QUALIDADE</p>
                  <h2>Para testes <span>{testingTasks.length}</span></h2>
                  <p style={{ margin: "6px 0 0", color: "var(--muted)", fontSize: 10 }}>
                    {testingTotalCount} {testingTotalCount === 1 ? "task na coluna" : "tasks na coluna"} · {testingMyCount} {testingMyCount === 1 ? "minha" : "minhas"} (ocultas)
                  </p>
                </div>
              </div>
              <div className="task-list">
                {loading ? [1,2].map((i) => <div className="task-skeleton" key={`testing-${i}`} />) : testingTasks.length ? testingTasks.map((task) => (
                  <article className="task-card" key={task.id} style={{ position: "relative" }}>
                    <div className="type-icon"><FlaskConical size={18} /></div>
                    <div className="task-main" style={{ gridColumn: "2 / 4" }}>
                      <div className="task-meta">
                        <b>{task.key}</b>
                        <CopyTaskKeyButton taskKey={task.key} />
                        <span>{task.type}</span>
                        <small title="Responsável pela task" style={{ padding: "3px 7px", borderRadius: 99, background: "var(--surface-soft)", color: "var(--muted)", fontSize: 9, fontWeight: 800, textTransform: "none", letterSpacing: 0 }}>{task.assignee || "Sem responsável"}</small>
                        {task.testEnvironmentAssignee && <small title="Responsável pela subtask Ambiente de teste" style={{ padding: "3px 7px", borderRadius: 99, background: "color-mix(in srgb, var(--lime) 18%, var(--surface))", color: "var(--green)", fontSize: 9, fontWeight: 800, textTransform: "none", letterSpacing: 0 }}>Em testes por {task.testEnvironmentAssignee}</small>}
                        <small className="registered-time-tag" title="Tempo registrado no Jira"><Clock3 size={10} /> Registrado {task.timeSpent || "0m"}</small>
                        <span className={`priority ${task.priority.toLowerCase()}`}>{task.priority}</span>
                      </div>
                      <button type="button" onClick={() => openTaskModal({ kind: "details", task })} style={{ display: "block", width: "100%", padding: 0, border: 0, background: "transparent", color: "inherit", textAlign: "left", cursor: "pointer" }}>
                        <h3 style={{ whiteSpace: "normal", overflow: "visible", textOverflow: "clip", lineHeight: 1.35, overflowWrap: "anywhere" }}>{task.title}</h3>
                        <p style={{ fontSize: 11, color: "var(--muted)", margin: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{task.description || "Sem descrição."}</p>
                      </button>
                      <div style={{ marginTop: 9 }}><RejectionMetrics task={task} /></div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginTop: 10 }}>
                        <button type="button" onClick={() => openTaskModal({ kind: "description", task })} style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 9px", border: 0, borderRadius: 7, background: "var(--green)", color: "var(--white)", fontSize: 9, fontWeight: 700, cursor: "pointer" }}><FileText size={12} /> Descrição</button>
                        <button type="button" onClick={() => openImplementationModal(task)} style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 9px", border: "1px solid var(--line)", borderRadius: 7, background: "var(--surface-soft)", color: "var(--ink)", fontSize: 9, fontWeight: 700, cursor: "pointer" }}><Code2 size={12} /> Implementação</button>
                        <button type="button" onClick={() => openTaskModal({ kind: "comments", task })} style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 9px", border: "1px solid var(--line)", borderRadius: 7, background: "var(--surface-soft)", color: "var(--ink)", fontSize: 9, fontWeight: 700, cursor: "pointer" }}><MessageSquare size={12} /> Comentários <span>{task.comments?.length ?? 0}</span></button>
                        <button type="button" onClick={() => openTaskModal({ kind: "attachments", task })} style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 9px", border: "1px solid var(--line)", borderRadius: 7, background: "var(--surface-soft)", color: "var(--ink)", fontSize: 9, fontWeight: 700, cursor: "pointer" }}><Paperclip size={12} /> Anexos <span>{task.attachments?.length ?? 0}</span></button>
                        {task.latestPullRequest && <a href={task.latestPullRequest.url} target="_blank" rel="noopener noreferrer" title={task.latestPullRequest.title} style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 9px", border: "1px solid var(--line)", borderRadius: 7, background: "var(--surface-soft)", color: "var(--green)", fontSize: 9, fontWeight: 700, textDecoration: "none" }}><GitPullRequest size={12} /> Ver PR</a>}
                        <a href={`${jiraBaseUrl}/browse/${encodeURIComponent(task.key)}`} target="_blank" rel="noopener noreferrer" aria-label={`Abrir ${task.key} no Jira em nova aba`} style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 9px", border: "1px solid var(--line)", borderRadius: 7, background: "var(--surface-soft)", color: "var(--ink)", fontSize: 9, fontWeight: 700, textDecoration: "none" }}><ExternalLink size={12} /> Abrir no Jira</a>
                      </div>
                    </div>
                  </article>
                )) : <div className="empty-state"><FlaskConical size={28} /><b>Nenhuma task disponível</b><p>Não há tasks de outros usuários na coluna Para teste.</p></div>}
              </div>
            </section>
          </div>
          <aside className="widgets">
            <SummaryWidget title="Trabalho de hoje" subtitle="Tempo por tarefa" entries={groupedToday} testTaskIds={testTaskIds} inProgressTaskIds={inProgressTaskIds} taskById={taskById} onOpenTask={openTaskDetails} onOpenTestedTask={openTestedTask} accent />
            <SummaryWidget title="Dia anterior" subtitle="Último dia útil" entries={groupedPrevious} testTaskIds={testTaskIds} inProgressTaskIds={inProgressTaskIds} taskById={taskById} onOpenTask={openTaskDetails} onOpenTestedTask={openTestedTask} />
            <TaskStatusWidget overview={statusOverview} onOpenTask={(task) => openTaskModal({ kind: "details", task })} />
            <div className="schedule"><Clock3 size={18} /><div><b>Horário de trabalho</b><p>{formatWorkSchedule(workSchedule)}</p></div></div>
          </aside>
        </section>
      </div>

      <footer style={{ padding: "22px 20px 30px", borderTop: "1px solid var(--line)", color: "var(--muted)", fontSize: 10, textAlign: "center" }}>
        Desenvolvido por{" "}
        <a href="https://douglaspaiani.com.br" target="_blank" rel="noopener noreferrer" style={{ color: "var(--green)", fontWeight: 800, textDecoration: "none" }}>
          Douglas Paiani
        </a>
      </footer>

      {soundAlertsEnabled && newTaskAlert.length > 0 && <div className="modal-backdrop" style={{ zIndex: 90 }}>
        <section className="modal" role="alertdialog" aria-modal="true" aria-labelledby="new-task-alert-title" style={{ width: "min(520px, 100%)" }}>
          <div className="modal-head">
            <div className="modal-icon" style={{ background: "var(--lime)", color: "#29421f" }}><AlertTriangle size={20} /></div>
            <div><p className="eyebrow">NOVA DEMANDA</p><h2 id="new-task-alert-title">{newTaskAlert.length === 1 ? "Nova task em A fazer" : `${newTaskAlert.length} novas tasks em A fazer`}</h2></div>
          </div>
          <p className="modal-intro">O alerta continuará tocando até você confirmar que visualizou {newTaskAlert.length === 1 ? "a nova task" : "as novas tasks"}.</p>
          <div style={{ display: "grid", gap: 8, maxHeight: 260, overflowY: "auto" }}>
            {newTaskAlert.map((task) => (
              <div key={task.key} style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "11px 12px", border: "1px solid var(--line)", borderRadius: 10, background: "var(--surface-soft)" }}>
                <CircleDot size={15} color="var(--green)" style={{ marginTop: 2, flexShrink: 0 }} />
                <div style={{ minWidth: 0 }}><b style={{ display: "block", marginBottom: 3, color: "var(--green)", fontSize: 10 }}>{task.key}</b><span style={{ display: "block", color: "var(--ink)", fontSize: 11, lineHeight: 1.4 }}>{task.title}</span></div>
              </div>
            ))}
          </div>
          <div className="modal-actions" style={{ justifyContent: "flex-end", marginTop: 18, paddingTop: 15, borderTop: "1px solid var(--line)" }}>
            <button type="button" onClick={confirmNewTaskAlert}><Check size={16} /> Confirmar</button>
          </div>
        </section>
      </div>}

      {finishConfirmation && <div className="modal-backdrop" onMouseDown={() => !finishing && setFinishConfirmation(null)}>
        <section className="modal" onMouseDown={(event) => event.stopPropagation()} style={{ width: "min(540px, 100%)" }}>
          <div className="modal-head">
            <div className="modal-icon" style={{ background: "#fff2cf", color: "#9a6b10" }}><AlertTriangle size={20} /></div>
            <div><p className="eyebrow">CONTROLE DE TEMPO</p><h2>Finalizar desenvolvimento</h2></div>
            <button onClick={() => setFinishConfirmation(null)} disabled={Boolean(finishing)} aria-label="Fechar">×</button>
          </div>
          <p style={{ margin: "20px 0 8px", color: "var(--ink)", fontSize: 13, fontWeight: 700, lineHeight: 1.45 }}>{finishConfirmation.title}</p>
          <p style={{ margin: 0, color: "var(--muted)", fontSize: 10, lineHeight: 1.6 }}>Revise os tempos antes de mover <b style={{ color: "var(--green)" }}>{finishConfirmation.key}</b> para <b style={{ color: "var(--ink)" }}>Revisão PR</b>.</p>
          {!finishConfirmation.bugClassification && <div style={{ marginTop: 16, padding: 13, border: "1px solid var(--line)", borderRadius: 11, background: "var(--surface-soft)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 9 }}>
              <CircleDot size={14} style={{ color: "var(--muted)" }} />
              <div><b style={{ display: "block", fontSize: 10 }}>Classificação do bug (opcional)</b><small style={{ color: "var(--muted)", fontSize: 8 }}>Você pode finalizar a task sem definir uma classificação.</small></div>
            </div>
            <CustomSelect
              value={bugClassificationId}
              onChange={setBugClassificationId}
              disabled={loadingBugClassifications || Boolean(finishing)}
              ariaLabel="Selecionar classificação do bug opcional"
              placeholder={loadingBugClassifications ? "Carregando opções..." : "Sem classificação"}
              options={[
                { value: "", label: "Sem classificação" },
                ...bugClassificationOptions.map((option) => ({ value: option.id, label: option.value }))
              ]}
            />
          </div>}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 11, marginTop: 18 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 7, padding: 13, border: "1px solid var(--line)", borderRadius: 11, background: "var(--surface-soft)" }}>
              <span style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--muted)", fontSize: 9, fontWeight: 800, letterSpacing: ".5px", textTransform: "uppercase" }}><Clock3 size={13} /> Tempo estimado</span>
              <input
                value={finishEstimate}
                onChange={(event) => setFinishEstimate(event.target.value)}
                placeholder="Ex.: 2h"
                disabled={Boolean(finishing)}
                style={{ width: "100%", padding: "9px 10px", border: "1px solid var(--line)", borderRadius: 8, outline: 0, background: "var(--surface)", color: "var(--ink)", fontSize: 13, fontWeight: 800 }}
              />
              <small style={{ color: "var(--muted)", fontSize: 8 }}>Estimativa original no Jira</small>
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 7, padding: 13, border: "1px solid var(--line)", borderRadius: 11, background: "var(--surface-soft)" }}>
              <span style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--muted)", fontSize: 9, fontWeight: 800, letterSpacing: ".5px", textTransform: "uppercase" }}><TimerReset size={13} /> Tempo usado</span>
              <input
                value={finishTimeSpent}
                onChange={(event) => setFinishTimeSpent(event.target.value)}
                placeholder="Ex.: 1h 30m"
                disabled={Boolean(finishing)}
                style={{ width: "100%", padding: "9px 10px", border: "1px solid var(--line)", borderRadius: 8, outline: 0, background: "var(--surface)", color: "var(--ink)", fontSize: 13, fontWeight: 800 }}
              />
              <small style={{ color: "var(--muted)", fontSize: 8 }}>Total desejado; a diferença vira worklog</small>
            </label>
          </div>
          <p style={{ display: "flex", alignItems: "center", gap: 6, margin: "10px 0 0", color: "var(--muted)", fontSize: 8 }}><AlertTriangle size={11} /> Formatos aceitos: 2h, 1h 30m ou 1d. O tempo usado não pode ser menor que o já registrado.</p>
          <div className="modal-actions finish-modal-actions">
            <button className="finish-cancel-button" type="button" onClick={() => setFinishConfirmation(null)} disabled={Boolean(finishing)}>Cancelar</button>
            <button className="finish-confirm-button" type="button" onClick={() => finishTask(finishConfirmation)} disabled={Boolean(finishing) || !finishTimeSpent.trim()}>
              {finishing ? <RefreshCw className="spin" size={16} /> : <Check size={16} />}
              {finishing ? "Salvando e finalizando..." : "Confirmar"}
            </button>
          </div>
        </section>
      </div>}

      {estimateTask && <div className="modal-backdrop" onMouseDown={() => !savingEstimate && setEstimateTask(null)}>
        <section className="modal" onMouseDown={(event) => event.stopPropagation()} style={{ width: "min(440px, 100%)" }}>
          <div className="modal-head">
            <div className="modal-icon"><Clock3 size={20} /></div>
            <div><p className="eyebrow">CONTROLE DE TEMPO</p><h2>Informar tempo estimado</h2></div>
            <button type="button" onClick={() => setEstimateTask(null)} disabled={savingEstimate} aria-label="Fechar">×</button>
          </div>
          <p className="modal-intro">Defina a estimativa original de <b style={{ color: "var(--green)" }}>{estimateTask.key}</b>. O valor será salvo no Jira.</p>
          <label className="estimate-field">
            <span>Tempo estimado</span>
            <input autoFocus value={estimateDraft} onChange={(event) => setEstimateDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void saveTaskEstimate(); }} placeholder="Ex.: 2h, 1h 30m ou 1d" disabled={savingEstimate} />
            <small>Formatos aceitos: 2h, 1h 30m ou 1d.</small>
          </label>
          <div className="modal-actions finish-modal-actions">
            <button className="finish-cancel-button" type="button" onClick={() => setEstimateTask(null)} disabled={savingEstimate}>Cancelar</button>
            <button className="finish-confirm-button" type="button" onClick={() => void saveTaskEstimate()} disabled={savingEstimate || !estimateDraft.trim()}>
              {savingEstimate ? <RefreshCw className="spin" size={16} /> : <Save size={16} />}
              {savingEstimate ? "Salvando..." : "Salvar estimativa"}
            </button>
          </div>
        </section>
      </div>}

      {taskModal && <div className="modal-backdrop" onMouseDown={closeTaskModal}>
        <section className="modal" onMouseDown={(event) => event.stopPropagation()} style={{ width: "min(680px, 100%)" }}>
          <div className="modal-head">
            <div className="modal-icon">
              {taskModal.kind === "details" ? <CircleDot size={20} /> : taskModal.kind === "description" ? <FileText size={20} /> : taskModal.kind === "implementation" ? <Code2 size={20} /> : taskModal.kind === "comments" ? <MessageSquare size={20} /> : <Paperclip size={20} />}
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 7 }}>
                <span style={{ color: "#799087", fontSize: 10, fontWeight: 800, letterSpacing: 1.7 }}>{taskModal.task.key}</span>
                <CopyTaskKeyButton taskKey={taskModal.task.key} />
              </div>
              <h2>{taskModal.kind === "details" ? "Detalhes da task" : taskModal.kind === "description" ? "Descrição" : taskModal.kind === "implementation" ? "Implementação" : taskModal.kind === "comments" ? "Comentários" : "Anexos"}</h2>
            </div>
            <button onClick={closeTaskModal} aria-label={previousTaskModal ? "Voltar ao modal anterior" : "Fechar"}>{previousTaskModal ? "←" : "×"}</button>
          </div>
          {taskModal.kind === "details" && <div style={{ marginTop: 20 }}>
            <h3 style={{ margin: 0, font: "700 17px/1.4 var(--font-display)", color: "var(--ink)" }}>{taskModal.task.title}</h3>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginTop: 12 }}>
              {[taskModal.task.status, taskModal.task.type, taskModal.task.priority, taskModal.task.assignee].filter(Boolean).map((value, index) => (
                <span key={`${value}-${index}`} style={{ padding: "5px 8px", borderRadius: 7, background: "var(--surface-soft)", color: "var(--muted)", fontSize: 9, fontWeight: 700 }}>{value}</span>
              ))}
            </div>
            <div style={{ marginTop: 12 }}><RejectionMetrics task={taskModal.task} /></div>
            <section style={{ marginTop: 18, paddingTop: 16, borderTop: "1px solid var(--line)" }}>
              <b style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: 1, color: "var(--muted)" }}>Descrição</b>
              <div style={{ marginTop: 10 }}><FormattedDescription text={taskModal.task.description} /></div>
            </section>
            {(loadingTaskBranches || taskBranches.length > 0 || branchResult || inProgressTaskIds.has(taskModal.task.id)) && <section style={{ marginTop: 18, padding: "13px", border: "1px solid var(--line)", borderRadius: 10, background: "var(--surface-soft)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <GitBranch size={15} style={{ color: "var(--green)" }} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <b style={{ display: "block", color: "var(--ink)", fontSize: 10 }}>Branch vinculada</b>
                  <span title={taskBranches[0]?.name} style={{ display: "block", marginTop: 2, overflow: "hidden", color: "var(--muted)", font: "10px/1.4 ui-monospace,SFMono-Regular,Consolas,monospace", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {loadingTaskBranches ? "Consultando Jira..." : taskBranches[0]?.name ?? "Nenhuma branch vinculada"}
                  </span>
                </div>
                {taskBranches[0] && <button
                  type="button"
                  onClick={() => activeProjectBranch !== taskBranches[0].name && activateTaskBranch(taskModal.task, taskBranches[0].name)}
                  disabled={activeProjectBranch === taskBranches[0].name || activatingBranch !== null}
                  style={{ display: "flex", alignItems: "center", gap: 6, padding: "9px 11px", border: 0, borderRadius: 8, background: "var(--green)", color: "#fff", fontSize: 10, fontWeight: 700, cursor: activatingBranch ? "wait" : "pointer", opacity: activatingBranch ? .7 : 1 }}
                >
                  {activatingBranch ? <RefreshCw className="spin" size={14} /> : activeProjectBranch === taskBranches[0].name ? <Check size={14} /> : <GitBranch size={14} />}
                  {activatingBranch ? "Ativando..." : activeProjectBranch === taskBranches[0].name ? "Branch ativada" : "Ativar Branch"}
                </button>}
                {!loadingTaskBranches && taskBranches.length === 0 && inProgressTaskIds.has(taskModal.task.id) && <button
                  type="button"
                  onClick={() => prepareTaskBranch(taskModal.task)}
                  disabled={generatingBranchName}
                  style={{ display: "flex", alignItems: "center", gap: 6, padding: "9px 11px", border: 0, borderRadius: 8, background: "var(--green)", color: "#fff", fontSize: 10, fontWeight: 700, cursor: generatingBranchName ? "wait" : "pointer", opacity: generatingBranchName ? .7 : 1 }}
                >
                  {generatingBranchName ? <RefreshCw className="spin" size={14} /> : <Plus size={14} />}
                  {generatingBranchName ? "Gerando nome..." : "Criar Branch"}
                </button>}
              </div>
              {branchResult && <p role="status" style={{ margin: "9px 0 0", color: "var(--muted)", fontSize: 9, lineHeight: 1.5 }}>{branchResult}</p>}
            </section>}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 18, paddingTop: 16, borderTop: "1px solid var(--line)" }}>
              <button type="button" onClick={() => openNestedTaskModal({ kind: "comments", task: taskModal.task })} style={{ display: "flex", alignItems: "center", gap: 6, padding: "9px 11px", border: "1px solid var(--line)", borderRadius: 8, background: "var(--surface-soft)", color: "var(--ink)", fontSize: 10, fontWeight: 700, cursor: "pointer" }}><MessageSquare size={14} /> Comentários {taskModal.task.comments?.length ?? 0}</button>
              <button type="button" onClick={() => openImplementationModal(taskModal.task, true)} style={{ display: "flex", alignItems: "center", gap: 6, padding: "9px 11px", border: "1px solid var(--line)", borderRadius: 8, background: "var(--surface-soft)", color: "var(--ink)", fontSize: 10, fontWeight: 700, cursor: "pointer" }}><Code2 size={14} /> Implementação</button>
              <button type="button" onClick={() => openNestedTaskModal({ kind: "attachments", task: taskModal.task })} style={{ display: "flex", alignItems: "center", gap: 6, padding: "9px 11px", border: "1px solid var(--line)", borderRadius: 8, background: "var(--surface-soft)", color: "var(--ink)", fontSize: 10, fontWeight: 700, cursor: "pointer" }}><Paperclip size={14} /> Anexos {taskModal.task.attachments?.length ?? 0}</button>
              {taskModal.task.latestPullRequest && <a href={taskModal.task.latestPullRequest.url} target="_blank" rel="noopener noreferrer" title={taskModal.task.latestPullRequest.title} style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: "auto", padding: "9px 11px", border: "1px solid var(--line)", borderRadius: 8, background: "var(--surface-soft)", color: "var(--green)", fontSize: 10, fontWeight: 700, textDecoration: "none" }}><GitPullRequest size={14} /> Ver PR</a>}
              <a href={`${jiraBaseUrl}/browse/${encodeURIComponent(taskModal.task.key)}`} target="_blank" rel="noopener noreferrer" style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: taskModal.task.latestPullRequest ? 0 : "auto", padding: "9px 12px", borderRadius: 8, background: "var(--green)", color: "#fff", fontSize: 10, fontWeight: 700, textDecoration: "none" }}><ExternalLink size={14} /> Abrir no Jira</a>
            </div>
          </div>}
          {taskModal.kind === "description" && <>
            <div style={{ margin: "20px 0" }}><FormattedDescription text={taskModal.task.description} /></div>
            <div className="modal-actions" style={{ justifyContent: "flex-end", paddingTop: 14, borderTop: "1px solid var(--line)" }}>
              <button onClick={() => generatePrompt(taskModal.task)} disabled={generatingPrompt}>
                {generatingPrompt ? <RefreshCw className="spin" size={17} /> : <Sparkles size={17} />}
                {generatingPrompt ? "Gerando prompt..." : "Gerar prompt para o Codex"}
              </button>
            </div>
          </>}
          {taskModal.kind === "implementation" && <div style={{ marginTop: 20 }}>
            {taskModal.task.canEditImplementation ? <>
              <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 10, color: "var(--green)", fontSize: 10, fontWeight: 700 }}><Code2 size={14} /> Você é o responsável e pode editar este campo.</div>
              <label style={{ display: "flex", flexDirection: "column", gap: 7, marginBottom: 12, padding: 13, border: "1px solid var(--line)", borderRadius: 11, background: "var(--surface-soft)" }}>
                <span style={{ color: "var(--muted)", fontSize: 9, fontWeight: 800, letterSpacing: ".7px", textTransform: "uppercase" }}>Classificação do bug</span>
                <CustomSelect
                  value={bugClassificationId}
                  onChange={setBugClassificationId}
                  disabled={loadingBugClassifications || savingImplementation}
                  ariaLabel="Selecionar classificação do bug"
                  placeholder={loadingBugClassifications ? "Carregando opções..." : "Selecione a classificação"}
                  options={[
                    { value: "", label: "Sem classificação", description: "Nenhuma categoria definida" },
                    ...bugClassificationOptions.map((option) => ({ value: option.id, label: option.value }))
                  ]}
                />
              </label>
              <div style={{ position: "relative", marginBottom: 12, padding: 13, border: "1px solid var(--line)", borderRadius: 11, background: "var(--surface-soft)" }}>
                <span style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 9, color: "var(--muted)", fontSize: 9, fontWeight: 800, letterSpacing: ".7px", textTransform: "uppercase" }}>
                  <Link2 size={13} /> Task causadora · is caused by
                </span>
                {(taskModal.task.causedByTasks?.length ?? 0) > 0 && <div style={{ display: "grid", gap: 7, marginBottom: 9 }}>
                  {taskModal.task.causedByTasks?.map((linkedTask) => (
                    <a key={linkedTask.key} href={`${jiraBaseUrl}/browse/${encodeURIComponent(linkedTask.key)}`} target="_blank" rel="noopener noreferrer" style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", maxWidth: "100%", minWidth: 0, overflow: "hidden", padding: "8px 10px", border: "1px solid var(--line)", borderRadius: 8, color: "var(--ink)", textDecoration: "none", background: "var(--surface)" }}>
                      <Link2 size={13} color="var(--green)" style={{ flexShrink: 0 }} />
                      <span style={{ minWidth: 0, width: 0, flex: "1 1 0" }}><b style={{ display: "block", color: "var(--green)", fontSize: 10 }}>{linkedTask.key}</b><small title={linkedTask.title} style={{ display: "block", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--muted)" }}>{linkedTask.title}</small></span>
                      {linkedTask.status && <small style={{ flexShrink: 0, maxWidth: 110, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", padding: "3px 6px", borderRadius: 6, background: "var(--surface-soft)", color: "var(--muted)", fontWeight: 700 }}>{linkedTask.status}</small>}
                      <ExternalLink size={12} style={{ flexShrink: 0 }} />
                    </a>
                  ))}
                </div>}
                {selectedCausedByTask ? <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 10px", border: "1px solid color-mix(in srgb, var(--green) 55%, var(--line))", borderRadius: 8, background: "var(--surface)" }}>
                  <Check size={14} color="var(--green)" />
                  <span style={{ minWidth: 0, flex: 1 }}><b style={{ display: "block", color: "var(--green)", fontSize: 10 }}>{selectedCausedByTask.key}</b><small style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--muted)" }}>{selectedCausedByTask.title}</small></span>
                  <button type="button" onClick={() => { setSelectedCausedByTask(null); setCausedByQuery(""); setCausedByResults([]); }} aria-label="Remover task selecionada" style={{ display: "grid", placeItems: "center", width: 27, height: 27, padding: 0, border: "1px solid var(--line)", borderRadius: 7, background: "var(--surface-soft)", color: "var(--muted)", cursor: "pointer" }}><X size={13} /></button>
                </div> : <>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 10px", border: "1px solid var(--line)", borderRadius: 8, background: "var(--surface)" }}>
                    {searchingCausedBy ? <RefreshCw className="spin" size={14} color="var(--green)" /> : <Search size={14} color="var(--muted)" />}
                    <input value={causedByQuery} onChange={(event) => { setCausedByQuery(event.target.value); if (event.target.value.trim().length < 2) setCausedByResults([]); }} placeholder="Busque pela chave ou título da task" disabled={savingImplementation} style={{ width: "100%", padding: "10px 0", border: 0, outline: 0, background: "transparent", color: "var(--ink)", fontSize: 11 }} />
                  </div>
                  {causedByQuery.trim().length >= 2 && !searchingCausedBy && <div style={{ display: "grid", gap: 4, maxHeight: 210, overflowY: "auto", marginTop: 6, padding: 5, border: "1px solid var(--line)", borderRadius: 9, background: "var(--surface)", boxShadow: "0 12px 28px rgba(0,0,0,.18)" }}>
                    {causedByResults.length > 0 ? causedByResults.map((result) => (
                      <button key={result.key} type="button" onClick={() => { setSelectedCausedByTask(result); setCausedByQuery(result.key); setCausedByResults([]); }} style={{ display: "flex", alignItems: "center", gap: 9, width: "100%", padding: "9px", border: 0, borderRadius: 7, background: "transparent", color: "var(--ink)", textAlign: "left", cursor: "pointer" }}>
                        <Link2 size={13} color="var(--green)" />
                        <span style={{ minWidth: 0, flex: 1 }}><b style={{ display: "block", color: "var(--green)", fontSize: 10 }}>{result.key}</b><small style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--muted)" }}>{result.title}</small></span>
                        {result.status && <small style={{ color: "var(--muted)", fontWeight: 700 }}>{result.status}</small>}
                      </button>
                    )) : <small style={{ padding: 10, color: "var(--muted)", textAlign: "center" }}>Nenhuma task encontrada.</small>}
                  </div>}
                </>}
                <small style={{ display: "block", marginTop: 7, color: "var(--muted)", fontSize: 8 }}>Informe a task que originou este bug. Vínculos existentes serão preservados.</small>
              </div>
              <div style={{ overflow: "hidden", border: "1px solid var(--line)", borderRadius: 11, background: "var(--surface-soft)" }}>
                <div role="toolbar" aria-label="Formatação da implementação" style={{ display: "flex", flexWrap: "wrap", gap: 4, padding: 7, borderBottom: "1px solid var(--line)", background: "var(--surface)" }}>
                  {[
                    { command: "bold", label: "Negrito", icon: <Bold size={14} /> },
                    { command: "italic", label: "Itálico", icon: <Italic size={14} /> },
                    { command: "formatBlock", value: "p", label: "Parágrafo", icon: <Pilcrow size={14} /> },
                    { command: "formatBlock", value: "h3", label: "Título", icon: <b style={{ fontSize: 12 }}>H</b> },
                    { command: "insertUnorderedList", label: "Lista com marcadores", icon: <List size={14} /> },
                    { command: "insertOrderedList", label: "Lista numerada", icon: <ListOrdered size={14} /> }
                  ].map((item) => (
                    <button key={`${item.command}-${item.value ?? ""}`} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => formatImplementation(item.command, item.value)} title={item.label} aria-label={item.label} disabled={savingImplementation} style={{ display: "grid", placeItems: "center", width: 30, height: 28, padding: 0, border: "1px solid var(--line)", borderRadius: 7, background: "var(--surface-soft)", color: "var(--ink)", cursor: "pointer" }}>
                      {item.icon}
                    </button>
                  ))}
                </div>
                <div
                  ref={implementationEditorRef}
                  contentEditable={!savingImplementation}
                  suppressContentEditableWarning
                  onInput={(event) => {
                    setImplementationDraft(event.currentTarget.innerText);
                  }}
                  data-placeholder="Descreva a análise e o que foi implementado..."
                  aria-label="Implementação"
                  style={{ minHeight: 290, maxHeight: 520, overflowY: "auto", padding: 15, outline: 0, color: "var(--ink)", font: "11px/1.65 var(--font-body)", whiteSpace: "normal" }}
                />
              </div>
              <div className="modal-actions">
                <span>{implementationDraft.length.toLocaleString("pt-BR")} / 30.000 caracteres</span>
                <button onClick={() => saveImplementation(taskModal.task)} disabled={savingImplementation || loadingBugClassifications || Boolean(bugClassificationError)}>
                  {savingImplementation ? <RefreshCw className="spin" size={16} /> : <Save size={16} />}
                  {savingImplementation ? "Salvando..." : "Salvar implementação"}
                </button>
              </div>
            </> : <>
              <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 14, padding: "9px 11px", borderRadius: 9, background: "var(--surface-soft)", color: "var(--muted)", fontSize: 10 }}><Lock size={14} /> Somente {taskModal.task.assignee || "o responsável"} pode editar este campo.</div>
              <div style={{ marginBottom: 16, padding: "11px 13px", border: "1px solid var(--line)", borderRadius: 10, background: "var(--surface-soft)" }}>
                <small style={{ display: "block", marginBottom: 5, color: "var(--muted)", fontSize: 8, fontWeight: 800, letterSpacing: ".7px", textTransform: "uppercase" }}>Classificação do bug</small>
                <b style={{ color: "var(--ink)", fontSize: 11 }}>{taskModal.task.bugClassification?.value || "Sem classificação"}</b>
              </div>
              <div style={{ marginBottom: 16, padding: "11px 13px", border: "1px solid var(--line)", borderRadius: 10, background: "var(--surface-soft)" }}>
                <small style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 7, color: "var(--muted)", fontSize: 8, fontWeight: 800, letterSpacing: ".7px", textTransform: "uppercase" }}><Link2 size={11} /> Task causadora · is caused by</small>
                {(taskModal.task.causedByTasks?.length ?? 0) > 0 ? <div style={{ display: "grid", gap: 6 }}>
                  {taskModal.task.causedByTasks?.map((linkedTask) => <a key={linkedTask.key} href={`${jiraBaseUrl}/browse/${encodeURIComponent(linkedTask.key)}`} target="_blank" rel="noopener noreferrer" style={{ display: "flex", alignItems: "center", gap: 7, width: "100%", minWidth: 0, overflow: "hidden", color: "var(--ink)", textDecoration: "none", fontSize: 10 }}><b style={{ flexShrink: 0, color: "var(--green)" }}>{linkedTask.key}</b><span title={linkedTask.title} style={{ minWidth: 0, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{linkedTask.title}</span><ExternalLink size={11} style={{ flexShrink: 0 }} /></a>)}
                </div> : <span style={{ color: "var(--muted)", fontSize: 10 }}>Nenhuma task vinculada.</span>}
              </div>
              <FormattedImplementation task={taskModal.task} />
            </>}
          </div>}
          {taskModal.kind === "comments" && <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 20, maxHeight: 460, overflowY: "auto" }}>
            {taskModal.task.comments?.length ? [...taskModal.task.comments]
              .sort((a, b) => new Date(b.created).getTime() - new Date(a.created).getTime())
              .map((comment) => (
              <article key={comment.id} style={{ padding: 14, border: "1px solid var(--line)", borderRadius: 11, background: "var(--surface-soft)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                  <b style={{ fontSize: 11 }}>{comment.author}</b>
                  <time dateTime={comment.created} style={{ marginLeft: "auto", color: "var(--muted)", fontSize: 9 }}>{formatCommentDate(comment.created)}</time>
                  <button
                    type="button"
                    onClick={() => likeJiraComment(taskModal.task, comment)}
                    disabled={comment.likedByCurrentUser || likingCommentId === comment.id}
                    aria-label={`Curtir comentário de ${comment.author}`}
                    title={comment.likedByCurrentUser ? "Comentário curtido no Jira" : "Curtir comentário no Jira"}
                    style={{ width: 27, height: 27, display: "grid", placeItems: "center", padding: 0, border: "1px solid var(--line)", borderRadius: 7, background: comment.likedByCurrentUser ? "var(--green)" : "var(--surface)", color: comment.likedByCurrentUser ? "#fff" : "var(--muted)", cursor: comment.likedByCurrentUser ? "default" : "pointer", opacity: likingCommentId === comment.id ? .65 : 1 }}
                  >
                    {likingCommentId === comment.id ? <RefreshCw className="spin" size={13} /> : <ThumbsUp size={13} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => copyComment(comment.id, comment.body)}
                    aria-label="Copiar conteúdo do comentário"
                    title={copiedCommentId === comment.id ? "Comentário copiado" : "Copiar comentário"}
                    style={{ width: 27, height: 27, display: "grid", placeItems: "center", padding: 0, border: "1px solid var(--line)", borderRadius: 7, background: "var(--surface)", color: copiedCommentId === comment.id ? "var(--green)" : "var(--muted)", cursor: "pointer" }}
                  >
                    {copiedCommentId === comment.id ? <Check size={13} /> : <Copy size={13} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReplyingToCommentId((current) => current === comment.id ? null : comment.id);
                      setReplyText("");
                    }}
                    aria-label={`Responder comentário de ${comment.author}`}
                    title="Responder comentário"
                    style={{ width: 27, height: 27, display: "grid", placeItems: "center", padding: 0, border: "1px solid var(--line)", borderRadius: 7, background: replyingToCommentId === comment.id ? "var(--green)" : "var(--surface)", color: replyingToCommentId === comment.id ? "#fff" : "var(--muted)", cursor: "pointer" }}
                  >
                    <Reply size={13} />
                  </button>
                </div>
                <p style={{ margin: 0, color: "var(--muted)", fontSize: 12, lineHeight: 1.55, whiteSpace: "pre-wrap" }}>{comment.body || "Comentário sem texto."}</p>
                {replyingToCommentId === comment.id && <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--line)" }}>
                  <label style={{ display: "block", marginBottom: 6, color: "var(--muted)", fontSize: 9, fontWeight: 700 }}>Responder para {comment.author}</label>
                  <textarea
                    autoFocus
                    value={replyText}
                    onChange={(event) => setReplyText(event.target.value)}
                    placeholder="Digite sua resposta..."
                    rows={4}
                    maxLength={10000}
                    style={{ width: "100%", resize: "vertical", padding: 11, border: "1px solid var(--line)", borderRadius: 9, outline: 0, background: "var(--surface)", color: "var(--ink)", font: "11px/1.5 var(--font-body)" }}
                  />
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 7, marginTop: 8 }}>
                    <button type="button" onClick={() => { setReplyingToCommentId(null); setReplyText(""); }} disabled={sendingReply} style={{ padding: "8px 11px", border: "1px solid var(--line)", borderRadius: 8, background: "transparent", color: "var(--muted)", fontSize: 9, fontWeight: 700, cursor: "pointer" }}>Cancelar</button>
                    <button type="button" onClick={() => sendCommentReply(taskModal.task, comment)} disabled={sendingReply || !replyText.trim()} style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 11px", border: 0, borderRadius: 8, background: "var(--green)", color: "#fff", fontSize: 9, fontWeight: 700, cursor: "pointer", opacity: sendingReply || !replyText.trim() ? .6 : 1 }}>
                      {sendingReply ? <RefreshCw className="spin" size={13} /> : <Send size={13} />}
                      {sendingReply ? "Enviando..." : "Responder"}
                    </button>
                  </div>
                </div>}
              </article>
            )) : <p className="empty-small">Nenhum comentário nesta tarefa.</p>}
          </div>}
          {taskModal.kind === "attachments" && <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 20 }}>
            {taskModal.task.attachments?.some(isImageAttachment) && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10 }}>
                {taskModal.task.attachments.filter(isImageAttachment).map((attachment) => (
                  <button key={attachment.id} type="button" onClick={() => openAttachment(attachment)} style={{ minWidth: 0, padding: 0, overflow: "hidden", border: "1px solid var(--line)", borderRadius: 11, background: "var(--surface-soft)", color: "var(--ink)", textAlign: "left", cursor: "pointer" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/attachments/${encodeURIComponent(attachment.id)}`} alt={attachment.filename} loading="lazy" style={{ display: "block", width: "100%", height: 116, objectFit: "cover", borderBottom: "1px solid var(--line)", background: "var(--surface)" }} />
                    <span style={{ display: "block", padding: "9px 10px" }}>
                      <b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 10 }}>{attachment.filename}</b>
                      <small style={{ color: "var(--muted)", fontSize: 8 }}>{formatFileSize(attachment.size)}</small>
                    </span>
                  </button>
                ))}
              </div>
            )}
            {taskModal.task.attachments?.filter((attachment) => !isImageAttachment(attachment)).map((attachment) => (
              <button key={attachment.id} type="button" onClick={() => openAttachment(attachment)} style={{ display: "grid", width: "100%", gridTemplateColumns: "36px 1fr auto", alignItems: "center", gap: 11, padding: 12, border: "1px solid var(--line)", borderRadius: 11, background: "var(--surface-soft)", color: "var(--ink)", textAlign: "left", cursor: "pointer" }}>
                <span className="summary-icon"><Paperclip size={16} /></span>
                <span style={{ minWidth: 0 }}><b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", fontSize: 11 }}>{attachment.filename}</b><small style={{ color: "var(--muted)", fontSize: 9 }}>{formatFileSize(attachment.size)} · {attachment.author}</small></span>
                <ExternalLink size={15} style={{ color: "var(--muted)" }} />
              </button>
            ))}
            {!taskModal.task.attachments?.length && <p className="empty-small">Nenhum anexo nesta tarefa.</p>}
          </div>}
        </section>
      </div>}

      {proposedBranch && <div className="modal-backdrop" onMouseDown={() => !creatingBranch && setProposedBranch(null)} style={{ zIndex: 70 }}>
        <section className="modal finish-confirm-modal" onMouseDown={(event) => event.stopPropagation()}>
          <div className="modal-head">
            <div className="modal-icon"><GitBranch size={20} /></div>
            <div><p className="eyebrow">CONFIRMAR OPERAÇÃO GIT</p><h2>Criar branch da task</h2></div>
            <button onClick={() => setProposedBranch(null)} disabled={creatingBranch} aria-label="Fechar">×</button>
          </div>
          <p style={{ margin: "18px 0 8px", color: "var(--muted)", fontSize: 11, lineHeight: 1.6 }}>
            A aplicação mudará para <b>master</b>, executará <b>pull --ff-only</b> e criará a branch abaixo. O repositório precisa estar sem alterações locais.
          </p>
          <div style={{ padding: 12, border: "1px solid var(--line)", borderRadius: 9, background: "var(--surface-soft)", color: "var(--ink)", font: "10px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace", overflowWrap: "anywhere" }}>
            {proposedBranch.name}
          </div>
          <div className="modal-actions" style={{ marginTop: 18 }}>
            <button type="button" onClick={() => setProposedBranch(null)} disabled={creatingBranch} style={{ background: "var(--surface-soft)", color: "var(--muted)" }}>Cancelar</button>
            <button type="button" onClick={confirmCreateTaskBranch} disabled={creatingBranch}>
              {creatingBranch ? <RefreshCw className="spin" size={16} /> : <GitBranch size={16} />}
              {creatingBranch ? "Atualizando master e criando..." : "Confirmar e criar"}
            </button>
          </div>
        </section>
      </div>}

      {attachmentPreview && <div className="modal-backdrop" onMouseDown={() => setAttachmentPreview(null)} style={{ zIndex: 60 }}>
        <section className="modal" onMouseDown={(event) => event.stopPropagation()} style={{ width: "min(940px, 100%)" }}>
          <div className="modal-head">
            <div className="modal-icon"><Paperclip size={20} /></div>
            <div style={{ minWidth: 0 }}>
              <p className="eyebrow">VISUALIZAR ANEXO</p>
              <h2 style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{attachmentPreview.filename}</h2>
            </div>
            <button onClick={() => setAttachmentPreview(null)} aria-label="Fechar">×</button>
          </div>
          <div style={{ marginTop: 18, minHeight: 180, maxHeight: "68vh", overflow: "auto", border: "1px solid var(--line)", borderRadius: 12, background: "var(--surface-soft)" }}>
            {isImageAttachment(attachmentPreview) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/attachments/${encodeURIComponent(attachmentPreview.id)}`} alt={attachmentPreview.filename} style={{ display: "block", maxWidth: "100%", maxHeight: "68vh", margin: "auto", objectFit: "contain" }} />
            ) : attachmentPreview.mimeType.startsWith("text/") || /\.(csv|txt|log|json|xml|md)$/i.test(attachmentPreview.filename) ? (
              attachmentError ? <p className="empty-small">{attachmentError}</p> :
              attachmentText ? <pre style={{ margin: 0, padding: 16, border: 0, maxHeight: "68vh", background: "transparent" }}>{attachmentText}</pre> :
              <p className="empty-small">Carregando anexo...</p>
            ) : (
              <iframe src={`/api/attachments/${encodeURIComponent(attachmentPreview.id)}`} title={attachmentPreview.filename} style={{ display: "block", width: "100%", height: "65vh", border: 0 }} />
            )}
          </div>
          <div className="modal-actions">
            <span>{formatFileSize(attachmentPreview.size)} · {attachmentPreview.mimeType}</span>
            {isImageAttachment(attachmentPreview) && <button onClick={() => copyAttachmentImage(attachmentPreview)} disabled={copyingImage}>
              {imageCopied ? <Check size={17} /> : copyingImage ? <RefreshCw className="spin" size={17} /> : <Copy size={17} />}
              {imageCopied ? "Imagem copiada!" : copyingImage ? "Copiando..." : "Copiar imagem"}
            </button>}
          </div>
        </section>
      </div>}

      {promptOpen && promptTask && <div className="modal-backdrop" onMouseDown={() => setPromptOpen(false)}>
        <section className="modal" onMouseDown={(e) => e.stopPropagation()}>
          <div className="modal-head"><div className="modal-icon"><Sparkles size={20} /></div><div><p className="eyebrow">PRONTO PARA USAR</p><h2>Prompt otimizado</h2></div><button onClick={() => setPromptOpen(false)}>×</button></div>
          <p className="modal-intro">Contexto da tarefa transformado em instruções claras para o Codex.</p>
          <pre>{generatedPrompt}</pre>
          <div className="modal-actions"><span>{generatedPrompt.length} caracteres</span><button onClick={copyPrompt}>{copied ? <Check size={17} /> : <Copy size={17} />}{copied ? "Copiado!" : "Copiar prompt"}</button></div>
        </section>
      </div>}

      {alarmRinging && <div className="modal-backdrop" style={{ zIndex: 100 }}>
        <section className="modal alarm-modal" role="alertdialog" aria-modal="true" aria-labelledby="alarm-title">
          <div className="modal-head">
            <div className="modal-icon alarm-modal-icon"><AlarmClock size={22} /></div>
            <div><p className="eyebrow">TEMPO ESGOTADO</p><h2 id="alarm-title">Despertador tocando</h2></div>
          </div>
          <p className="modal-intro">O alarme continuará tocando até você confirmar o desligamento.</p>
          <div className="modal-actions alarm-modal-actions">
            <button type="button" onClick={confirmAlarm}><Check size={17} />Desligar alarme</button>
          </div>
        </section>
      </div>}

      <aside className="alarm-control" aria-label="Despertador">
        {alarmOpen && <div className="alarm-panel">
          <div className="alarm-panel-head"><div><small>DESPERTADOR</small><strong>Programar alarme</strong></div><button type="button" onClick={() => setAlarmOpen(false)} aria-label="Fechar"><X size={16} /></button></div>
          <div className="alarm-quick-actions">
            <button type="button" onClick={() => scheduleAlarm(Date.now() + 30 * 60_000)}>30 min</button>
            <button type="button" onClick={() => scheduleAlarm(Date.now() + 60 * 60_000)}>1 h</button>
            <button type="button" onClick={() => scheduleAlarm(Date.now() + 90 * 60_000)}>1 h 30</button>
          </div>
          <div className="alarm-time-row">
            <input type="time" value={alarmTime} onChange={(event) => setAlarmTime(event.target.value)} aria-label="Horário fixo do despertador" />
            <button type="button" onClick={scheduleAlarmAtTime} disabled={!alarmTime}>Definir</button>
          </div>
          {alarmTarget && <button type="button" className="alarm-cancel" onClick={cancelAlarm}>Cancelar despertador atual</button>}
        </div>}
        <button type="button" className={`alarm-trigger ${alarmTarget ? "active" : ""}`} onClick={() => setAlarmOpen((current) => !current)} aria-expanded={alarmOpen}>
          <span><AlarmClock size={19} /></span>
          <div><small>DESPERTADOR</small><strong>{alarmTarget ? new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(alarmTarget) : "Programar"}</strong></div>
        </button>
      </aside>

      <aside className="water-control" aria-label="Controle de consumo de água">
        <div className="water-actions">
          <button type="button" onClick={() => changeWater(-500)} disabled={waterMl === 0} aria-label="Remover 500 ml de água" title="Remover 500 ml">
            <Minus size={15} />
          </button>
          <button type="button" onClick={() => changeWater(500)} aria-label="Adicionar 500 ml de água" title="Adicionar 500 ml">
            <Plus size={15} />
          </button>
        </div>
        <div className="water-total" tabIndex={0}>
          <span><Droplets size={19} /></span>
          <div>
            <small>ÁGUA</small>
            <strong>{new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(waterMl / 1000)} L</strong>
          </div>
        </div>
      </aside>

      <button type="button" className="notes-trigger" onClick={() => setNotesOpen(true)} aria-label="Abrir anotações">
        <NotebookPen size={19} />
        <span>Anotações</span>
      </button>

      {notesOpen && <>
        <div className="notes-backdrop" onMouseDown={() => setNotesOpen(false)} />
        <aside className="notes-panel" aria-label="Painel de anotações">
          <header>
            <div className="notes-panel-icon"><NotebookPen size={20} /></div>
            <div>
              <small>ESPAÇO PESSOAL</small>
              <h2>Anotações</h2>
            </div>
            <button type="button" onClick={() => setNotesOpen(false)} aria-label="Fechar anotações"><X size={19} /></button>
          </header>
          <p>Suas anotações são salvas automaticamente neste navegador.</p>
          <textarea
            autoFocus
            value={notes}
            onChange={(event) => updateNotes(event.target.value)}
            onBlur={() => notes.trim() && notifySuccess("Anotações salvas neste navegador.")}
            placeholder="Escreva suas anotações aqui..."
            aria-label="Suas anotações"
          />
          <footer><Save size={12} /> Salvo automaticamente</footer>
        </aside>
      </>}
    </main>
  );
}

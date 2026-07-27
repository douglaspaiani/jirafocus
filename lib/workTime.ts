export type WorkWindow = [number, number];

export const DEFAULT_WORK_SCHEDULE: WorkWindow[] = [
  [9 * 60, 12 * 60],
  [13 * 60, 18 * 60]
];

export function parseWorkSchedule(value?: string): WorkWindow[] {
  if (!value?.trim()) return DEFAULT_WORK_SCHEDULE;
  const windows = value.split(",").map((range) => {
    const match = range.trim().match(/^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/);
    if (!match) throw new Error(`Horário inválido em WORK_SCHEDULE: "${range.trim()}". Use HH:mm-HH:mm.`);
    const start = Number(match[1]) * 60 + Number(match[2]);
    const end = Number(match[3]) * 60 + Number(match[4]);
    if (end <= start) throw new Error(`A faixa "${range.trim()}" deve terminar depois de começar.`);
    return [start, end] as WorkWindow;
  }).sort((a, b) => a[0] - b[0]);
  windows.forEach((window, index) => {
    if (index && window[0] < windows[index - 1][1]) {
      throw new Error("As faixas de WORK_SCHEDULE não podem se sobrepor.");
    }
  });
  return windows;
}

export function formatWorkSchedule(schedule: WorkWindow[]) {
  const time = (minutes: number) =>
    `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  return schedule.map(([start, end]) => `${time(start)}–${time(end)}`).join(" · ");
}

export function localDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function previousWorkday(date = new Date()) {
  const result = new Date(date);
  do result.setDate(result.getDate() - 1);
  while (result.getDay() === 0 || result.getDay() === 6);
  return localDateKey(result);
}

export function isWorkTime(date = new Date(), schedule = DEFAULT_WORK_SCHEDULE) {
  if (date.getDay() === 0 || date.getDay() === 6) return false;
  const minute = date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
  return schedule.some(([start, end]) => minute >= start && minute < end);
}

export function workSecondsBetween(fromMs: number, toMs: number, schedule = DEFAULT_WORK_SCHEDULE) {
  if (toMs <= fromMs) return 0;
  let total = 0;
  const cursor = new Date(fromMs);
  cursor.setHours(0, 0, 0, 0);
  const last = new Date(toMs);
  last.setHours(0, 0, 0, 0);

  while (cursor <= last) {
    if (cursor.getDay() !== 0 && cursor.getDay() !== 6) {
      for (const [start, end] of schedule) {
        const a = new Date(cursor);
        const b = new Date(cursor);
        a.setHours(Math.floor(start / 60), start % 60, 0, 0);
        b.setHours(Math.floor(end / 60), end % 60, 0, 0);
        total += Math.max(0, Math.min(toMs, b.getTime()) - Math.max(fromMs, a.getTime()));
      }
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return Math.floor(total / 1000);
}

export function formatDuration(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

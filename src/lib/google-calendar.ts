import { CATEGORY_META, normalizeAlarmOffset, normalizeCategory, type TaskRecord } from "./tasky-types";

export interface GoogleCalendarEvent {
  id: string;
  summary?: string;
  description?: string;
  htmlLink?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

export async function listGoogleCalendarEvents(
  accessToken: string,
  timeMinIso: string,
  timeMaxIso: string,
): Promise<GoogleCalendarEvent[]> {
  const url = new URL("https://www.googleapis.com/calendar/v3/calendars/primary/events");
  url.searchParams.set("singleEvents", "true");
  url.searchParams.set("orderBy", "startTime");
  url.searchParams.set("maxResults", "40");
  url.searchParams.set("timeMin", timeMinIso);
  url.searchParams.set("timeMax", timeMaxIso);

  const response = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (response.status === 401) {
    throw new Error("CALENDAR_AUTH_EXPIRED");
  }
  if (!response.ok) {
    throw new Error(`Erro ao carregar agenda (${response.status}).`);
  }
  const data = (await response.json()) as { items?: GoogleCalendarEvent[] };
  return data.items ?? [];
}

export async function createGoogleCalendarEventForTask(
  accessToken: string,
  task: TaskRecord,
): Promise<GoogleCalendarEvent> {
  if (!task.dueDate) {
    throw new Error("Defina uma data de prazo antes de enviar para o Google Calendar.");
  }

  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo";
  const categoryLabel = CATEGORY_META[normalizeCategory(task.category)].label;
  const reminderMinutes = normalizeAlarmOffset(task.alarmMinutesBefore);
  const descriptionParts = [
    task.notes.trim(),
    `Categoria: ${categoryLabel}`,
    `Criado pelo Tasky Manager`,
  ].filter(Boolean);

  let startPayload: { dateTime?: string; date?: string; timeZone?: string };
  let endPayload: { dateTime?: string; date?: string; timeZone?: string };

  if (task.dueTime) {
    const startDate = new Date(`${task.dueDate}T${task.dueTime}:00`);
    const endDate = new Date(startDate.getTime() + 45 * 60 * 1000);
    startPayload = { dateTime: startDate.toISOString(), timeZone };
    endPayload = { dateTime: endDate.toISOString(), timeZone };
  } else {
    const nextDay = new Date(`${task.dueDate}T12:00:00`);
    nextDay.setDate(nextDay.getDate() + 1);
    const endDateStr = `${nextDay.getFullYear()}-${String(nextDay.getMonth() + 1).padStart(2, "0")}-${String(nextDay.getDate()).padStart(2, "0")}`;
    startPayload = { date: task.dueDate };
    endPayload = { date: endDateStr };
  }

  const payload = {
    summary: task.title,
    description: descriptionParts.join("\n\n"),
    start: startPayload,
    end: endPayload,
    reminders: {
      useDefault: false,
      overrides: task.dueTime
        ? [
            { method: "popup", minutes: reminderMinutes },
            ...(reminderMinutes > 0 ? [{ method: "popup", minutes: 0 }] : []),
          ]
        : [{ method: "popup", minutes: 480 }],
    },
  };

  const response = await fetch("https://www.googleapis.com/calendar/v3/calendars/primary/events", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (response.status === 401) {
    throw new Error("CALENDAR_AUTH_EXPIRED");
  }
  if (!response.ok) {
    throw new Error(`Erro ao criar evento no Google Calendar (${response.status}).`);
  }
  return (await response.json()) as GoogleCalendarEvent;
}

export async function deleteGoogleCalendarEvent(
  accessToken: string,
  eventId: string,
): Promise<void> {
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  if (response.status === 401) {
    throw new Error("CALENDAR_AUTH_EXPIRED");
  }
  if (!response.ok && response.status !== 404 && response.status !== 410) {
    throw new Error(`Erro ao remover evento (${response.status}).`);
  }
}

// Export task as .ics file with VALARM so iPhone / Android native Calendar rings the device alarm!
export function downloadTaskAlarmICS(task: TaskRecord): void {
  if (!task.dueDate) return;
  const pad = (n: number) => String(n).padStart(2, "0");
  const formatUTC = (d: Date) =>
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;

  const escapeICS = (text: string) =>
    text.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");

  const start = task.dueTime
    ? new Date(`${task.dueDate}T${task.dueTime}:00`)
    : new Date(`${task.dueDate}T09:00:00`);
  const end = new Date(start.getTime() + 45 * 60 * 1000);
  const triggerMin = normalizeAlarmOffset(task.alarmMinutesBefore);
  const trigger = triggerMin === 0 ? "PT0M" : `-PT${triggerMin}M`;

  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Tasky Manager//PT-BR",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${task.id}@tasky-manager`,
    `DTSTAMP:${formatUTC(new Date())}`,
    `DTSTART:${formatUTC(start)}`,
    `DTEND:${formatUTC(end)}`,
    `SUMMARY:${escapeICS(task.title)}`,
    `DESCRIPTION:${escapeICS(task.notes || "Lembrete do Tasky Manager")}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeICS(task.title)}`,
    `TRIGGER:${trigger}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `tasky-alarme-${task.dueDate}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

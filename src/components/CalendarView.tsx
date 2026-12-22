import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import {
  formatDateKey,
  getTodayKey,
  parseDateKey,
  type ProjectRecord,
  type TaskRecord,
} from "@/lib/tasky-types";
import { TaskRow } from "./TaskRow";

interface CalendarViewProps {
  tasks: TaskRecord[];
  projectsById: Map<string, ProjectRecord>;
  onToggleDone: (task: TaskRecord) => void;
  onEditTask: (task: TaskRecord) => void;
  onDeleteTask: (task: TaskRecord) => void;
  onCreateOnDate: (dateKey: string) => void;
}

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export function CalendarView({
  tasks,
  projectsById,
  onToggleDone,
  onEditTask,
  onDeleteTask,
  onCreateOnDate,
}: CalendarViewProps) {
  const todayKey = getTodayKey();
  const [viewMonth, setViewMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(todayKey);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, TaskRecord[]>();
    for (const task of tasks) {
      if (!task.dueDate) continue;
      const list = map.get(task.dueDate) ?? [];
      list.push(task);
      map.set(task.dueDate, list);
    }
    return map;
  }, [tasks]);

  const calendarDays = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ key: string; day: number; inMonth: boolean }> = [];

    const prevMonthLastDay = new Date(year, month, 0).getDate();
    for (let i = firstWeekday - 1; i >= 0; i--) {
      const date = new Date(year, month - 1, prevMonthLastDay - i);
      cells.push({ key: formatDateKey(date), day: date.getDate(), inMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(year, month, d);
      cells.push({ key: formatDateKey(date), day: d, inMonth: true });
    }
    const remainder = cells.length % 7 === 0 ? 0 : 7 - (cells.length % 7);
    for (let d = 1; d <= remainder; d++) {
      const date = new Date(year, month + 1, d);
      cells.push({ key: formatDateKey(date), day: d, inMonth: false });
    }
    return cells;
  }, [viewMonth]);

  const monthLabel = new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
  }).format(viewMonth);

  const selectedTasks = tasksByDate.get(selectedDate) ?? [];
  const selectedParsed = parseDateKey(selectedDate);
  const selectedHeading = selectedParsed
    ? new Intl.DateTimeFormat("pt-BR", {
        weekday: "long",
        day: "numeric",
        month: "long",
      }).format(selectedParsed)
    : selectedDate;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Monthly Grid */}
      <section className="rounded-2xl border border-border bg-card p-4 lg:col-span-7">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold capitalize text-foreground">
            {monthLabel}
          </h2>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                setViewMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
              }
              aria-label="Mês anterior"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                setViewMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                setSelectedDate(todayKey);
              }}
              className="min-h-[40px] rounded-lg px-3 text-xs font-medium text-foreground hover:bg-accent"
            >
              Hoje
            </button>
            <button
              type="button"
              onClick={() =>
                setViewMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
              }
              aria-label="Próximo mês"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-muted-foreground">
          {WEEKDAYS.map((day) => (
            <div key={day} className="py-2">
              {day}
            </div>
          ))}
        </div>

        <div className="mt-1 grid grid-cols-7 gap-1">
          {calendarDays.map((cell) => {
            const list = tasksByDate.get(cell.key) ?? [];
            const pendingCount = list.filter((t) => t.status !== "done").length;
            const isSelected = cell.key === selectedDate;
            const isToday = cell.key === todayKey;
            const hasOverdue = pendingCount > 0 && cell.key < todayKey;

            return (
              <button
                key={cell.key}
                type="button"
                onClick={() => setSelectedDate(cell.key)}
                className={`flex min-h-[48px] flex-col items-center justify-center rounded-xl border text-sm transition-colors sm:min-h-[58px] ${
                  isSelected
                    ? "border-primary bg-primary text-primary-foreground"
                    : isToday
                      ? "border-primary/40 bg-primary/5 text-foreground"
                      : "border-transparent hover:bg-accent text-foreground"
                } ${!cell.inMonth && !isSelected ? "opacity-40" : ""}`}
              >
                <span className="font-mono text-xs font-medium tabular-nums">{cell.day}</span>
                {list.length > 0 && (
                  <span
                    className={`mt-1 font-mono text-[10px] leading-none tabular-nums ${
                      isSelected
                        ? "text-primary-foreground/90"
                        : hasOverdue
                          ? "font-semibold text-red-600 dark:text-red-400"
                          : "text-muted-foreground"
                    }`}
                  >
                    {list.length} {list.length === 1 ? "item" : "itens"}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Selected Day Panel */}
      <section className="flex flex-col gap-3 lg:col-span-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold capitalize text-foreground">
              {selectedHeading}
            </h3>
            <p className="text-xs text-muted-foreground tabular-nums">
              {selectedTasks.length}{" "}
              {selectedTasks.length === 1 ? "tarefa agendada" : "tarefas agendadas"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onCreateOnDate(selectedDate)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-medium text-primary-foreground hover:opacity-90 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Adicionar
          </button>
        </div>

        {selectedTasks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card/50 p-8 text-center">
            <p className="text-sm font-medium text-foreground">Dia livre</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Nenhuma tarefa com prazo para esta data.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {selectedTasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                project={task.projectId ? projectsById.get(task.projectId) : undefined}
                onToggleDone={onToggleDone}
                onEdit={onEditTask}
                onDelete={onDeleteTask}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

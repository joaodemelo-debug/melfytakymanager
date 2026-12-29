import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import {
  formatBRL,
  getTodayIso,
  TAG_META,
  type FinanceTask,
} from "@/lib/finance-types";

interface FinanceCalendarViewProps {
  tasks: FinanceTask[];
  onSelectTask: (task: FinanceTask) => void;
  onCreateOnDate: (isoDate: string) => void;
}

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export function FinanceCalendarView({
  tasks,
  onSelectTask,
  onCreateOnDate,
}: FinanceCalendarViewProps) {
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const todayIso = getTodayIso();

  const tasksByDate = useMemo(() => {
    const map = new Map<string, FinanceTask[]>();
    for (const task of tasks) {
      if (!task.dueDate) continue;
      const list = map.get(task.dueDate) ?? [];
      list.push(task);
      map.set(task.dueDate, list);
    }
    return map;
  }, [tasks]);

  const monthLabel = useMemo(() => {
    return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(
      new Date(viewYear, viewMonth, 1),
    );
  }, [viewYear, viewMonth]);

  const cells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const list: Array<{ iso: string; day: number; inMonth: boolean }> = [];

    for (let i = 0; i < startWeekday; i += 1) {
      list.push({ iso: "", day: 0, inMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const m = String(viewMonth + 1).padStart(2, "0");
      const dayStr = String(d).padStart(2, "0");
      list.push({ iso: `${viewYear}-${m}-${dayStr}`, day: d, inMonth: true });
    }
    return list;
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  return (
    <div className="melfy-glass-card overflow-hidden rounded-2xl">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="font-display text-base font-bold capitalize text-foreground">
          {monthLabel}
        </h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="Mês anterior"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              const t = new Date();
              setViewYear(t.getFullYear());
              setViewMonth(t.getMonth());
            }}
            className="rounded-lg px-2.5 py-1 text-xs font-semibold text-primary hover:bg-accent"
          >
            Hoje
          </button>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Próximo mês"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 border-b border-border/80 text-center text-[11px] font-semibold uppercase text-muted-foreground">
        {WEEKDAYS.map((wd) => (
          <div key={wd} className="py-2">
            {wd}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 divide-x divide-y divide-border/50">
        {cells.map((cell, idx) => {
          if (!cell.inMonth) {
            return <div key={`empty_${idx}`} className="min-h-[82px] bg-muted/10 sm:min-h-[104px]" />;
          }
          const dayTasks = tasksByDate.get(cell.iso) ?? [];
          const isToday = cell.iso === todayIso;
          const totalImpact = dayTasks
            .filter((t) => t.status !== "done")
            .reduce((acc, t) => acc + (t.estimatedImpact || 0), 0);

          return (
            <div
              key={cell.iso}
              className={`group flex min-h-[82px] flex-col p-1.5 sm:min-h-[104px] sm:p-2 ${
                isToday ? "bg-primary/8" : ""
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-xs tabular-nums ${
                    isToday
                      ? "bg-primary font-bold text-primary-foreground"
                      : "text-foreground/85"
                  }`}
                >
                  {cell.day}
                </span>
                <button
                  type="button"
                  onClick={() => onCreateOnDate(cell.iso)}
                  aria-label={`Nova tarefa em ${cell.iso}`}
                  className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground group-hover:opacity-100 focus:opacity-100"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-1 space-y-1 overflow-hidden">
                {dayTasks.slice(0, 3).map((task) => {
                  const tagInfo = TAG_META[task.tag];
                  return (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => onSelectTask(task)}
                      className={`flex w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-left text-[11px] transition-colors hover:bg-accent ${
                        task.status === "done"
                          ? "line-through text-muted-foreground opacity-65"
                          : "text-foreground"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${tagInfo.dotClass}`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{task.title}</span>
                    </button>
                  );
                })}
                {dayTasks.length > 3 && (
                  <p className="px-1 text-[10px] text-muted-foreground">+{dayTasks.length - 3}</p>
                )}
              </div>

              {totalImpact > 0 && (
                <p className="mt-auto hidden pt-1 font-mono text-[10px] text-muted-foreground tabular-nums sm:block">
                  {formatBRL(totalImpact)}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

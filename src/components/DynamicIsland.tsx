import { useEffect, useState } from "react";
import { AlarmClock, Check, Pause, Play, RotateCcw, Timer, WifiOff, X } from "lucide-react";
import type { TaskRecord } from "@/lib/tasky-types";
import { useOnlineStatus } from "@/lib/alarm-engine";

interface DynamicIslandProps {
  ringingTask: TaskRecord | null;
  nextAlarmTask: { task: TaskRecord; triggerAt: Date } | null;
  onDismissAlarm: () => void;
  onSnoozeAlarm: (task: TaskRecord) => void;
  onCompleteRinging: (task: TaskRecord) => void;
}

export function DynamicIsland({
  ringingTask,
  nextAlarmTask,
  onDismissAlarm,
  onSnoozeAlarm,
  onCompleteRinging,
}: DynamicIslandProps) {
  const isOnline = useOnlineStatus();
  const [expanded, setExpanded] = useState(false);

  // Built-in Focus Timer (25 min) living smoothly inside the Dynamic Island
  const [focusSeconds, setFocusSeconds] = useState(25 * 60);
  const [focusRunning, setFocusRunning] = useState(false);

  useEffect(() => {
    if (!focusRunning) return;
    const id = window.setInterval(() => {
      setFocusSeconds((prev) => {
        if (prev <= 1) {
          setFocusRunning(false);
          return 25 * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [focusRunning]);

  useEffect(() => {
    if (ringingTask) {
      setExpanded(true);
    }
  }, [ringingTask]);

  const mins = String(Math.floor(focusSeconds / 60)).padStart(2, "0");
  const secs = String(focusSeconds % 60).padStart(2, "0");

  // Ringing Alarm Priority State
  if (ringingTask) {
    return (
      <div className="liquid-island animate-alarm-ring w-full max-w-sm rounded-3xl px-4 py-3 text-white">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-500/90 text-white">
              <AlarmClock className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-red-300">Alarme Tasky</p>
              <p className="truncate text-sm font-semibold">{ringingTask.title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismissAlarm}
            aria-label="Fechar alarme"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onDismissAlarm}
            className="min-h-[38px] rounded-xl bg-white/12 px-2 text-xs font-medium text-white hover:bg-white/20"
          >
            Parar
          </button>
          <button
            type="button"
            onClick={() => onSnoozeAlarm(ringingTask)}
            className="min-h-[38px] rounded-xl bg-amber-500/90 px-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
          >
            Adiar 5m
          </button>
          <button
            type="button"
            onClick={() => onCompleteRinging(ringingTask)}
            className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl bg-emerald-500 px-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            Feito
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        aria-label="Abrir Ilha Dinâmica"
        className={`liquid-island spring-press flex items-center gap-2.5 rounded-full px-3.5 text-xs font-medium ${
          expanded ? "h-10" : "h-9"
        }`}
      >
        {!isOnline ? (
          <>
            <WifiOff className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            <span className="whitespace-nowrap">Modo offline</span>
          </>
        ) : focusRunning ? (
          <>
            <Timer className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            <span className="font-mono tabular-nums whitespace-nowrap">
              {mins}:{secs}
            </span>
          </>
        ) : nextAlarmTask ? (
          <>
            <AlarmClock className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            <span className="max-w-[110px] truncate sm:max-w-[160px]">
              {nextAlarmTask.task.title}
            </span>
            <span className="font-mono text-[11px] text-emerald-200/80 tabular-nums whitespace-nowrap">
              {nextAlarmTask.task.dueTime}
            </span>
          </>
        ) : (
          <>
            <Timer className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            <span className="whitespace-nowrap">Foco 25m</span>
          </>
        )}
      </button>

      {/* Expandable Island Panel */}
      {expanded && (
        <div className="liquid-island animate-ios-sheet absolute left-1/2 top-11 z-40 w-[290px] -translate-x-1/2 rounded-3xl p-4 sm:left-auto sm:right-0 sm:w-[320px] sm:translate-x-0 xl:left-1/2 xl:right-auto xl:-translate-x-1/2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white/80">Modo Foco (Pomodoro)</span>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              aria-label="Minimizar ilha"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/20"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3 flex items-center justify-between">
            <span className="font-mono text-3xl font-semibold tracking-tight tabular-nums">
              {mins}:{secs}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFocusRunning((prev) => !prev)}
                aria-label={focusRunning ? "Pausar foco" : "Iniciar foco"}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500 text-[#04220f] hover:bg-emerald-400"
              >
                {focusRunning ? (
                  <Pause className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4 translate-x-[1px]" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFocusRunning(false);
                  setFocusSeconds(25 * 60);
                }}
                aria-label="Reiniciar foco"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {nextAlarmTask && (
            <div className="mt-3 border-t border-white/10 pt-3">
              <p className="text-[11px] text-white/60">Próximo alarme</p>
              <p className="mt-0.5 truncate text-xs font-medium text-white">
                {nextAlarmTask.task.title}
              </p>
              <p className="font-mono text-[11px] text-emerald-300 tabular-nums">
                {nextAlarmTask.task.dueDate} às {nextAlarmTask.task.dueTime}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

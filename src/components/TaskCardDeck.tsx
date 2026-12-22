import { useRef, useState } from "react";
import {
  AlarmClock,
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  FolderKanban,
  Plus,
} from "lucide-react";
import {
  CATEGORY_META,
  normalizeCategory,
  type ProjectRecord,
  type TaskRecord,
} from "@/lib/tasky-types";

interface TaskCardDeckProps {
  tasks: TaskRecord[];
  projects: ProjectRecord[];
  overdueCount: number;
  nextAlarmTask: { task: TaskRecord; triggerAt: Date } | null;
  onOpenNewTask: () => void;
  onOpenAnalytics: () => void;
  onOpenProjects: () => void;
}

export function TaskCardDeck({
  tasks,
  projects,
  overdueCount,
  nextAlarmTask,
  onOpenNewTask,
  onOpenAnalytics,
  onOpenProjects,
}: TaskCardDeckProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [dragX, setDragX] = useState(0);
  const startXRef = useRef<number | null>(null);
  const draggingRef = useRef(false);

  const total = tasks.length;
  const done = tasks.filter((t) => t.status === "done").length;
  const pending = total - done;
  const inProgress = tasks.filter((t) => t.status === "in_progress").length;
  const completionPct = total > 0 ? Math.round((done / total) * 100) : 0;

  const highPending = tasks.filter((t) => t.status !== "done" && t.priority === "high").length;

  const topCategoryEntry = (() => {
    const counts = new Map<string, number>();
    for (const t of tasks) {
      if (t.status === "done") continue;
      const key = normalizeCategory(t.category);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    const first = sorted[0];
    if (!first) return null;
    const catKey = normalizeCategory(first[0]);
    return { label: CATEGORY_META[catKey].label, count: first[1] };
  })();

  const totalCards = 3;

  const advance = (dir = 1) => {
    setActiveIndex((prev) => (prev + dir + totalCards) % totalCards);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest("button")) return;
    startXRef.current = e.clientX;
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || startXRef.current === null) return;
    setDragX(e.clientX - startXRef.current);
  };

  const handlePointerEnd = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (Math.abs(dragX) > 55) {
      advance(dragX < 0 ? 1 : -1);
    }
    setDragX(0);
    startXRef.current = null;
  };

  const cards = [
    {
      id: "focus",
      background: "linear-gradient(135deg, #5ee88d 0%, #22c55e 46%, #15803d 100%)",
      glow: "rgba(34, 197, 94, 0.52)",
      textColor: "#04220f",
      mutedColor: "rgba(4, 34, 15, 0.72)",
      content: (
        <>
          <div className="relative z-10 flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider" style={{ color: "rgba(4,34,15,0.72)" }}>
                Progresso geral
              </p>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="melfy-hero-metric" style={{ color: "#04220f" }}>
                  {completionPct}%
                </span>
                <span className="font-mono text-xs font-bold tabular-nums" style={{ color: "rgba(4,34,15,0.75)" }}>
                  {done}/{total}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenNewTask}
                aria-label="Criar nova tarefa"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[#04220f]/15 text-[#04220f] backdrop-blur-sm transition-transform hover:scale-105 hover:bg-[#04220f]/25"
              >
                <Plus className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => advance(1)}
                aria-label="Próximo cartão"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[#04220f]/12 text-[#04220f] backdrop-blur-sm transition-transform hover:scale-105"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="relative z-10 space-y-2.5">
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#04220f]/18">
              <div
                className="h-full rounded-full bg-[#04220f] transition-all duration-300"
                style={{ width: `${completionPct}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold tabular-nums" style={{ color: "rgba(4,34,15,0.85)" }}>
              <span>
                {pending} pendentes · {inProgress} em progresso
              </span>
              <span>{overdueCount > 0 ? `${overdueCount} atrasadas` : "Tudo em dia"}</span>
            </div>
          </div>
        </>
      ),
    },
    {
      id: "alarm",
      background: "linear-gradient(135deg, #0d5c3d 0%, #093324 55%, #061812 100%)",
      glow: "rgba(16, 185, 129, 0.36)",
      textColor: "#f3fbf5",
      mutedColor: "rgba(197, 227, 206, 0.78)",
      content: (
        <>
          <div className="relative z-10 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-300">
                <AlarmClock className="h-3.5 w-3.5" aria-hidden="true" />
                Próximo alarme
              </p>
              {nextAlarmTask ? (
                <>
                  <p className="mt-1.5 truncate text-lg font-bold text-white">
                    {nextAlarmTask.task.title}
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-emerald-200 tabular-nums">
                    {nextAlarmTask.task.dueDate} às {nextAlarmTask.task.dueTime}
                  </p>
                </>
              ) : (
                <>
                  <p className="mt-1.5 text-lg font-bold text-white">Sem alarmes próximos</p>
                  <p className="mt-0.5 text-xs text-emerald-100/75">
                    Defina data e horário em uma tarefa para ativar o alarme.
                  </p>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => advance(1)}
              aria-label="Próximo cartão"
              className="melfy-card-glass-btn shrink-0"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="relative z-10 flex items-center justify-between gap-2 text-xs text-emerald-100/90 tabular-nums">
            <span>{highPending} de alta prioridade em aberto</span>
            <button
              type="button"
              onClick={onOpenAnalytics}
              className="inline-flex items-center gap-1 font-semibold text-emerald-300 hover:underline"
            >
              Ver análises
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </>
      ),
    },
    {
      id: "projects",
      background: "linear-gradient(135deg, #21402e 0%, #11261b 55%, #07120c 100%)",
      glow: "rgba(74, 222, 128, 0.28)",
      textColor: "#f3fbf5",
      mutedColor: "rgba(197, 227, 206, 0.78)",
      content: (
        <>
          <div className="relative z-10 flex items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-lime-300">
                <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
                Projetos e foco
              </p>
              <p className="mt-1.5 font-mono text-3xl font-extrabold text-white tabular-nums">
                {projects.length}{" "}
                <span className="font-sans text-sm font-semibold text-emerald-200/80">
                  {projects.length === 1 ? "projeto ativo" : "projetos ativos"}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => advance(1)}
              aria-label="Próximo cartão"
              className="melfy-card-glass-btn shrink-0"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="relative z-10 flex items-center justify-between gap-2 text-xs text-emerald-100/85">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              {topCategoryEntry
                ? `Destaque: ${topCategoryEntry.label} (${topCategoryEntry.count})`
                : "Adicione tarefas por categoria"}
            </span>
            <button
              type="button"
              onClick={onOpenProjects}
              className="inline-flex items-center gap-1 font-semibold text-lime-300 hover:underline whitespace-nowrap"
            >
              Abrir
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </>
      ),
    },
  ];

  return (
    <div className="melfy-deck-wrapper">
      <div
        className="melfy-deck-stage"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        aria-label="Cartões de resumo arrastáveis"
      >
        {cards.map((card, idx) => {
          const offset = (idx - activeIndex + totalCards) % totalCards;
          const isFront = offset === 0;
          const translateY = offset * 10;
          const scale = 1 - offset * 0.045;
          const translateX = isFront ? dragX : 0;
          const rotate = isFront ? dragX * 0.035 : offset === 1 ? 1.2 : -1.2;
          const opacity = offset === 0 ? 1 : offset === 1 ? 0.78 : 0.52;
          const zIndex = totalCards - offset;

          return (
            <div
              key={card.id}
              className="melfy-deck-card"
              style={{
                background: card.background,
                color: card.textColor,
                zIndex,
                opacity,
                transform: `translate3d(${translateX}px, ${translateY}px, 0) scale(${scale}) rotate(${rotate}deg)`,
                transition:
                  isFront && draggingRef.current
                    ? "none"
                    : "transform 360ms cubic-bezier(0.16, 1, 0.3, 1), opacity 280ms ease",
                ["--card-glow" as string]: card.glow,
              }}
            >
              {card.content}
            </div>
          );
        })}
      </div>

      {/* Pagination Dots */}
      <div className="mt-7 flex items-center justify-center gap-2">
        {cards.map((card, idx) => (
          <button
            key={card.id}
            type="button"
            onClick={() => setActiveIndex(idx)}
            aria-label={`Ver cartão ${idx + 1}`}
            className={`h-1.5 rounded-full transition-all ${
              idx === activeIndex
                ? "w-6 bg-primary"
                : "w-1.5 bg-muted-foreground/35 hover:bg-muted-foreground/60"
            }`}
          />
        ))}
      </div>
    </div>
  );
}

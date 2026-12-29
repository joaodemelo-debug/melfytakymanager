import {
  addDaysIso,
  formatBRL,
  getTodayIso,
  type AiAlertsToTasksResult,
  type AiBreakdownResult,
  type AiEnvelope,
  type AiLedgerSuggestionResult,
  type AiPrioritizeResult,
  type AiSuggestedTask,
  type FinanceTag,
  type FinanceTask,
} from "./finance-types";
import { consumeAiQuota, getAiQuota } from "./finance-task-service";

function localBreakdownFallback(task: FinanceTask): AiBreakdownResult {
  const highImpact = task.estimatedImpact >= 1000;
  if (task.tag === "cartao") {
    return {
      subtasks: [
        { text: "Separar e revisar a fatura detalhada", rationale: "Evita cobrar compras duplicadas ou indevidas." },
        { text: "Conferir assinaturas e parcelas recorrentes", rationale: "Identifica gastos que podem ser cortados." },
        ...(highImpact
          ? [{ text: "Validar saldo total ou parcelamento sem juros", rationale: "Protege o fluxo de caixa do mês." }]
          : []),
        { text: "Agendar pagamento integral antes do vencimento", rationale: "Evita juros rotativos altos do cartão." },
        { text: "Registrar o pagamento no extrato após quitar", rationale: "Mantém seu saldo real atualizado." },
      ].slice(0, 5),
    };
  }
  if (task.tag === "meta") {
    return {
      subtasks: [
        { text: "Confirmar valor disponível após contas fixas", rationale: "Garante aporte sustentável sem aperto." },
        { text: `Definir destino ideal para ${formatBRL(task.estimatedImpact || 0)}`, rationale: "Alinha prazo e liquidez à meta." },
        { text: "Executar transferência ou aplicação programada", rationale: "Destrava o progresso ainda hoje." },
        { text: "Atualizar acompanhamento da meta no próximo mês", rationale: "Mantém consistência no hábito." },
      ],
    };
  }
  return {
    subtasks: [
      { text: "Localizar boleto, Pix ou código atualizado", rationale: "Evita erro de valor ou linha digitável." },
      { text: "Conferir vencimento e possíveis encargos", rationale: "Previne multa e juros por atraso." },
      ...(highImpact
        ? [{ text: "Confirmar reserva de saldo na conta corrente", rationale: "Garante pagamento sem entrar no limite." }]
        : []),
      { text: "Efetuar pagamento e salvar comprovante", rationale: "Documenta a quitação da conta." },
      { text: "Registrar lançamento correspondente no extrato", rationale: "Fecha o ciclo financeiro com clareza." },
    ].slice(0, 5),
  };
}

function localPrioritizeFallback(tasks: FinanceTask[]): AiPrioritizeResult {
  const today = getTodayIso();
  const open = tasks.filter((t) => t.status !== "done");
  const scored = open
    .map((task) => {
      let score = 0;
      const reasons: string[] = [];
      if (task.dueDate && task.dueDate < today) {
        score += 100;
        reasons.push("vencida (evita multa/juros)");
      } else if (task.dueDate === today) {
        score += 75;
        reasons.push("vence hoje");
      } else if (task.dueDate === addDaysIso(today, 1)) {
        score += 55;
        reasons.push("vence amanhã");
      }
      if (task.tag === "conta") {
        score += 20;
        reasons.push("conta essencial");
      } else if (task.tag === "cartao") {
        score += 18;
        reasons.push("protege contra juros altos");
      } else {
        score += 8;
        reasons.push("avança meta financeira");
      }
      if (task.estimatedImpact >= 1000) {
        score += 15;
        reasons.push(`alto impacto (${formatBRL(task.estimatedImpact)})`);
      } else if (task.estimatedImpact >= 200) {
        score += 6;
      }
      return {
        task,
        score,
        reason: reasons.slice(0, 2).join(" • ") || "organização preventiva",
      };
    })
    .sort((a, b) => b.score - a.score);

  const first = scored[0];
  return {
    headline: first
      ? `Comece por "${first.task.title}" para evitar atrasos e proteger seu caixa.`
      : "Tudo em dia — sem tarefas pendentes para priorizar.",
    orderedTaskIds: scored.map((entry) => entry.task.id),
    items: scored.slice(0, 6).map((entry, idx) => ({
      taskId: entry.task.id,
      title: entry.task.title,
      reason: entry.reason,
      priorityRank: idx + 1,
      suggestedAction:
        entry.task.tag === "meta"
          ? "Separar o valor e aplicar hoje."
          : "Conferir valor e agendar/pagar.",
    })),
  };
}

function extractAmount(line: string): number {
  const match = line.match(/R\$\s*([\d.]+(?:,\d{1,2})?)/i);
  if (!match || !match[1]) return 0;
  const normalized = match[1].replace(/\./g, "").replace(",", ".");
  const value = Number.parseFloat(normalized);
  return Number.isFinite(value) ? value : 0;
}

function localAlertsFallback(alertsSummary: string): AiAlertsToTasksResult {
  const today = getTodayIso();
  const lines = alertsSummary
    .split(/\n|;|•/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4)
    .slice(0, 5);

  const tasks: AiSuggestedTask[] = [];
  for (const line of lines) {
    const lower = line.toLowerCase();
    const amount = extractAmount(line);
    let tag: FinanceTag = "conta";
    let dueDate = addDaysIso(today, 2);
    let title = `Tratar alerta: ${line.slice(0, 72)}`;
    let reason = "Evita imprevisto no orçamento.";

    if (lower.includes("fatura") || lower.includes("cartão") || lower.includes("cartao")) {
      tag = "cartao";
      dueDate = addDaysIso(today, 1);
      title = `Revisar e pagar fatura (${line.slice(0, 48)})`;
      reason = "Fatura próxima exige conferência para evitar juros.";
    } else if (
      lower.includes("orçamento") ||
      lower.includes("orcamento") ||
      lower.includes("lazer") ||
      lower.includes("%") ||
      lower.includes("meta")
    ) {
      tag = "meta";
      dueDate = addDaysIso(today, 1);
      title = `Reajustar meta/limite: ${line.slice(0, 50)}`;
      reason = "Contém excesso de gastos antes do fechamento do mês.";
    } else if (
      lower.includes("vence") ||
      lower.includes("boleto") ||
      lower.includes("conta") ||
      lower.includes("atras")
    ) {
      tag = "conta";
      dueDate = today;
      title = `Quitar pendência: ${line.slice(0, 52)}`;
      reason = "Prioridade para impedir multa e juros.";
    }

    tasks.push({
      title,
      tag,
      dueDate,
      estimatedImpact: amount,
      recurrence: "none",
      reason,
    });
  }

  if (tasks.length === 0) {
    tasks.push({
      title: "Revisar alertas financeiros da semana",
      tag: "meta",
      dueDate: addDaysIso(today, 1),
      estimatedImpact: 0,
      recurrence: "weekly",
      reason: "Garante controle proativo do orçamento.",
    });
  }

  return {
    summary: `Sugerimos ${tasks.length} tarefa(s) acionáveis com base no seu resumo.`,
    tasks,
  };
}

function localLedgerFallback(task: FinanceTask): AiLedgerSuggestionResult {
  return {
    description: task.title.trim(),
    amount: Math.max(0, Number(task.estimatedImpact) || 0),
    category: task.tag,
    date: getTodayIso(),
    note: `Lançamento gerado ao concluir a tarefa (${task.tag}).`,
  };
}

async function runWithFallback<T>(
  payload: Record<string, unknown>,
  fallbackFn: () => T,
): Promise<AiEnvelope<T>> {
  const quota = getAiQuota();
  if (quota.used >= quota.limit) {
    return {
      data: fallbackFn(),
      source: "fallback",
      notice: `Limite gratuito mensal atingido (${quota.used}/${quota.limit}). Usando heurística local para não interromper seu fluxo.`,
      quotaUsed: quota.used,
      quotaLimit: quota.limit,
    };
  }

  try {
    const res = await fetch("/api/ai/finance-tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, today: getTodayIso() }),
    });
    if (!res.ok) {
      const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
      const nextNotice =
        errJson?.error || "API de IA indisponível no momento — resultado gerado localmente.";
      return {
        data: fallbackFn(),
        source: "fallback",
        notice: `${nextNotice} (modo local ativado)`,
        quotaUsed: quota.used,
        quotaLimit: quota.limit,
      };
    }

    const parsed = (await res.json()) as T;
    const updatedQuota = consumeAiQuota();
    return {
      data: parsed,
      source: "ai",
      quotaUsed: updatedQuota.used,
      quotaLimit: updatedQuota.limit,
    };
  } catch {
    return {
      data: fallbackFn(),
      source: "fallback",
      notice: "Sem conexão com o serviço de IA — sugestão gerada por heurística local.",
      quotaUsed: quota.used,
      quotaLimit: quota.limit,
    };
  }
}

export function requestBreakdownAi(task: FinanceTask): Promise<AiEnvelope<AiBreakdownResult>> {
  return runWithFallback(
    {
      action: "breakdown",
      task: {
        id: task.id,
        title: task.title,
        tag: task.tag,
        estimatedImpact: task.estimatedImpact,
        dueDate: task.dueDate,
        recurrence: task.recurrence,
      },
    },
    () => localBreakdownFallback(task),
  );
}

export function requestPrioritizeAi(tasks: FinanceTask[]): Promise<AiEnvelope<AiPrioritizeResult>> {
  return runWithFallback(
    {
      action: "prioritize",
      tasks: tasks.map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        tag: t.tag,
        estimatedImpact: t.estimatedImpact,
        dueDate: t.dueDate,
        recurrence: t.recurrence,
      })),
    },
    () => localPrioritizeFallback(tasks),
  );
}

export function requestAlertsToTasksAi(
  alertsSummary: string,
): Promise<AiEnvelope<AiAlertsToTasksResult>> {
  return runWithFallback(
    {
      action: "from_alerts",
      alertsSummary,
    },
    () => localAlertsFallback(alertsSummary),
  );
}

export function requestLedgerSuggestionAi(
  task: FinanceTask,
): Promise<AiEnvelope<AiLedgerSuggestionResult>> {
  return runWithFallback(
    {
      action: "suggest_ledger",
      task: {
        id: task.id,
        title: task.title,
        tag: task.tag,
        estimatedImpact: task.estimatedImpact,
        dueDate: task.dueDate,
        recurrence: task.recurrence,
      },
    },
    () => localLedgerFallback(task),
  );
}

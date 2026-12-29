import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { FinanceWorkspace } from "@/components/finance/FinanceWorkspace";

export const Route = createFileRoute("/")({
  component: Index,
});

function Index() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
        <p className="text-sm">Carregando Tasky Finance...</p>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <FinanceWorkspace />
    </ErrorBoundary>
  );
}

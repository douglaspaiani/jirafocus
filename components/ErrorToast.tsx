"use client";

import { useEffect, useRef } from "react";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";

export type ErrorToastItem = {
  id: string;
  message: string;
  onDismiss: () => void;
};

function ErrorToast({ message, onDismiss }: Omit<ErrorToastItem, "id">) {
  const dismissRef = useRef(onDismiss);

  useEffect(() => {
    dismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    const timeout = window.setTimeout(() => dismissRef.current(), 7000);
    return () => window.clearTimeout(timeout);
  }, [message]);

  return (
    <div className="error-toast" role="alert" aria-live="assertive">
      <span className="error-toast-icon"><AlertTriangle size={17} /></span>
      <div><b>Não foi possível concluir</b><p>{message}</p></div>
      <button type="button" onClick={onDismiss} aria-label="Fechar mensagem de erro"><X size={15} /></button>
    </div>
  );
}

export default function ErrorToastViewport({ items }: { items: ErrorToastItem[] }) {
  const visibleItems = items.filter((item) => item.message);
  if (!visibleItems.length) return null;
  return (
    <div className="error-toast-viewport">
      {visibleItems.map((item) => <ErrorToast key={item.id} message={item.message} onDismiss={item.onDismiss} />)}
    </div>
  );
}

export function SuccessToastViewport({ toast, onDismiss }: { toast: { id: number; message: string; title?: string } | null; onDismiss: () => void }) {
  const dismissRef = useRef(onDismiss);

  useEffect(() => {
    dismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => dismissRef.current(), 3500);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  if (!toast) return null;
  return (
    <div className="success-toast-viewport">
      <div className="success-toast" role="status" aria-live="polite">
        <span className="success-toast-icon"><CheckCircle2 size={17} /></span>
        <div><b>{toast.title ?? "Salvo com sucesso"}</b><p>{toast.message}</p></div>
        <button type="button" onClick={onDismiss} aria-label="Fechar mensagem de sucesso"><X size={15} /></button>
      </div>
    </div>
  );
}

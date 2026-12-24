"use client";

import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { FormEvent, useEffect, useRef, useState } from "react";
import { apiRequest } from "@/lib/api";
import { useWorkspaceLayout } from "@/components/workspace-layout";
import { plannedQueryKey } from "@/lib/planned-query";
import {
  dashboardOverviewQueryPrefix,
} from "@/lib/dashboard-query";
import { normalizeTimeZone } from "@/lib/time-zone";
import { DEFAULT_AI_ASSISTANT_NAME } from "@/lib/auth";
import {
  readRecentGreetingIds,
  rememberGreeting,
  selectGreeting,
  type GreetingPlanItem,
} from "@/lib/ai-greetings";

type PanelMessage = {
  role: "user" | "assistant";
  content: string;
};

type ChatResponse = {
  conversationId: string;
  reply: string;
};

type AiAssistantPanelProps = {
  open: boolean;
  onClose: () => void;
};

export default function AiAssistantPanel({
  open,
  onClose,
}: AiAssistantPanelProps) {
  const queryClient = useQueryClient();
  const { user } = useWorkspaceLayout();
  const assistantName = user?.aiName || DEFAULT_AI_ASSISTANT_NAME;
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<PanelMessage[]>([]);
  const [greetingCycle, setGreetingCycle] = useState(0);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const panelRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    inputRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== "Tab") return;
      const focusable = panelRef.current?.querySelectorAll<HTMLElement>(
        "button:not(:disabled), a[href], textarea:not(:disabled)",
      );
      if (!focusable?.length) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: "end" });
  }, [messages, sending]);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;

    input.style.height = "auto";
    const maxHeight = 192;
    input.style.height = `${Math.min(input.scrollHeight, maxHeight)}px`;
    input.style.overflowY = input.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [draft]);

  function startNewChat() {
    setConversationId(null);
    setMessages([]);
    setError("");
    setDraft("");
    setGreetingCycle((current) => current + 1);
    inputRef.current?.focus();
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || sending) return;

    setMessages((current) => [...current, { role: "user", content: message }]);
    setDraft("");
    setError("");
    setSending(true);

    try {
      const response = await apiRequest<ChatResponse>("/ai/chat", {
        method: "POST",
        body: JSON.stringify({
          message,
          ...(conversationId ? { conversationId } : {}),
        }),
      });
      if (user) {
        void queryClient.invalidateQueries({
          queryKey: plannedQueryKey(user.id),
        });
        void queryClient.invalidateQueries({
          queryKey: dashboardOverviewQueryPrefix(user.id),
        });
      }
      setConversationId(response.conversationId);
      setMessages((current) => [
        ...current,
        { role: "assistant", content: response.reply },
      ]);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not send message",
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      {open && (
        <button
          type="button"
          aria-label="Close AI assistant panel"
          onClick={onClose}
          className="fixed inset-0 z-40 bg-foreground/10 backdrop-blur-[1px]"
        />
      )}

      <aside
        ref={panelRef}
        id="ai-assistant-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-assistant-title"
        aria-hidden={!open}
        inert={!open}
        className={`fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-border bg-background shadow-xl transition-transform duration-200 motion-reduce:transition-none sm:w-[min(26rem,100vw)] ${
          open ? "translate-x-0" : "pointer-events-none translate-x-full"
        }`}
      >
        <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-azure/10 text-brand-blue dark:text-brand-cyan">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="size-4"
              >
                <path d="M12 3v3m0 12v3m9-9h-3m-12 0H3m15.36-6.36-2.12 2.12m-8.48 8.48-2.12 2.12m12.72 0-2.12-2.12m-8.48-8.48L5.64 5.64" />
              </svg>
            </span>
            <h2
              id="ai-assistant-title"
              className="truncate text-sm font-semibold"
            >
              {assistantName}
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={startNewChat}
              disabled={sending}
              className="rounded-lg px-2.5 py-2 text-sm font-medium text-secondary transition hover:bg-surface-elevated hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:opacity-50"
            >
              New chat
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close assistant"
              className="rounded-lg p-2 text-secondary transition hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="none"
                className="size-4"
              >
                <path
                  d="m5 5 10 10M15 5 5 15"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
        </header>

        <div
          aria-live="polite"
          className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-5"
        >
          {messages.length === 0 ? (
            <div className="flex h-full min-h-48 flex-col items-center justify-center px-4 text-center">
              {user ? (
                <PanelWelcomeGreeting
                  key={`${user.id}-${assistantName}-${greetingCycle}`}
                  userId={user.id}
                  assistantName={assistantName}
                  timeZone={normalizeTimeZone(user.timeZone)}
                  plannedItems={
                    queryClient.getQueryData<{
                      items: GreetingPlanItem[];
                    }>(plannedQueryKey(user.id))?.items
                  }
                />
              ) : (
                <p className="text-xl font-semibold tracking-tight text-foreground">
                  Hey, I&apos;m {assistantName}.
                </p>
              )}
              <p className="mt-2 max-w-xs text-sm leading-6 text-secondary">
                Ask about your tasks, plan what’s next, or tell me what you’d
                like to get done.
              </p>
              <Link
                href="/chat"
                onClick={onClose}
                className="mt-4 text-sm font-medium text-brand-blue transition hover:text-brand-indigo focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-azure dark:text-brand-cyan"
              >
                View chat history
              </Link>
            </div>
          ) : (
            messages.map((message, index) => (
              <article
                key={`${message.role}-${index}`}
                className={`max-w-[90%] whitespace-pre-wrap break-words text-sm leading-7 ${
                  message.role === "user"
                    ? "ml-auto rounded-2xl bg-surface-elevated px-4 py-3 text-foreground"
                    : "text-foreground"
                }`}
              >
                {message.content}
              </article>
            ))
          )}

          {sending && (
            <div
              role="status"
              className="inline-flex items-center gap-2 text-sm text-secondary"
            >
              <span className="flex gap-1" aria-hidden="true">
                <span className="size-1.5 animate-pulse rounded-full bg-brand-azure" />
                <span className="size-1.5 animate-pulse rounded-full bg-brand-azure [animation-delay:150ms]" />
                <span className="size-1.5 animate-pulse rounded-full bg-brand-azure [animation-delay:300ms]" />
              </span>
              {assistantName} is thinking…
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className="shrink-0 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          {error && (
            <p
              role="alert"
              className="mx-auto mb-3 max-w-3xl rounded-lg border border-danger/20 bg-danger-surface px-3 py-2 text-sm text-danger"
            >
              {error}
            </p>
          )}
          <form onSubmit={sendMessage} className="mx-auto max-w-3xl">
            <label htmlFor="assistant-message" className="sr-only">
              Message {assistantName}
            </label>
            <div className="rounded-[22px] border border-border bg-surface-elevated p-2 shadow-sm transition-colors focus-within:border-brand-azure/60 focus-within:ring-2 focus-within:ring-brand-azure/10">
              <textarea
                ref={inputRef}
                id="assistant-message"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder={`Ask ${assistantName}...`}
                rows={1}
                maxLength={4000}
                disabled={sending}
                className="max-h-48 min-h-11 w-full resize-none overflow-y-hidden bg-transparent px-3 py-2.5 text-sm leading-6 text-foreground outline-none placeholder:text-muted disabled:opacity-60"
              />
              <div className="flex items-center justify-between gap-2 px-3 pb-1 pt-0.5">
                <span className="text-[11px] text-muted">
                  Enter to send · Shift + Enter for a new line
                </span>
                <Link
                  href="/chat"
                  onClick={onClose}
                  className="shrink-0 text-[11px] font-medium text-secondary transition hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure"
                >
                  Full chat
                </Link>
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  aria-label={sending ? "Sending message" : "Send message"}
                  className="mb-0.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-azure text-white transition-colors hover:bg-brand-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:cursor-not-allowed disabled:bg-border disabled:text-muted"
                >
                  {sending ? (
                    <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white motion-reduce:animate-none" />
                  ) : (
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 16 16"
                      fill="none"
                      className="size-4"
                    >
                      <path
                        d="M14 2 7.5 14l-1.2-5.3L2 6.5 14 2Z"
                        stroke="currentColor"
                        strokeWidth="1.3"
                        strokeLinejoin="round"
                      />
                      <path
                        d="m6.3 8.7 3.2-3.2"
                        stroke="currentColor"
                        strokeWidth="1.3"
                        strokeLinecap="round"
                      />
                    </svg>
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>
      </aside>
    </>
  );
}

function PanelWelcomeGreeting({
  userId,
  assistantName,
  timeZone,
  plannedItems,
}: {
  userId: string;
  assistantName: string;
  timeZone: string;
  plannedItems?: GreetingPlanItem[];
}) {
  const [greeting] = useState(() =>
    selectGreeting(
      { assistantName, timeZone, plannedItems },
      readRecentGreetingIds(userId),
    ),
  );

  useEffect(() => {
    rememberGreeting(userId, greeting.id);
  }, [greeting.id, userId]);

  return (
    <>
      <p className="mb-2 text-sm font-medium text-brand-blue dark:text-brand-cyan">
        Hey, I&apos;m {assistantName}
      </p>
      <h1 className="max-w-2xl text-balance text-xl font-semibold tracking-tight text-foreground">
        {greeting.text}
      </h1>
    </>
  );
}

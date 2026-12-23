"use client";

import Image from "next/image";
import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { apiRequest } from "@/lib/api";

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
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<PanelMessage[]>([]);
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
        'button:not(:disabled), a[href], textarea:not(:disabled)',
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

  function startNewChat() {
    setConversationId(null);
    setMessages([]);
    setError("");
    setDraft("");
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
        className={`fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-border bg-surface shadow-lg transition-transform duration-200 motion-reduce:transition-none sm:w-[min(26rem,100vw)] sm:rounded-l-xl sm:rounded-r-none ${
          open
            ? "translate-x-0"
            : "pointer-events-none translate-x-full"
        }`}
      >
        <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <Image
              src="/Kairos.svg"
              alt=""
              width={935}
              height={995}
              className="size-7 shrink-0 object-contain"
            />
            <div className="min-w-0">
              <h2
                id="ai-assistant-title"
                className="truncate text-sm font-semibold"
              >
                Kairos assistant
              </h2>
              <p className="text-xs text-secondary">
                Here to help with your tasks
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={startNewChat}
              disabled={sending}
              className="rounded-lg px-2.5 py-2 text-xs font-medium text-secondary transition hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:opacity-50"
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
          className="flex-1 space-y-4 overflow-y-auto px-4 py-5"
        >
          {messages.length === 0 ? (
            <div className="flex h-full min-h-48 flex-col items-center justify-center px-4 text-center">
              <p className="text-base font-medium">What’s on your mind?</p>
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
                className={`max-w-[90%] whitespace-pre-wrap break-words rounded-xl px-3.5 py-3 text-sm leading-6 ${
                  message.role === "user"
                    ? "ml-auto bg-brand-azure text-white"
                    : "border border-border bg-background text-foreground"
                }`}
              >
                {message.content}
              </article>
            ))
          )}

          {sending && (
            <div
              role="status"
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-3.5 py-3 text-sm text-secondary"
            >
              <span
                aria-hidden="true"
                className="size-3.5 animate-spin rounded-full border-2 border-brand-azure/20 border-t-brand-azure motion-reduce:animate-none"
              />
              Thinking...
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className="border-t border-border p-3.5">
          {error && (
            <p
              role="alert"
              className="mb-3 rounded-lg border border-danger/20 bg-danger-surface px-3 py-2 text-sm text-danger"
            >
              {error}
            </p>
          )}
          <form onSubmit={sendMessage}>
            <label htmlFor="assistant-message" className="sr-only">
              Message Kairos
            </label>
            <div className="rounded-xl border border-border bg-background p-2 focus-within:border-brand-azure focus-within:ring-2 focus-within:ring-brand-azure/20">
              <textarea
                ref={inputRef}
                id="assistant-message"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Ask Kairos..."
                rows={2}
                maxLength={4000}
                disabled={sending}
                className="max-h-32 min-h-12 w-full resize-y bg-transparent px-1.5 py-1 text-sm text-foreground outline-none placeholder:text-muted disabled:opacity-60"
              />
              <div className="flex items-center justify-between px-1">
                <Link
                  href="/chat"
                  onClick={onClose}
                  className="text-xs font-medium text-secondary transition hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure"
                >
                  Full chat
                </Link>
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="inline-flex items-center gap-2 rounded-lg bg-brand-azure px-3 py-2 text-xs font-semibold text-white transition hover:bg-brand-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {sending ? "Sending..." : "Send"}
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 16 16"
                    fill="none"
                    className="size-3.5"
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
                </button>
              </div>
            </div>
          </form>
        </div>
      </aside>
    </>
  );
}

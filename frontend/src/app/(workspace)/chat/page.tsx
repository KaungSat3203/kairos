"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { apiRequest } from "@/lib/api";
import { getAccessToken } from "@/lib/auth";
import { useWorkspaceLayout } from "@/components/workspace-layout";

type Conversation = {
  id: string;
  userId: string;
  title: string;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
  messages?: Message[];
};

type Message = {
  id: string;
  conversationId: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt: string;
};

type ChatResponse = {
  conversationId: string;
  reply: string;
};

export default function ChatPage() {
  const router = useRouter();
  const { user } = useWorkspaceLayout();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversation, setActiveConversation] =
    useState<Conversation | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [conversationAction, setConversationAction] = useState(false);
  const [error, setError] = useState("");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [pendingDelete, setPendingDelete] = useState<Conversation | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const messageInputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const pane = messagesRef.current;
    if (pane) pane.scrollTop = pane.scrollHeight;
  }, [activeConversation?.id, activeConversation?.messages?.length]);

  useEffect(() => {
    const input = messageInputRef.current;
    if (!input) return;

    input.style.height = "auto";
    const maxHeight = 192;
    input.style.height = `${Math.min(input.scrollHeight, maxHeight)}px`;
    input.style.overflowY = input.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [message]);

  useEffect(() => {
    if (!openMenuId) return;

    function handlePointerDown(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !menuRef.current?.contains(event.target)
      ) {
        setOpenMenuId(null);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpenMenuId(null);
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    menuRef.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]')
      ?.focus();
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenuId]);

  useEffect(() => {
    if (!getAccessToken()) {
      router.replace("/login");
      return;
    }
    void loadConversations();
  }, [router]);

  async function loadConversations() {
    setLoading(true);
    setError("");
    try {
      const items = await apiRequest<Conversation[]>("/ai/conversations");
      setConversations(items);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not load conversations",
      );
    } finally {
      setLoading(false);
    }
  }

  async function openConversation(id: string) {
    setError("");
    try {
      const conversation = await apiRequest<Conversation>(
        `/ai/conversations/${id}`,
      );
      setActiveConversation(conversation);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not load conversation",
      );
    }
  }

  async function createConversation() {
    setConversationAction(true);
    setError("");
    try {
      const conversation = await apiRequest<Conversation>("/ai/conversations", {
        method: "POST",
        body: JSON.stringify({ title: "New conversation" }),
      });
      setConversations((items) => [conversation, ...items]);
      setActiveConversation(conversation);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not create conversation",
      );
    } finally {
      setConversationAction(false);
    }
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!message.trim()) return;

    setSending(true);
    setError("");
    try {
      const response = await apiRequest<ChatResponse>("/ai/chat", {
        method: "POST",
        body: JSON.stringify({
          message,
          ...(activeConversation
            ? { conversationId: activeConversation.id }
            : {}),
        }),
      });
      setMessage("");
      await openConversation(response.conversationId);
      await loadConversations();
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

  async function deleteConversation(id: string) {
    setConversationAction(true);
    setError("");
    try {
      await apiRequest<null>(`/ai/conversations/${id}`, {
        method: "DELETE",
      });
      setConversations((items) => items.filter((item) => item.id !== id));
      if (activeConversation?.id === id) {
        setActiveConversation(null);
      }
      setPendingDelete(null);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not delete conversation",
      );
    } finally {
      setConversationAction(false);
    }
  }

  async function saveConversationTitle(
    event: FormEvent<HTMLFormElement>,
    id: string,
  ) {
    event.preventDefault();
    const title = renameTitle.trim();
    if (!title) return;

    setConversationAction(true);
    setError("");
    try {
      const updated = await apiRequest<Conversation>(
        `/ai/conversations/${id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ title }),
        },
      );
      setConversations((items) =>
        items.map((item) => (item.id === id ? { ...item, ...updated } : item)),
      );
      setActiveConversation((current) =>
        current?.id === id ? { ...current, ...updated } : current,
      );
      setRenamingId(null);
      setRenameTitle("");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not rename conversation",
      );
    } finally {
      setConversationAction(false);
    }
  }

  async function toggleConversationPin(conversation: Conversation) {
    setConversationAction(true);
    setError("");
    setOpenMenuId(null);
    try {
      const updated = await apiRequest<Conversation>(
        `/ai/conversations/${conversation.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ isPinned: !conversation.isPinned }),
        },
      );
      setConversations((items) =>
        items
          .map((item) =>
            item.id === conversation.id ? { ...item, ...updated } : item,
          )
          .sort(
            (left, right) =>
              Number(right.isPinned) - Number(left.isPinned) ||
              right.updatedAt.localeCompare(left.updatedAt),
          ),
      );
      setActiveConversation((current) =>
        current?.id === conversation.id ? { ...current, ...updated } : current,
      );
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not update conversation",
      );
    } finally {
      setConversationAction(false);
    }
  }

  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-zinc-500">Checking session...</p>
      </main>
    );
  }

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col gap-3 overflow-hidden px-4 py-4 sm:px-6 sm:py-6 md:flex-row md:gap-6 md:py-8">
      <aside className="flex max-h-44 min-h-0 w-full shrink-0 flex-col md:h-full md:max-h-none md:w-64">
        <div className="flex items-center justify-between">
          <h1 className="text-sm font-semibold">Conversations</h1>
        </div>

        <button
          type="button"
          onClick={() => void createConversation()}
          disabled={conversationAction}
          className="mt-6 w-full rounded-lg bg-zinc-950 px-4 py-2.5 text-sm font-medium text-white dark:bg-white dark:text-zinc-950"
        >
          New conversation
        </button>

        {loading ? (
          <p className="mt-5 text-sm text-zinc-500">Loading conversations...</p>
        ) : conversations.length === 0 ? (
          <p className="mt-5 text-sm text-zinc-500">No conversations yet.</p>
        ) : (
          <div className="mt-5 min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain">
            {conversations.map((conversation) => (
              <div
                key={conversation.id}
                className={`relative rounded-lg border p-2 ${
                  activeConversation?.id === conversation.id
                    ? "border-zinc-950"
                    : "border-zinc-200 dark:border-zinc-800"
                }`}
              >
                <div className="flex items-center gap-1">
                  {renamingId === conversation.id ? (
                    <form
                      onSubmit={(event) =>
                        void saveConversationTitle(event, conversation.id)
                      }
                      className="flex min-w-0 flex-1 items-center gap-1"
                    >
                      <input
                        aria-label="Conversation name"
                        value={renameTitle}
                        onChange={(event) => setRenameTitle(event.target.value)}
                        maxLength={200}
                        autoFocus
                        className="min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground outline-none focus:border-brand-azure focus:ring-2 focus:ring-brand-azure/20"
                      />
                      <button
                        type="submit"
                        aria-label="Save conversation name"
                        disabled={
                          conversationAction ||
                          !renameTitle.trim() ||
                          renameTitle.trim() === conversation.title
                        }
                        className="rounded-md p-1.5 text-secondary hover:bg-background hover:text-foreground disabled:opacity-50"
                      >
                        <ConversationIcon name="check" />
                      </button>
                      <button
                        type="button"
                        aria-label="Cancel renaming"
                        onClick={() => setRenamingId(null)}
                        className="rounded-md p-1.5 text-secondary hover:bg-background hover:text-foreground"
                      >
                        <ConversationIcon name="close" />
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => void openConversation(conversation.id)}
                        className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-1.5 text-left text-sm hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-azure"
                      >
                        {conversation.isPinned && (
                          <span
                            aria-label="Pinned"
                            title="Pinned"
                            className="shrink-0 text-brand-blue dark:text-brand-cyan"
                          >
                            <ConversationIcon name="pin" />
                          </span>
                        )}
                        <span className="truncate">{conversation.title}</span>
                      </button>
                      <div
                        ref={openMenuId === conversation.id ? menuRef : null}
                        className="relative shrink-0"
                      >
                        <button
                          type="button"
                          aria-label={`Options for ${conversation.title}`}
                          aria-haspopup="menu"
                          aria-expanded={openMenuId === conversation.id}
                          onClick={() =>
                            setOpenMenuId((current) =>
                              current === conversation.id
                                ? null
                                : conversation.id,
                            )
                          }
                          className="rounded-md p-1.5 text-secondary transition-colors hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure"
                        >
                          <ConversationIcon name="more" />
                        </button>
                        {openMenuId === conversation.id && (
                          <div
                            role="menu"
                            aria-label={`Options for ${conversation.title}`}
                            className="absolute right-0 top-full z-30 mt-1 min-w-36 rounded-lg border border-border bg-surface p-1 shadow-lg"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setRenamingId(conversation.id);
                                setRenameTitle(conversation.title);
                                setOpenMenuId(null);
                              }}
                              className="w-full rounded-md px-3 py-2 text-left text-sm text-foreground hover:bg-background focus-visible:outline-2 focus-visible:outline-brand-azure"
                            >
                              Rename
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              disabled={conversationAction}
                              onClick={() =>
                                void toggleConversationPin(conversation)
                              }
                              className="w-full rounded-md px-3 py-2 text-left text-sm text-foreground hover:bg-background focus-visible:outline-2 focus-visible:outline-brand-azure disabled:opacity-50"
                            >
                              {conversation.isPinned ? "Unpin" : "Pin"}
                            </button>
                            <div
                              role="separator"
                              className="my-1 border-t border-border"
                            />
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setPendingDelete(conversation);
                                setOpenMenuId(null);
                              }}
                              className="w-full rounded-md px-3 py-2 text-left text-sm text-danger hover:bg-danger-surface focus-visible:outline-2 focus-visible:outline-danger"
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </aside>

      <section className="flex min-h-0 min-w-0 flex-1 flex-col rounded-2xl border border-border bg-surface">
        <header className="shrink-0 border-b border-border px-5 py-4">
          <h1 className="font-semibold">
            {activeConversation?.title ?? "AI Assistant"}
          </h1>
          <p className="mt-1 text-xs text-secondary">{user.name}</p>
        </header>

        <div
          ref={messagesRef}
          className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-5"
        >
          {error && (
            <p
              role="alert"
              className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {error}
            </p>
          )}

          {!activeConversation?.messages?.length ? (
            <p className="text-sm text-zinc-500">
              Start a conversation or send a message below.
            </p>
          ) : (
            activeConversation.messages.map((item) => (
              <article
                key={item.id}
                className={`max-w-xl rounded-2xl px-4 py-3 text-sm ${
                  item.role === "user"
                    ? "ml-auto bg-zinc-950 text-white dark:bg-white dark:text-zinc-950"
                    : "bg-zinc-100 text-zinc-900 dark:bg-zinc-900 dark:text-zinc-100"
                }`}
              >
                {item.content}
              </article>
            ))
          )}
        </div>

        <form
          onSubmit={sendMessage}
          className="shrink-0 border-t border-border p-4"
        >
          <div className="flex items-end gap-3">
            <textarea
              ref={messageInputRef}
              aria-label="Message Kairos"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              rows={1}
              className="max-h-48 min-h-11 min-w-0 flex-1 resize-none overflow-y-hidden rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none placeholder:text-muted focus:border-brand-azure focus:ring-2 focus:ring-brand-azure/20"
              placeholder="Ask Kairos..."
              required
              maxLength={4000}
              disabled={sending}
            />
            <button
              type="submit"
              disabled={sending}
              className="shrink-0 rounded-lg bg-brand-azure px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-blue disabled:opacity-60"
            >
              {sending ? "Sending..." : "Send"}
            </button>
          </div>
        </form>
      </section>
      {pendingDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4">
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-conversation-title"
            aria-describedby="delete-conversation-description"
            className="w-full max-w-sm rounded-xl border border-border bg-surface p-5 shadow-xl"
          >
            <h2
              id="delete-conversation-title"
              className="text-base font-semibold text-foreground"
            >
              Delete conversation?
            </h2>
            <p
              id="delete-conversation-description"
              className="mt-2 text-sm text-secondary"
            >
              “{pendingDelete.title}” and its messages will be permanently
              deleted.
            </p>
            {error && (
              <p role="alert" className="mt-3 text-sm text-danger">
                {error}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                disabled={conversationAction}
                className="rounded-lg px-3 py-2 text-sm font-medium text-secondary hover:bg-background disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void deleteConversation(pendingDelete.id)}
                disabled={conversationAction}
                className="rounded-lg bg-danger px-3 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {conversationAction ? "Deleting..." : "Delete"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function ConversationIcon({ name }: { name: "check" | "close" | "more" | "pin" }) {
  const paths = {
    check: <path d="m5 12 4 4L19 6" />,
    close: <path d="m6 6 12 12M18 6 6 18" />,
    more: (
      <>
        <circle cx="5" cy="12" r="1" />
        <circle cx="12" cy="12" r="1" />
        <circle cx="19" cy="12" r="1" />
      </>
    ),
    pin: <path d="m16 3 5 5-4 1-4 4-1 4-3-3-5 5m9-14-2 2m4 0-3 3" />,
  };

  return (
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
      {paths[name]}
    </svg>
  );
}

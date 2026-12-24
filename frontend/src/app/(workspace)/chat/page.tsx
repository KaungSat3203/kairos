"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { apiRequest } from "@/lib/api";
import { DEFAULT_AI_ASSISTANT_NAME, getAccessToken } from "@/lib/auth";
import {
  readRecentGreetingIds,
  rememberGreeting,
  selectGreeting,
  type GreetingPlanItem,
} from "@/lib/ai-greetings";
import { useWorkspaceLayout } from "@/components/workspace-layout";
import {
  ChatMessagesSkeleton,
  ConversationListSkeleton,
  useDelayedLoading,
} from "@/components/loading-skeletons";
import { plannedQueryKey } from "@/lib/planned-query";
import { dashboardOverviewQueryPrefix } from "@/lib/dashboard-query";
import { normalizeTimeZone } from "@/lib/time-zone";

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

type PendingMessage = Message & {
  clientMessageId: string;
  targetConversationId: string | null;
  status: "sending" | "failed";
  baselineMessageCount: number;
};

const conversationsQueryKey = (userId: string) =>
  ["ai-conversations", userId] as const;
const conversationQueryKey = (userId: string, conversationId: string) =>
  ["ai-conversation", userId, conversationId] as const;

function getChatConversationId(pathname: string): string | null | undefined {
  const match = pathname.match(/^\/chat(?:\/([^/]+))?\/?$/);
  if (!match) return undefined;
  return match[1] ? decodeURIComponent(match[1]) : null;
}

export default function ChatPage() {
  const router = useRouter();
  const params = useParams<{ conversationId?: string }>();
  const queryClient = useQueryClient();
  const { user } = useWorkspaceLayout();
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sendingConversationId, setSendingConversationId] = useState<
    string | null
  >(null);
  const [pendingMessage, setPendingMessage] = useState<PendingMessage | null>(
    null,
  );
  const [conversationAction, setConversationAction] = useState(false);
  const [error, setError] = useState("");
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [pendingDelete, setPendingDelete] = useState<Conversation | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const messageInputRef = useRef<HTMLTextAreaElement>(null);
  const sendingRef = useRef(false);
  const activeConversationId = params.conversationId ?? null;
  const conversationsQuery = useQuery({
    queryKey: conversationsQueryKey(user?.id ?? ""),
    queryFn: () => apiRequest<Conversation[]>("/ai/conversations"),
    enabled: Boolean(user),
  });
  const conversations = conversationsQuery.data ?? [];
  const activeConversationQuery = useQuery({
    queryKey: conversationQueryKey(user?.id ?? "", activeConversationId ?? ""),
    queryFn: () =>
      apiRequest<Conversation>(`/ai/conversations/${activeConversationId}`),
    enabled: Boolean(user && activeConversationId),
  });
  const showConversationsSkeleton = useDelayedLoading(
    conversationsQuery.isPending,
  );
  const showSessionSkeleton = useDelayedLoading(!user);
  const showConversationSkeleton = useDelayedLoading(
    Boolean(activeConversationId && activeConversationQuery.isPending),
  );
  const activeConversation =
    activeConversationQuery.data?.id === activeConversationId
      ? activeConversationQuery.data
      : null;
  const activeMessages = activeConversation?.messages ?? [];
  const visiblePendingMessage =
    pendingMessage?.targetConversationId === activeConversationId
      ? pendingMessage
      : null;
  const displayedMessages = visiblePendingMessage
    ? [...activeMessages, visiblePendingMessage]
    : activeMessages;
  const isSendingForActiveConversation =
    sending && sendingConversationId === activeConversationId;

  useEffect(() => {
    const pane = messagesRef.current;
    if (pane) pane.scrollTop = pane.scrollHeight;
  }, [
    activeConversation?.id,
    displayedMessages.length,
    isSendingForActiveConversation,
  ]);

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
    }
  }, [router]);

  function openConversation(id: string) {
    setError("");
    if (activeConversationId !== id) {
      router.push(`/chat/${encodeURIComponent(id)}`);
    }
    setMobileSidebarOpen(false);
  }

  async function createConversation() {
    if (!user) return;
    setConversationAction(true);
    setError("");
    try {
      const conversation = await apiRequest<Conversation>("/ai/conversations", {
        method: "POST",
        body: JSON.stringify({ title: "New conversation" }),
      });
      queryClient.setQueryData<Conversation[]>(
        conversationsQueryKey(user.id),
        (items) => [conversation, ...(items ?? [])],
      );
      queryClient.setQueryData(
        conversationQueryKey(user.id, conversation.id),
        conversation,
      );
      router.push(`/chat/${encodeURIComponent(conversation.id)}`);
      setMobileSidebarOpen(false);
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

  async function submitMessage(
    content: string,
    targetConversationId: string | null,
    retryMessage?: PendingMessage,
  ) {
    if (!user || sendingRef.current || !content.trim()) return;
    if (pendingMessage && !retryMessage) return;

    sendingRef.current = true;
    const optimistic = retryMessage
      ? { ...retryMessage, status: "sending" as const }
      : {
          id: `optimistic-${crypto.randomUUID()}`,
          clientMessageId: crypto.randomUUID(),
          conversationId: targetConversationId ?? "",
          targetConversationId,
          role: "user" as const,
          content,
          createdAt: new Date().toISOString(),
          status: "sending" as const,
          baselineMessageCount:
            targetConversationId === activeConversationId
              ? activeMessages.length
              : 0,
        };
    setPendingMessage(optimistic);
    setMessage("");
    setSending(true);
    setSendingConversationId(targetConversationId);
    setError("");
    try {
      const response = await apiRequest<ChatResponse>("/ai/chat", {
        method: "POST",
        body: JSON.stringify({
          message: content,
          clientMessageId: optimistic.clientMessageId,
          ...(targetConversationId
            ? { conversationId: targetConversationId }
            : {}),
        }),
      });
      const now = new Date().toISOString();
      const userMessage: Message = {
        id: optimistic.id,
        conversationId: response.conversationId,
        role: "user",
        content,
        createdAt: optimistic.createdAt,
      };
      const assistantMessage: Message = {
        id: `optimistic-${crypto.randomUUID()}`,
        conversationId: response.conversationId,
        role: "assistant",
        content: response.reply,
        createdAt: now,
      };
      const conversationKey = conversationQueryKey(
        user.id,
        response.conversationId,
      );
      queryClient.setQueryData<Conversation>(conversationKey, (current) => {
        const existingMessages = current?.messages ?? [];
        const hasPersistedUserMessage = existingMessages
          .slice(optimistic.baselineMessageCount)
          .some((item) => item.role === "user" && item.content === content);
        const messages = hasPersistedUserMessage
          ? existingMessages
          : [...existingMessages, userMessage];
        return {
          ...current,
          id: response.conversationId,
          userId: user.id,
          title:
            current?.title ??
            (content.length <= 50
              ? content
              : `${content.slice(0, 47).trim()}...`),
          isPinned: current?.isPinned ?? false,
          createdAt: current?.createdAt ?? optimistic.createdAt,
          updatedAt: now,
          messages: [...messages, assistantMessage],
        };
      });
      void queryClient.invalidateQueries({
        queryKey: plannedQueryKey(user.id),
      });
      void queryClient.invalidateQueries({
        queryKey: dashboardOverviewQueryPrefix(user.id),
      });
      setPendingMessage(null);
      const currentSelection = getChatConversationId(window.location.pathname);
      if (
        currentSelection !== undefined &&
        currentSelection === targetConversationId
      ) {
        router.push(`/chat/${encodeURIComponent(response.conversationId)}`);
      }
      void queryClient.invalidateQueries({
        queryKey: conversationsQueryKey(user.id),
      });
      void queryClient.invalidateQueries({
        queryKey: conversationKey,
      });
    } catch (requestError) {
      setPendingMessage({ ...optimistic, status: "failed" });
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not send message",
      );
    } finally {
      sendingRef.current = false;
      setSending(false);
      setSendingConversationId(null);
    }
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await submitMessage(message.trim(), activeConversationId);
  }

  function retryPendingMessage() {
    if (pendingMessage?.status === "failed") {
      void submitMessage(
        pendingMessage.content,
        pendingMessage.targetConversationId,
        pendingMessage,
      );
    }
  }

  async function deleteConversation(id: string) {
    setConversationAction(true);
    setError("");
    try {
      await apiRequest<null>(`/ai/conversations/${id}`, {
        method: "DELETE",
      });
      if (user) {
        queryClient.setQueryData<Conversation[]>(
          conversationsQueryKey(user.id),
          (items) => items?.filter((item) => item.id !== id),
        );
        if (activeConversationId === id) {
          router.replace("/chat");
        }
        queryClient.removeQueries({
          queryKey: conversationQueryKey(user.id, id),
          exact: true,
        });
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
      updateConversationCache(updated, id);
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
      updateConversationCache(updated, conversation.id);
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

  function updateConversationCache(updated: Conversation, id: string) {
    if (!user) return;
    queryClient.setQueryData<Conversation[]>(
      conversationsQueryKey(user.id),
      (items) =>
        items
          ?.map((item) => (item.id === id ? { ...item, ...updated } : item))
          .sort(
            (left, right) =>
              Number(right.isPinned) - Number(left.isPinned) ||
              right.updatedAt.localeCompare(left.updatedAt),
          ),
    );
    queryClient.setQueryData<Conversation>(
      conversationQueryKey(user.id, id),
      (current) => (current ? { ...current, ...updated } : current),
    );
  }

  if (!user) {
    return (
      <main className="flex min-h-0 flex-1 items-center bg-background px-6">
        <div className="mx-auto w-full max-w-3xl">
          {showSessionSkeleton && <ChatMessagesSkeleton />}
        </div>
      </main>
    );
  }

  const assistantName = user.aiName || DEFAULT_AI_ASSISTANT_NAME;

  return (
    <div className="relative flex min-h-0 w-full flex-1 overflow-hidden">
      {mobileSidebarOpen && (
        <button
          type="button"
          aria-label="Close conversations menu"
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-foreground/30 backdrop-blur-[1px] md:hidden"
        />
      )}
      <aside
        aria-label="Conversation history"
        className={`fixed inset-y-0 left-0 z-50 flex w-[min(84vw,18rem)] flex-col border-r border-border bg-surface px-3 py-4 transition-transform duration-200 motion-reduce:transition-none md:relative md:z-0 md:w-60 md:shrink-0 md:translate-x-0 md:border-r md:bg-transparent md:px-3 md:py-5 ${
          mobileSidebarOpen
            ? "translate-x-0"
            : "-translate-x-full md:translate-x-0"
        }`}
      >
        <div className="flex items-center justify-between px-2">
          <div>
            <p className="text-sm font-semibold text-foreground">Chats</p>
          </div>
          <button
            type="button"
            aria-label="Close conversations"
            onClick={() => setMobileSidebarOpen(false)}
            className="rounded-md p-2 text-secondary hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure md:hidden"
          >
            <ConversationIcon name="close" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => void createConversation()}
          disabled={conversationAction}
          className="mt-4 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-secondary transition-colors hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:opacity-50"
        >
          <ConversationIcon name="plus" />
          New conversation
        </button>

        {conversationsQuery.isError && (
          <p role="alert" className="mx-2 mt-4 text-sm text-danger">
            {conversationsQuery.error instanceof Error
              ? conversationsQuery.error.message
              : "Could not load conversations."}
          </p>
        )}

        {conversationsQuery.isPending ? (
          showConversationsSkeleton ? (
            <ConversationListSkeleton />
          ) : null
        ) : conversationsQuery.isError && !conversationsQuery.data ? (
          <button
            type="button"
            onClick={() => void conversationsQuery.refetch()}
            className="mx-2 mt-2 text-left text-sm font-medium text-brand-blue underline dark:text-brand-cyan"
          >
            Try again
          </button>
        ) : conversations.length === 0 ? (
          <p className="mt-4 px-2 text-sm text-secondary">
            No conversations yet.
          </p>
        ) : (
          <div className="mt-4 min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain">
            {conversations.map((conversation) => (
              <div
                key={conversation.id}
                className={`group relative rounded-lg transition-colors ${
                  activeConversationId === conversation.id
                    ? "bg-brand-azure/10"
                    : "hover:bg-background"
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
                        aria-current={
                          activeConversationId === conversation.id
                            ? "page"
                            : undefined
                        }
                        className="flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] leading-5 text-secondary transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-azure"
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
                          className="rounded-md p-1.5 text-secondary opacity-100 transition-colors hover:bg-surface-elevated hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100"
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

      <section className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
        <button
          type="button"
          aria-label="Open conversations"
          aria-expanded={mobileSidebarOpen}
          onClick={() => setMobileSidebarOpen(true)}
          className="absolute left-3 top-3 z-10 rounded-lg p-2 text-secondary transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure md:hidden"
        >
          <ConversationIcon name="menu" />
        </button>
        <div
          ref={messagesRef}
          aria-live="polite"
          className="flex min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-14 sm:px-6 md:pt-0"
        >
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 py-6 sm:py-10">
            {error && (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-lg border border-danger/20 bg-danger-surface px-4 py-3 text-sm text-danger"
              >
                <p>{error}</p>
                {pendingMessage?.status === "failed" && (
                  <button
                    type="button"
                    onClick={retryPendingMessage}
                    className="shrink-0 font-medium underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            {activeConversationQuery.isError && activeConversation && (
              <p
                role="alert"
                className="rounded-lg border border-danger/20 bg-danger-surface px-4 py-3 text-sm text-danger"
              >
                Could not refresh this conversation. Showing saved messages.
              </p>
            )}

            {activeConversationId && activeConversationQuery.isPending ? (
              showConversationSkeleton ? (
                <ChatMessagesSkeleton />
              ) : null
            ) : activeConversationId &&
              activeConversationQuery.isError &&
              !activeConversation ? (
              <div role="alert" className="text-sm text-danger">
                <p>
                  {activeConversationQuery.error instanceof Error
                    ? activeConversationQuery.error.message
                    : "Could not load conversation."}
                </p>
                <button
                  type="button"
                  onClick={() => void activeConversationQuery.refetch()}
                  className="mt-2 font-medium underline underline-offset-2"
                >
                  Try again
                </button>
              </div>
            ) : !displayedMessages.length ? (
              <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
                <span className="mb-5 flex size-11 items-center justify-center rounded-2xl bg-brand-azure/10 text-brand-blue dark:text-brand-cyan">
                  <ConversationIcon name="assistant" />
                </span>
                <WelcomeGreeting
                  key={`${user.id}-${activeConversationId ?? "new"}`}
                  userId={user.id}
                  assistantName={assistantName}
                  timeZone={normalizeTimeZone(user.timeZone)}
                  plannedItems={
                    queryClient.getQueryData<{
                      items: GreetingPlanItem[];
                    }>(plannedQueryKey(user.id))?.items
                  }
                />
                <div className="mt-6 flex max-w-xl flex-wrap justify-center gap-2">
                  {[
                    "Help me plan my day",
                    "Summarize what we discussed",
                    "Schedule an event",
                  ].map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => {
                        setMessage(suggestion);
                        messageInputRef.current?.focus();
                      }}
                      className="rounded-full border border-border px-3.5 py-2 text-xs font-medium text-secondary transition-colors hover:border-brand-azure/40 hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure sm:text-sm"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-8">
                {displayedMessages.map((item) =>
                  item.role === "user" ? (
                    <article
                      key={item.id}
                      className="ml-auto max-w-[88%] whitespace-pre-wrap break-words rounded-2xl bg-surface-elevated px-4 py-3 text-sm leading-6 text-foreground sm:max-w-[80%]"
                    >
                      {item.content}
                      {pendingMessage?.id === item.id &&
                        pendingMessage.status === "failed" && (
                          <div className="mt-2 flex items-center justify-between gap-3 border-t border-border pt-2 text-xs text-danger">
                            <p>Message not sent.</p>
                            <button
                              type="button"
                              onClick={retryPendingMessage}
                              className="font-medium underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
                            >
                              Retry
                            </button>
                          </div>
                        )}
                    </article>
                  ) : (
                    <article
                      key={item.id}
                      className="max-w-none break-words text-sm leading-7 text-foreground"
                    >
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                          h1: ({ children }) => (
                            <h2 className="mb-3 mt-6 text-xl font-semibold tracking-tight first:mt-0">
                              {children}
                            </h2>
                          ),
                          h2: ({ children }) => (
                            <h3 className="mb-2 mt-5 text-lg font-semibold tracking-tight first:mt-0">
                              {children}
                            </h3>
                          ),
                          h3: ({ children }) => (
                            <h4 className="mb-2 mt-4 text-base font-semibold">
                              {children}
                            </h4>
                          ),
                          p: ({ children }) => (
                            <p className="mb-3 last:mb-0">{children}</p>
                          ),
                          ul: ({ children }) => (
                            <ul className="mb-4 ml-5 list-disc space-y-1 marker:text-brand-azure">
                              {children}
                            </ul>
                          ),
                          ol: ({ children }) => (
                            <ol className="mb-4 ml-5 list-decimal space-y-1 marker:text-muted">
                              {children}
                            </ol>
                          ),
                          blockquote: ({ children }) => (
                            <blockquote className="my-4 border-l-2 border-brand-azure/50 pl-4 text-secondary">
                              {children}
                            </blockquote>
                          ),
                          a: ({ children, href }) => (
                            <a
                              href={href}
                              target="_blank"
                              rel="noreferrer"
                              className="text-brand-blue underline decoration-brand-azure/40 underline-offset-2 hover:decoration-brand-azure dark:text-brand-cyan"
                            >
                              {children}
                            </a>
                          ),
                          code: ({ children }) => (
                            <code className="rounded-md bg-surface-elevated px-1.5 py-0.5 font-mono text-[0.88em] text-brand-indigo dark:text-brand-cyan">
                              {children}
                            </code>
                          ),
                          pre: ({ children }) => (
                            <pre className="my-4 overflow-x-auto rounded-xl border border-border bg-surface px-4 py-3 font-mono text-[13px] leading-6 [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-foreground">
                              {children}
                            </pre>
                          ),
                          table: ({ children }) => (
                            <div className="my-4 overflow-x-auto rounded-lg border border-border">
                              <table className="w-full border-collapse text-left text-sm">
                                {children}
                              </table>
                            </div>
                          ),
                          th: ({ children }) => (
                            <th className="border-b border-border bg-surface px-3 py-2 font-semibold">
                              {children}
                            </th>
                          ),
                          td: ({ children }) => (
                            <td className="border-b border-border px-3 py-2">
                              {children}
                            </td>
                          ),
                          hr: () => <hr className="my-5 border-border" />,
                        }}
                      >
                        {item.content}
                      </ReactMarkdown>
                    </article>
                  ),
                )}
              </div>
            )}

            {isSendingForActiveConversation && (
              <div
                role="status"
                className="inline-flex items-center gap-2 self-start text-sm text-secondary"
              >
                <span className="flex gap-1" aria-hidden="true">
                  <span className="size-1.5 animate-pulse rounded-full bg-brand-azure" />
                  <span className="size-1.5 animate-pulse rounded-full bg-brand-azure [animation-delay:150ms]" />
                  <span className="size-1.5 animate-pulse rounded-full bg-brand-azure [animation-delay:300ms]" />
                </span>
                {assistantName} is thinking…
              </div>
            )}
          </div>
        </div>

        <form
          onSubmit={sendMessage}
          className="shrink-0 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-6"
        >
          <div className="mx-auto max-w-3xl rounded-[22px] border border-border bg-surface-elevated p-2 shadow-sm transition-colors focus-within:border-brand-azure/60 focus-within:ring-2 focus-within:ring-brand-azure/10">
            <div className="flex items-end gap-2">
              <textarea
                ref={messageInputRef}
                aria-label={`Message ${assistantName}`}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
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
                rows={1}
                className="max-h-48 min-h-11 min-w-0 flex-1 resize-none overflow-y-hidden bg-transparent px-3 py-2.5 text-sm leading-6 text-foreground outline-none placeholder:text-muted disabled:opacity-60"
                placeholder={`Message ${assistantName}...`}
                required
                maxLength={4000}
                disabled={
                  sending ||
                  pendingMessage?.status === "failed" ||
                  Boolean(
                    activeConversationId && activeConversationQuery.isPending,
                  )
                }
              />
              <button
                type="submit"
                aria-label={sending ? "Sending message" : "Send message"}
                disabled={
                  sending ||
                  pendingMessage?.status === "failed" ||
                  Boolean(
                    activeConversationId && activeConversationQuery.isPending,
                  ) ||
                  !message.trim()
                }
                className="mb-0.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-azure text-white transition-colors hover:bg-brand-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:cursor-not-allowed disabled:bg-border disabled:text-muted"
              >
                {sending ? (
                  <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white motion-reduce:animate-none" />
                ) : (
                  <ConversationIcon name="send" />
                )}
              </button>
            </div>
            <p className="px-3 pb-1 pt-0.5 text-[11px] text-muted">
              Enter to send · Shift + Enter for a new line
            </p>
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

function WelcomeGreeting({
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
      <p className="mb-2 text-lg font-medium text-brand-blue dark:text-brand-cyan">
        Hey, I&apos;m {assistantName}
      </p>
      <h1 className="max-w-2xl text-balance text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
        {greeting.text}
      </h1>
    </>
  );
}

function ConversationIcon({
  name,
}: {
  name:
    "assistant" | "check" | "close" | "menu" | "more" | "pin" | "plus" | "send";
}) {
  const paths = {
    assistant: (
      <path d="M12 3v3m0 12v3m9-9h-3m-12 0H3m15.36-6.36-2.12 2.12m-8.48 8.48-2.12 2.12m12.72 0-2.12-2.12m-8.48-8.48L5.64 5.64" />
    ),
    check: <path d="m5 12 4 4L19 6" />,
    close: <path d="m6 6 12 12M18 6 6 18" />,
    menu: (
      <>
        <path d="M4 6h16M4 12h16M4 18h16" />
      </>
    ),
    more: (
      <>
        <circle cx="5" cy="12" r="1" />
        <circle cx="12" cy="12" r="1" />
        <circle cx="19" cy="12" r="1" />
      </>
    ),
    pin: <path d="m16 3 5 5-4 1-4 4-1 4-3-3-5 5m9-14-2 2m4 0-3 3" />,
    plus: <path d="M12 5v14m7-7H5" />,
    send: <path d="m5 12 14-7-5 14-3-6-6-1Z" />,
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

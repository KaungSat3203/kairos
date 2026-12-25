"use client";

import Image from "next/image";
import { useEffect, useState, useSyncExternalStore } from "react";

const USER_MESSAGE =
  "I need to prepare for my interview tomorrow, finish my portfolio, and remind me to email the recruiter.";

const ACTIONS = [
  {
    kind: "Task created",
    title: "Prepare for interview",
    details: ["Due: Tomorrow", "Priority: High"],
  },
  {
    kind: "Task created",
    title: "Finish portfolio",
    details: ["Due: Tomorrow"],
  },
  {
    kind: "Reminder organized",
    title: "Email the recruiter",
    details: ["Scheduled: Tomorrow morning"],
  },
] as const;

type DemoStage =
  | "idle"
  | "typing"
  | "thinking"
  | "organizing"
  | "complete";

type DemoState = {
  stage: DemoStage;
  userMessage: string;
  showAcknowledgement: boolean;
  visibleActions: number;
  completedActions: number;
  showClosing: boolean;
};

const EMPTY_STATE: DemoState = {
  stage: "idle",
  userMessage: "",
  showAcknowledgement: false,
  visibleActions: 0,
  completedActions: 0,
  showClosing: false,
};

const COMPLETE_STATE: DemoState = {
  stage: "complete",
  userMessage: USER_MESSAGE,
  showAcknowledgement: true,
  visibleActions: ACTIONS.length,
  completedActions: ACTIONS.length,
  showClosing: true,
};

function subscribeToMotionPreference(onChange: () => void) {
  const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  mediaQuery.addEventListener("change", onChange);
  return () => mediaQuery.removeEventListener("change", onChange);
}

function getMotionPreference() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function CompletedMark() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      className="landing-reveal size-4"
    >
      <circle cx="8" cy="8" r="7" fill="currentColor" />
      <path
        d="m4.5 8.2 2.2 2.1 4.8-4.6"
        stroke="var(--surface)"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TypingIndicator() {
  return (
    <div className="inline-flex items-center gap-2 text-xs text-secondary">
      <span className="flex gap-1" aria-hidden="true">
        <span className="size-1.5 animate-pulse rounded-full bg-brand-azure motion-reduce:animate-none" />
        <span className="size-1.5 animate-pulse rounded-full bg-brand-azure [animation-delay:150ms] motion-reduce:animate-none" />
        <span className="size-1.5 animate-pulse rounded-full bg-brand-azure [animation-delay:300ms] motion-reduce:animate-none" />
      </span>
      Kairos is thinking
    </div>
  );
}

export default function LandingAgentDemo() {
  const prefersReducedMotion = useSyncExternalStore(
    subscribeToMotionPreference,
    getMotionPreference,
    () => false,
  );
  const [demo, setDemo] = useState<DemoState>(EMPTY_STATE);

  useEffect(() => {
    if (prefersReducedMotion) return;

    let cancelled = false;
    let timer: number | undefined;
    const schedule = (callback: () => void, delay: number) => {
      timer = window.setTimeout(() => {
        timer = undefined;
        if (!cancelled) callback();
      }, delay);
    };

    const revealAction = (index: number) => {
      if (index === ACTIONS.length) {
        schedule(() => {
          setDemo((current) => ({
            ...current,
            stage: "complete",
            showClosing: true,
          }));
          schedule(startCycle, 3600);
        }, 560);
        return;
      }

      setDemo((current) => ({
        ...current,
        stage: "organizing",
        visibleActions: index + 1,
      }));
      schedule(() => {
        setDemo((current) => ({
          ...current,
          completedActions: index + 1,
        }));
        schedule(() => revealAction(index + 1), 430);
      }, 340);
    };

    const startCycle = () => {
      schedule(() => {
        setDemo(EMPTY_STATE);
        schedule(() => {
          let characterIndex = 0;
          const typeNextCharacter = () => {
            characterIndex += 1;
            setDemo((current) => ({
              ...current,
              stage: "typing",
              userMessage: USER_MESSAGE.slice(0, characterIndex),
            }));

            if (characterIndex < USER_MESSAGE.length) {
              schedule(typeNextCharacter, 24);
              return;
            }

            schedule(() => {
              setDemo((current) => ({ ...current, stage: "thinking" }));
              schedule(() => {
                setDemo((current) => ({
                  ...current,
                  stage: "organizing",
                  showAcknowledgement: true,
                }));
                schedule(() => revealAction(0), 480);
              }, 820);
            }, 260);
          };

          typeNextCharacter();
        }, 700);
      }, 0);
    };

    startCycle();
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [prefersReducedMotion]);

  const visibleDemo = prefersReducedMotion ? COMPLETE_STATE : demo;

  return (
    <figure
      aria-label="Simulated Kairos conversation organizing interview preparation"
      className="overflow-hidden rounded-xl border border-border bg-surface"
    >
      <figcaption className="flex h-12 items-center justify-between gap-3 border-b border-border px-4">
        <span className="flex min-w-0 items-center gap-2.5">
          <Image
            src="/Kairos.svg"
            alt=""
            width={935}
            height={995}
            className="size-5 shrink-0 object-contain"
          />
          <span className="truncate text-xs font-semibold">Kairos</span>
          <span className="text-xs text-muted">AI assistant</span>
        </span>
        <span className="shrink-0 text-[10px] font-medium text-muted">
          SIMULATED DEMO
        </span>
      </figcaption>

      <div
        aria-live="off"
        className="flex min-h-[440px] flex-col gap-4 p-4 sm:min-h-[460px] sm:p-5"
      >
        <div className="flex min-h-8 items-center gap-2 border-b border-border pb-3">
          <span className="text-[11px] font-medium text-brand-blue dark:text-brand-cyan">
            New conversation
          </span>
          <span className="ml-auto text-[10px] text-muted">AI agent</span>
        </div>

        {visibleDemo.userMessage && (
          <div className="landing-reveal ml-auto max-w-[94%] rounded-2xl bg-surface-elevated px-3.5 py-2.5 text-xs leading-5 text-foreground sm:max-w-[88%] sm:text-[13px]">
            {visibleDemo.userMessage}
            {visibleDemo.stage === "typing" && (
              <span
                aria-hidden="true"
                className="ml-0.5 inline-block h-3.5 w-px animate-pulse bg-brand-azure align-middle motion-reduce:animate-none"
              />
            )}
          </div>
        )}

        {visibleDemo.stage === "thinking" && <TypingIndicator />}

        {visibleDemo.showAcknowledgement && (
          <div className="landing-reveal max-w-[96%] text-xs leading-5 text-foreground sm:text-[13px]">
            <p className="mb-3">
              Got it. I&apos;ll organize these into your schedule.
            </p>
            {visibleDemo.visibleActions > 0 && (
              <ul className="divide-y divide-border border-y border-border">
                {ACTIONS.slice(0, visibleDemo.visibleActions).map((action, index) => {
                  const completed = index < visibleDemo.completedActions;
                  return (
                    <li
                      key={action.title}
                      className="landing-reveal flex gap-2.5 py-2.5 first:pt-2.5 last:pb-2.5"
                    >
                      <span
                        className={`mt-0.5 shrink-0 ${
                          completed ? "text-success" : "text-muted"
                        }`}
                      >
                        {completed ? (
                          <CompletedMark />
                        ) : (
                          <span className="block size-4 rounded-full border border-border" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                          <span className="text-[10px] font-medium uppercase tracking-wide text-muted">
                            {action.kind}
                          </span>
                          <span
                            className={`text-[10px] transition-colors duration-150 motion-reduce:transition-none ${
                              completed ? "text-success" : "text-muted"
                            }`}
                          >
                            {completed
                              ? action.kind === "Reminder organized"
                                ? "Set"
                                : "Added"
                              : "Organizing"}
                          </span>
                        </span>
                        <span className="mt-0.5 block text-xs font-medium text-foreground">
                          {action.title}
                        </span>
                        <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-secondary">
                          {action.details.map((detail) => (
                            <span key={detail}>{detail}</span>
                          ))}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {visibleDemo.showClosing && (
          <p className="landing-reveal max-w-[96%] text-xs font-medium leading-5 text-foreground sm:text-[13px]">
            Everything is organized. You&apos;re ready to go.
          </p>
        )}

        {visibleDemo.stage === "idle" && (
          <p className="mt-auto text-xs text-muted">
            Tell Kairos what you need to get done.
          </p>
        )}
      </div>
    </figure>
  );
}

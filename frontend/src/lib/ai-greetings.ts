export type GreetingPlanItem =
  | {
      type: "task";
      completed: boolean;
    }
  | {
      type: "event";
      startAt: string;
    };

export type GreetingContext = {
  assistantName: string;
  timeZone: string;
  plannedItems?: GreetingPlanItem[];
  now?: Date;
};

type GreetingStyle =
  | "friendly"
  | "casual"
  | "playful"
  | "motivational"
  | "clever"
  | "minimal"
  | "professional"
  | "morning"
  | "afternoon"
  | "evening"
  | "upcoming-event"
  | "pending-tasks"
  | "clear-schedule";

type GreetingTemplate = {
  id: string;
  style: GreetingStyle;
  text: string;
};

export type SelectedGreeting = {
  id: string;
  text: string;
};

const greetings: GreetingTemplate[] = [
  {
    id: "friendly-open-question",
    style: "friendly",
    text: "What's on your mind today?",
  },
  {
    id: "friendly-welcome",
    style: "friendly",
    text: "Welcome back! What shall we work on?",
  },
  {
    id: "friendly-good-see",
    style: "friendly",
    text: "Good to see you. What can I help with?",
  },
  {
    id: "casual-get-into",
    style: "casual",
    text: "Hey there! Anything interesting brewing today?",
  },
  {
    id: "casual-what-next",
    style: "casual",
    text: "Alright, what are we getting into?",
  },
  {
    id: "playful-combination",
    style: "playful",
    text: "Your ideas, my assistance. Sounds like a good combination.",
  },
  {
    id: "playful-mission",
    style: "playful",
    text: "Ready when you are—what's the mission?",
  },
  {
    id: "motivational-fresh",
    style: "motivational",
    text: "A fresh start. What's one thing you'd like to move forward?",
  },
  {
    id: "motivational-progress",
    style: "motivational",
    text: "Let's turn one good idea into progress.",
  },
  {
    id: "clever-next-idea",
    style: "clever",
    text: "Your next good idea called. Want to pick up?",
  },
  {
    id: "clever-minutes",
    style: "clever",
    text: "Let's make the next few minutes count.",
  },
  { id: "minimal-mind", style: "minimal", text: "What's on your mind?" },
  { id: "minimal-begin", style: "minimal", text: "Where should we begin?" },
  {
    id: "professional-priorities",
    style: "professional",
    text: "How can I support your priorities today?",
  },
  {
    id: "professional-organize",
    style: "professional",
    text: "Ready to help you organize what matters.",
  },
  {
    id: "morning-count",
    style: "morning",
    text: "Good morning! Ready to make today count?",
  },
  {
    id: "morning-ready",
    style: "morning",
    text: "Morning—{assistantName} is ready when you are.",
  },
  {
    id: "afternoon-focus",
    style: "afternoon",
    text: "Good afternoon. What's worth your attention next?",
  },
  {
    id: "afternoon-going",
    style: "afternoon",
    text: "Hope your day's going well. How can I help?",
  },
  {
    id: "evening-wrap",
    style: "evening",
    text: "Good evening. Want to wrap something up or plan ahead?",
  },
  {
    id: "evening-stock",
    style: "evening",
    text: "Taking stock of the day? I can help.",
  },
  {
    id: "event-prepare",
    style: "upcoming-event",
    text: "You've got something coming up. Want to get prepared?",
  },
  {
    id: "event-calendar",
    style: "upcoming-event",
    text: "There's a scheduled event ahead. Need a hand getting ready?",
  },
  {
    id: "event-review",
    style: "upcoming-event",
    text: "An event is on the horizon. Want to review your plans?",
  },
  {
    id: "tasks-plan",
    style: "pending-tasks",
    text: "We've got {pendingTaskCount} things to tackle. Shall we make a plan?",
  },
  {
    id: "tasks-first-step",
    style: "pending-tasks",
    text: "A few tasks are waiting. Which one should we start with?",
  },
  {
    id: "tasks-name",
    style: "pending-tasks",
    text: "{assistantName} is ready to help you choose a first step.",
  },
  {
    id: "clear-room",
    style: "clear-schedule",
    text: "Your upcoming plans look clear. Anything you'd like to get started on?",
  },
  {
    id: "clear-breathing",
    style: "clear-schedule",
    text: "A little breathing room—what would you like to use it for?",
  },
  {
    id: "clear-plan",
    style: "clear-schedule",
    text: "Nothing is waiting on your schedule. Want to plan ahead?",
  },
];

function localHour(date: Date, timeZone: string) {
  return getHourInTimezone(date, timeZone);
}

export function selectGreeting(
  context: GreetingContext,
  recentlyShown: string[] = [],
): SelectedGreeting {
  const now = context.now ?? new Date();
  const pendingTaskCount =
    context.plannedItems?.filter(
      (item) => item.type === "task" && !item.completed,
    ).length ?? 0;
  const upcomingEventCount =
    context.plannedItems?.filter(
      (item) =>
        item.type === "event" &&
        new Date(item.startAt).getTime() >= now.getTime(),
    ).length ?? 0;

  let preferredStyles: GreetingStyle[];
  if (upcomingEventCount > 0) {
    preferredStyles = ["upcoming-event"];
  } else if (pendingTaskCount > 0) {
    preferredStyles = ["pending-tasks"];
  } else if (
    context.plannedItems &&
    pendingTaskCount === 0 &&
    upcomingEventCount === 0
  ) {
    preferredStyles = ["clear-schedule"];
  } else {
    const hour = localHour(now, context.timeZone);
    preferredStyles =
      hour < 12 ? ["morning"] : hour < 17 ? ["afternoon"] : ["evening"];
    preferredStyles.push(
      "friendly",
      "casual",
      "playful",
      "motivational",
      "clever",
      "minimal",
      "professional",
    );
  }

  const eligible = greetings.filter((greeting) =>
    preferredStyles.includes(greeting.style),
  );
  const fresh = eligible.filter(
    (greeting) => !recentlyShown.includes(greeting.id),
  );
  const choices = fresh.length > 0 ? fresh : eligible;
  const selected = choices[Math.floor(Math.random() * choices.length)];
  const text = selected.text
    .replaceAll("{assistantName}", context.assistantName)
    .replaceAll("{pendingTaskCount}", String(pendingTaskCount));

  return { id: selected.id, text };
}

const RECENT_GREETING_LIMIT = 6;
const recentGreetingHistory = new Map<string, string[]>();

export function readRecentGreetingIds(userId: string): string[] {
  return recentGreetingHistory.get(userId) ?? [];
}

export function rememberGreeting(userId: string, greetingId: string) {
  const recent = readRecentGreetingIds(userId).filter(
    (id) => id !== greetingId,
  );
  recentGreetingHistory.set(
    userId,
    [greetingId, ...recent].slice(0, RECENT_GREETING_LIMIT),
  );
}
import { getHourInTimezone } from "@/lib/time-zone";

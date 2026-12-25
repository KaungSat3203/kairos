"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import LandingAgentDemo from "@/components/landing-agent-demo";
import { getAccessToken, getStoredUser } from "@/lib/auth";

function Brand({ priority = false }: { priority?: boolean }) {
  return (
    <Link
      href="/"
      aria-label="Kairos home"
      className="inline-flex items-center gap-2 rounded-md text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-azure"
    >
      <Image
        src="/Kairos.svg"
        alt=""
        width={935}
        height={995}
        priority={priority}
        className="size-7 object-contain"
      />
      <span>Kairos</span>
    </Link>
  );
}

function GetStartedLink() {
  return (
    <Link
      href="/register"
      className="inline-flex min-h-11 items-center justify-center rounded-lg bg-brand-azure px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure motion-reduce:transition-none"
    >
      Get started
    </Link>
  );
}

export default function LandingPage({
  currentYear,
}: {
  currentYear: number;
}) {
  const router = useRouter();

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("kairos_theme");
    const initialTheme =
      savedTheme === "light" || savedTheme === "dark"
        ? savedTheme
        : window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
    document.documentElement.dataset.theme = initialTheme;

    if (getAccessToken() && getStoredUser()) {
      router.replace("/dashboard");
    }
  }, [router]);

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border">
        <nav
          aria-label="Main navigation"
          className="mx-auto flex h-[76px] max-w-7xl items-center justify-between px-6 xl:px-10"
        >
          <Brand priority />
          <div className="flex items-center gap-5 sm:gap-7">
            <Link
              href="/login"
              className="rounded-sm text-sm font-medium text-secondary transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-azure motion-reduce:transition-none"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="inline-flex min-h-10 items-center justify-center rounded-lg bg-brand-azure px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure motion-reduce:transition-none"
            >
              Get started
            </Link>
          </div>
        </nav>
      </header>

      <section
        aria-labelledby="hero-heading"
        className="mx-auto grid max-w-7xl items-center gap-14 px-6 py-16 sm:py-20 md:grid-cols-[0.88fr_1.12fr] md:gap-8 lg:gap-12 lg:px-10 lg:py-24"
      >
        <div className="max-w-xl">
          <p className="mb-6 max-w-md text-sm font-medium leading-6 text-brand-blue dark:text-brand-cyan sm:text-base">
            Your AI productivity agent.
          </p>
          <h1
            id="hero-heading"
            className="text-[44px] font-semibold leading-[1.08] tracking-[-0.055em] sm:text-5xl md:text-[54px] xl:text-[68px]"
          >
            Don&apos;t manage everything. Just tell Kairos.
          </h1>
          <p className="mt-6 max-w-lg text-base leading-7 text-secondary sm:text-lg sm:leading-8">
            Tell Kairos what you need to get done. It organizes your tasks,
            plans your schedule, and takes care of the details.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-4">
            <GetStartedLink />
          </div>
        </div>

        <div className="min-w-0">
          <LandingAgentDemo />
        </div>
      </section>

      <section
        aria-labelledby="features-heading"
        className="border-y border-border bg-surface"
      >
        <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-10">
          <h2
            id="features-heading"
            className="mb-10 max-w-xl text-2xl font-semibold tracking-tight sm:text-3xl"
          >
            A little less to manage. A little more room to think.
          </h2>
          <div className="grid gap-9 sm:grid-cols-3 sm:gap-8">
            <article className="border-t border-border pt-5">
              <h3 className="text-base font-semibold">
                Tell it what you need.
              </h3>
              <p className="mt-3 text-sm leading-6 text-secondary">
                Describe what is on your mind in plain language. Kairos turns
                the details into clear next steps.
              </p>
            </article>
            <article className="border-t border-border pt-5">
              <h3 className="text-base font-semibold">
                Let it organize your time.
              </h3>
              <p className="mt-3 text-sm leading-6 text-secondary">
                Tasks, events, and reminders come together in a plan that fits
                your day.
              </p>
            </article>
            <article className="border-t border-border pt-5">
              <h3 className="text-base font-semibold">
                Stay one step ahead.
              </h3>
              <p className="mt-3 text-sm leading-6 text-secondary">
                See what needs attention next and make space for the work that
                matters.
              </p>
            </article>
          </div>
        </div>
      </section>

      <section
        aria-labelledby="closing-heading"
        className="mx-auto max-w-7xl px-6 py-20 sm:py-24 lg:px-10"
      >
        <div className="max-w-2xl">
          <h2
            id="closing-heading"
            className="text-3xl font-semibold tracking-tight sm:text-4xl"
          >
            Your next moment starts here.
          </h2>
          <p className="mt-4 text-base leading-7 text-secondary">
            A little more clarity. A little less chaos.
          </p>
          <div className="mt-7">
            <GetStartedLink />
          </div>
        </div>
      </section>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-6 sm:flex-row sm:items-center sm:justify-between lg:px-10">
          <Brand />
          <p className="text-xs text-muted">
            © {currentYear} Kairos. All rights reserved.
          </p>
        </div>
      </footer>
    </main>
  );
}

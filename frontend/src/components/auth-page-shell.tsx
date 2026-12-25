"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { API_URL } from "@/lib/api";

export const AUTH_INPUT_CLASS_NAME =
  "mt-2 w-full rounded-lg border border-border bg-background px-3.5 py-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted focus:border-brand-azure focus:ring-2 focus:ring-brand-azure/20 disabled:cursor-not-allowed disabled:opacity-60";

export const AUTH_PRIMARY_BUTTON_CLASS_NAME =
  "inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-brand-azure px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none";

function AuthBrand() {
  return (
    <Link
      href="/"
      aria-label="Kairos home"
      className="inline-flex w-fit items-center gap-2 rounded-md text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-azure"
    >
      <Image
        src="/Kairos.svg"
        alt=""
        width={935}
        height={995}
        className="size-7 object-contain"
      />
      <span>Kairos</span>
    </Link>
  );
}

export function AuthPageShell({ children }: { children: ReactNode }) {
  useEffect(() => {
    const savedTheme = window.localStorage.getItem("kairos_theme");
    const initialTheme =
      savedTheme === "light" || savedTheme === "dark"
        ? savedTheme
        : window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
    document.documentElement.dataset.theme = initialTheme;
  }, []);

  return (
    <main className="min-h-dvh bg-background text-foreground lg:grid lg:grid-cols-2">
      <section className="hidden min-h-dvh flex-col justify-between border-r border-border bg-surface px-10 py-9 lg:flex xl:px-16">
        <AuthBrand />
        <div className="max-w-xl">
          <p className="mb-5 text-sm font-medium text-brand-blue dark:text-brand-cyan">
            Your AI productivity agent
          </p>
          <h2 className="text-4xl font-semibold leading-tight tracking-[-0.04em] xl:text-5xl">
            Don&apos;t manage everything. Just tell Kairos.
          </h2>
          <p className="mt-5 max-w-md text-base leading-7 text-secondary">
            Organize your work and plan what comes next with a little more
            clarity.
          </p>
        </div>
        <p className="text-xs text-muted">Make room for what matters.</p>
      </section>

      <section className="flex min-h-dvh items-center justify-center px-6 py-10 sm:px-10">
        <div className="w-full max-w-[400px]">
          <div className="mb-12 flex items-center justify-between gap-4 lg:hidden">
            <AuthBrand />
            <span className="text-xs text-muted">AI productivity agent</span>
          </div>
          {children}
        </div>
      </section>
    </main>
  );
}

export function AuthDivider() {
  return (
    <div className="my-6 flex items-center gap-4" aria-hidden="true">
      <span className="h-px flex-1 bg-border" />
      <span className="text-xs text-muted">or continue with email</span>
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

export function GoogleAuthButton({
  disabled,
  loading,
  onStart,
}: {
  disabled: boolean;
  loading: boolean;
  onStart: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        onStart();
        const returnTo = encodeURIComponent(window.location.origin);
        window.open(`${API_URL}/auth/google?returnTo=${returnTo}`, "_self");
      }}
      className="mt-7 inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-lg border border-border bg-surface px-4 py-3 text-sm font-medium text-foreground transition-colors hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:cursor-wait disabled:opacity-60 motion-reduce:transition-none"
    >
      <span
        aria-hidden="true"
        className="font-semibold text-brand-blue dark:text-brand-cyan"
      >
        G
      </span>
      {loading ? "Connecting to Google…" : "Continue with Google"}
    </button>
  );
}

"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useEffect, useRef, useState } from "react";
import { API_URL, apiRequest } from "@/lib/api";
import {
  AuthUser,
  clearAuth,
  storeAccessToken,
  storeAuth,
} from "@/lib/auth";
import { detectBrowserTimezone } from "@/lib/time-zone";

type LoginResponse = {
  accessToken: string;
  user: AuthUser;
};

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const googleCallbackHandled = useRef(false);
  const googleStatus = searchParams.get("google");
  const googleReason = searchParams.get("reason");

  useEffect(() => {
    if (googleStatus !== "success" || googleCallbackHandled.current) return;
    googleCallbackHandled.current = true;
    setGoogleLoading(true);

    async function finishGoogleLogin() {
      try {
        const result = await apiRequest<{ accessToken: string }>(
          "/auth/refresh",
          { method: "POST" },
        );
        storeAccessToken(result.accessToken);
        const user = await apiRequest<AuthUser>("/auth/me");
        storeAuth(result.accessToken, user);
        router.replace("/dashboard");
      } catch (requestError) {
        clearAuth();
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Google sign-in could not be completed.",
        );
        setGoogleLoading(false);
      }
    }

    void finishGoogleLogin();
  }, [googleStatus, router]);

  const googleError =
    googleStatus === "error"
      ? googleReason === "cancelled"
        ? "Google sign-in was cancelled."
        : googleReason === "unavailable"
          ? "Google sign-in is not configured yet."
          : googleReason === "account"
            ? "This Kairos account is linked to a different Google account. Use that Google account or sign in with your password."
            : "Google sign-in could not be completed. Please try again."
      : "";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const timeZone = detectBrowserTimezone();
      const result = await apiRequest<LoginResponse>("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email,
          password,
          ...(timeZone ? { timeZone } : {}),
        }),
      });
      storeAuth(result.accessToken, result.user);
      router.push("/dashboard");
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : "Login failed",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6 text-foreground">
      <section className="w-full max-w-md rounded-xl border border-border bg-surface p-8">
        <p className="text-sm font-semibold uppercase tracking-[0.3em] text-muted">
          Kairos
        </p>
        <h1 className="mt-3 text-3xl font-semibold">Welcome back</h1>

        {googleError && (
          <p
            role="alert"
            className="mt-5 rounded-lg border border-danger/20 bg-danger-surface px-3 py-2 text-sm text-danger"
          >
            {googleError}
          </p>
        )}

        {searchParams.get("registered") === "1" && (
          <p className="mt-5 rounded-lg bg-success/10 px-3 py-2 text-sm text-success">
            Account created. Sign in to continue.
          </p>
        )}

        <button
          type="button"
          disabled={loading || googleLoading}
          onClick={() => {
            setError("");
            setGoogleLoading(true);
            const returnTo = encodeURIComponent(window.location.origin);
            window.open(
              `${API_URL}/auth/google?returnTo=${returnTo}`,
              "_self",
            );
          }}
          className="mt-7 flex w-full items-center justify-center gap-3 rounded-lg border border-border bg-surface px-4 py-3 text-sm font-medium text-foreground transition-colors hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:cursor-wait disabled:opacity-60"
        >
          <span
            aria-hidden="true"
            className="font-semibold text-brand-blue dark:text-brand-cyan"
          >
            G
          </span>
          {googleLoading ? "Connecting to Google…" : "Continue with Google"}
        </button>

        <div className="my-6 flex items-center gap-4" aria-hidden="true">
          <span className="h-px flex-1 bg-border" />
          <span className="text-xs text-muted">or</span>
          <span className="h-px flex-1 bg-border" />
        </div>

        <form className="space-y-5" onSubmit={handleSubmit}>
          <label className="block text-sm font-medium">
            Email
            <input
              className="mt-2 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-foreground outline-none focus:border-brand-azure focus:ring-2 focus:ring-brand-azure/20"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              type="email"
              autoComplete="email"
              required
              disabled={loading || googleLoading}
            />
          </label>
          <label className="block text-sm font-medium">
            Password
            <input
              className="mt-2 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-foreground outline-none focus:border-brand-azure focus:ring-2 focus:ring-brand-azure/20"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              type="password"
              autoComplete="current-password"
              required
              disabled={loading || googleLoading}
            />
          </label>

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-danger/20 bg-danger-surface px-3 py-2 text-sm text-danger"
            >
              {error}
            </p>
          )}

          <button
            className="w-full rounded-lg bg-brand-azure px-4 py-3 font-medium text-white transition-colors hover:bg-brand-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:cursor-not-allowed disabled:opacity-60"
            type="submit"
            disabled={loading || googleLoading}
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <p className="mt-6 text-sm text-secondary">
          Need an account?{" "}
          <Link
            className="font-medium text-brand-blue underline dark:text-brand-cyan"
            href="/register"
          >
            Create one
          </Link>
        </p>
      </section>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-background text-muted">
          <p className="text-sm">Loading...</p>
        </main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}

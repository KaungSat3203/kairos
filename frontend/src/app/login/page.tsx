"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useEffect, useRef, useState } from "react";
import { apiRequest } from "@/lib/api";
import {
  AuthUser,
  clearAuth,
  storeAccessToken,
  storeAuth,
} from "@/lib/auth";
import { detectBrowserTimezone } from "@/lib/time-zone";
import {
  AUTH_INPUT_CLASS_NAME,
  AUTH_PRIMARY_BUTTON_CLASS_NAME,
  AuthDivider,
  AuthPageShell,
  GoogleAuthButton,
} from "@/components/auth-page-shell";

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
    <AuthPageShell>
      <section>
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted">
          Sign in
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">
          Welcome back
        </h1>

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

        <GoogleAuthButton
          disabled={loading || googleLoading}
          loading={googleLoading}
          onStart={() => {
            setError("");
            setGoogleLoading(true);
          }}
        />
        <AuthDivider />

        <form
          className="space-y-5"
          onSubmit={handleSubmit}
          aria-busy={loading}
        >
          <label className="block text-sm font-medium">
            Email
            <input
              className={AUTH_INPUT_CLASS_NAME}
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
              className={AUTH_INPUT_CLASS_NAME}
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
            className={AUTH_PRIMARY_BUTTON_CLASS_NAME}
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
    </AuthPageShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <AuthPageShell>
          <p role="status" className="text-sm text-muted">
            Loading sign-in…
          </p>
        </AuthPageShell>
      }
    >
      <LoginForm />
    </Suspense>
  );
}

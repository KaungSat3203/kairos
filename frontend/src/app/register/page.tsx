"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { apiRequest } from "@/lib/api";
import { detectBrowserTimezone } from "@/lib/time-zone";
import {
  AUTH_INPUT_CLASS_NAME,
  AUTH_PRIMARY_BUTTON_CLASS_NAME,
  AuthDivider,
  AuthPageShell,
  GoogleAuthButton,
} from "@/components/auth-page-shell";

type RegistrationResponse = {
  id: string;
  email: string;
  name: string;
};

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || googleLoading) return;
    setError("");
    setLoading(true);

    try {
      const timeZone = detectBrowserTimezone();
      await apiRequest<RegistrationResponse>("/auth/register", {
        method: "POST",
        body: JSON.stringify({
          name,
          email,
          password,
          ...(timeZone ? { timeZone } : {}),
        }),
      });
      router.push("/login?registered=1");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Registration failed",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthPageShell>
      <section>
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted">
          Get started
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">
          Create your account
        </h1>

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
            Name
            <input
              className={AUTH_INPUT_CLASS_NAME}
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              required
              maxLength={100}
              disabled={loading || googleLoading}
            />
          </label>
          <label className="block text-sm font-medium">
            Email
            <input
              className={AUTH_INPUT_CLASS_NAME}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              type="email"
              autoComplete="email"
              required
              maxLength={320}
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
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={128}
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
            {loading ? "Creating account..." : "Create account"}
          </button>
        </form>

        <p className="mt-6 text-sm text-secondary">
          Already have an account?{" "}
          <Link
            className="font-medium text-brand-blue underline underline-offset-4 dark:text-brand-cyan"
            href="/login"
          >
            Sign in
          </Link>
        </p>
      </section>
    </AuthPageShell>
  );
}

"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/lib/api";
import {
  clearAuth,
  getAccessToken,
  storeAuth,
  type AuthUser,
} from "@/lib/auth";
import { useWorkspaceLayout } from "@/components/workspace-layout";

const fieldClassName =
  "mt-2 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none transition focus:border-brand-azure focus:ring-2 focus:ring-brand-azure/20";

export default function ProfilePage() {
  const router = useRouter();
  const { user, setUser } = useWorkspaceLayout();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!getAccessToken()) {
      router.replace("/login");
    }
  }, [router]);

  useEffect(() => {
    if (!user) return;
    const timeoutId = window.setTimeout(() => setName(user.name), 0);
    return () => window.clearTimeout(timeoutId);
  }, [user]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;

    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const updatedUser = await apiRequest<AuthUser>("/auth/profile", {
        method: "PATCH",
        body: JSON.stringify({ name }),
      });
      const accessToken = getAccessToken();
      if (!accessToken) {
        clearAuth();
        router.replace("/login");
        return;
      }
      storeAuth(accessToken, updatedUser);
      setUser(updatedUser);
      setName(updatedUser.name);
      setSaved(true);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not update your profile",
      );
    } finally {
      setSaving(false);
    }
  }

  function logout() {
    clearAuth();
    router.replace("/login");
  }

  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background text-sm text-secondary">
        Loading profile...
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="flex h-14 items-center border-b border-border bg-surface px-5 sm:px-8">
        <p className="text-sm font-medium text-secondary">Profile</p>
      </header>

      <div className="mx-auto max-w-2xl px-4 py-10 sm:px-8">
        <p className="text-sm font-medium text-brand-blue dark:text-brand-cyan">
          Account
        </p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">Profile</h1>
        <p className="mt-2 text-sm text-secondary">
          Update the name shown in your Kairos workspace.
        </p>

        <section className="mt-8 rounded-xl border border-border bg-surface p-5 sm:p-7">
          <div className="mb-6 flex items-center gap-4">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-azure/10 text-lg font-semibold text-brand-blue dark:text-brand-cyan">
              {user.name.trim().charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold">{user.name}</h2>
              <p className="truncate text-sm text-secondary">{user.email}</p>
            </div>
          </div>

          <form onSubmit={saveProfile}>
            <label htmlFor="profile-name" className="block text-sm font-medium">
              Name
              <input
                id="profile-name"
                className={fieldClassName}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setSaved(false);
                }}
                autoComplete="name"
                maxLength={100}
                required
              />
            </label>

            <label
              htmlFor="profile-email"
              className="mt-5 block text-sm font-medium"
            >
              Email
              <input
                id="profile-email"
                className={`${fieldClassName} cursor-not-allowed text-muted`}
                value={user.email}
                readOnly
                aria-describedby="email-note"
              />
            </label>
            <p id="email-note" className="mt-1 text-xs text-muted">
              Email address cannot be changed here.
            </p>

            {error && (
              <p
                role="alert"
                className="mt-5 rounded-lg border border-danger/20 bg-danger-surface px-3 py-2 text-sm text-danger"
              >
                {error}
              </p>
            )}
            {saved && (
              <p role="status" className="mt-5 text-sm text-success">
                Profile updated.
              </p>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={logout}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-danger transition-colors hover:bg-danger-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
              >
                Log out
              </button>
              <button
                type="submit"
                disabled={saving || !name.trim() || name.trim() === user.name}
                className="rounded-lg bg-brand-azure px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-azure disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save changes"}
              </button>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}

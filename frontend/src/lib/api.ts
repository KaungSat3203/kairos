import { clearAuth, getAccessToken, storeAccessToken } from "@/lib/auth";

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ??
  (process.env.NODE_ENV === "production"
    ? "https://kairos-zizq.onrender.com"
    : "http://localhost:3000");

let refreshInFlight: Promise<string | null> | null = null;

export type ApiError = {
  message?: string | string[];
  statusCode?: number;
};

async function refreshAccessToken(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      let response: Response;
      try {
        response = await fetch(`${API_URL}/auth/refresh`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
        });
      } catch {
        throw new Error("Cannot reach the server. Check your connection.");
      }

      if (response.status === 401) {
        clearAuth();
        window.dispatchEvent(new Event("kairos:auth-expired"));
        return null;
      }
      if (!response.ok) {
        throw new Error(`Session refresh failed (${response.status})`);
      }

      const body = (await response.json()) as { accessToken?: unknown };
      if (typeof body.accessToken !== "string" || !body.accessToken) {
        throw new Error("Session refresh returned an invalid response");
      }

      storeAccessToken(body.accessToken);
      return body.accessToken;
    })().finally(() => {
      refreshInFlight = null;
    });
  }

  return refreshInFlight;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  let token = getAccessToken();
  let response: Response;
  try {
    response = await sendRequest(path, options, token);
  } catch {
    throw new Error("Cannot reach the server. Check your connection.");
  }

  const canRefresh =
    response.status === 401 &&
    ![
      "/auth/login",
      "/auth/register",
      "/auth/refresh",
      "/auth/logout",
    ].includes(path);
  if (canRefresh) {
    token = await refreshAccessToken();
    if (token) {
      try {
        response = await sendRequest(path, options, token);
      } catch {
        throw new Error("Cannot reach the server. Check your connection.");
      }
    }
  }

  const body = (await response.json().catch(() => null)) as T | ApiError | null;

  if (!response.ok) {
    const apiError = body as ApiError;
    const message = Array.isArray(apiError?.message)
      ? apiError.message[0]
      : apiError?.message;
    throw new Error(message || `Request failed (${response.status})`);
  }

  return body as T;
}

function sendRequest(path: string, options: RequestInit, token: string | null) {
  return fetch(`${API_URL}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
}

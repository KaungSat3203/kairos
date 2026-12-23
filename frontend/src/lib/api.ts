export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000";

export type ApiError = {
  message?: string | string[];
  statusCode?: number;
};

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token =
    typeof window === "undefined"
      ? null
      : window.localStorage.getItem("kairos_access_token");
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
    });
  } catch {
    throw new Error("Cannot reach the server. Check your connection.");
  }

  const body = (await response.json().catch(() => null)) as T | ApiError | null;

  if (!response.ok) {
    const apiError = body as ApiError;
    if (response.status === 401 && typeof window !== "undefined") {
      window.localStorage.removeItem("kairos_access_token");
      window.localStorage.removeItem("kairos_user");
    }
    const message = Array.isArray(apiError?.message)
      ? apiError.message[0]
      : apiError?.message;
    throw new Error(message || `Request failed (${response.status})`);
  }

  return body as T;
}

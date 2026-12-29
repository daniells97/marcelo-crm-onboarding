/** Cliente de la API propia (reemplaza a n8nClient). */

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly body: unknown) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit, timeoutMs = 60_000): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(path, { ...init, signal: ctrl.signal, headers: { "Content-Type": "application/json", ...init?.headers } });
    const body = (await res.json().catch(() => null)) as (T & { mensaje?: string }) | null;
    if (!res.ok) throw new ApiError(body?.mensaje || "No pudimos completar la acción. Intenta de nuevo.", res.status, body);
    return body as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if ((e as Error).name === "AbortError") throw new ApiError("La conexión tardó demasiado. Intenta de nuevo.", 0, null);
    throw new ApiError("Sin conexión. Revisa tu internet e intenta de nuevo.", 0, null);
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  load: <T>(loc: string) => request<T>(`/api/onboarding/load?loc=${encodeURIComponent(loc)}`),
  save: <T>(body: Record<string, unknown>) => request<T>("/api/onboarding/save", { method: "POST", body: JSON.stringify(body) }),
  process: <T>(body: Record<string, unknown>) => request<T>("/api/onboarding/process", { method: "POST", body: JSON.stringify(body) }, 120_000),
};

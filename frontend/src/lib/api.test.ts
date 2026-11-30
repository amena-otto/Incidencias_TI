import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, apiFetch, downloadUrl, getCsrfToken, setCsrfToken } from "./api";

function jsonResponse(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(payload),
  } as Response;
}

afterEach(() => {
  setCsrfToken("");
  vi.unstubAllGlobals();
});

describe("Cliente API", () => {
  it("usa una URL relativa y permite descargas con la misma sesión", () => {
    expect(downloadUrl("/reports/xlsx?from=2026-11-01")).toBe("/api/reports/xlsx?from=2026-11-01");
  });

  it("envía credenciales, Content-Type y token CSRF en mutaciones", async () => {
    setCsrfToken("csrf-de-prueba");
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true, data: { saved: 1 } }));
    vi.stubGlobal("fetch", fetchMock);

    const { data } = await api.post<{ saved: number }>("/imports/commit", { token: "abc" });

    expect(data.saved).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/imports/commit");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    const headers = init.headers as Headers;
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(headers.get("X-CSRF-Token")).toBe("csrf-de-prueba");
    expect(init.body).toBe(JSON.stringify({ token: "abc" }));
  });

  it("no fija Content-Type en FormData y conserva el token", async () => {
    setCsrfToken("otro-token");
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true, data: {} }));
    vi.stubGlobal("fetch", fetchMock);
    const form = new FormData();
    form.append("text", "26/11/26 10:00 - Docente: prueba");

    await api.post("/imports/preview", form);

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const headers = init.headers as Headers;
    expect(headers.has("Content-Type")).toBe(false);
    expect(headers.get("X-CSRF-Token")).toBe("otro-token");
    expect(init.body).toBe(form);
  });

  it("convierte errores del envelope en ApiError", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({
      ok: false,
      error: { code: "FORBIDDEN", message: "Sin permisos para esta operación" },
    }, 403));
    vi.stubGlobal("fetch", fetchMock);

    await expect(api.get("/users")).rejects.toMatchObject({
      name: "ApiError",
      code: "FORBIDDEN",
      status: 403,
      message: "Sin permisos para esta operación",
    });
  });

  it("limpia el CSRF cuando la sesión expira", async () => {
    setCsrfToken("token-viejo");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({
      ok: false,
      error: { code: "UNAUTHORIZED", message: "Se requiere iniciar sesión" },
    }, 401)));

    await expect(apiFetch("/auth/me")).rejects.toBeInstanceOf(ApiError);
    expect(getCsrfToken()).toBe("");
  });

  it("informa errores de red sin inventar datos", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    await expect(api.get("/dashboard")).rejects.toMatchObject({
      code: "NETWORK_ERROR",
      status: 0,
    });
  });
});

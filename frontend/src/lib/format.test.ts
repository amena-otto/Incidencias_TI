import { describe, expect, it } from "vitest";
import { formatDuration } from "./format";

describe("formatDuration", () => {
  it("expresa minutos, horas y días de forma legible", () => {
    expect(formatDuration("2026-12-02T10:00:00.000Z", "2026-12-02T10:25:00.000Z")).toBe("25 min");
    expect(formatDuration("2026-12-02T10:00:00.000Z", "2026-12-02T12:30:00.000Z")).toBe("2 h 30 min");
    expect(formatDuration("2026-12-02T10:00:00.000Z", "2026-12-02T12:00:00.000Z")).toBe("2 h");
    expect(formatDuration("2026-12-02T10:00:00.000Z", "2026-12-04T13:00:00.000Z")).toBe("2 d 3 h");
    expect(formatDuration("2026-12-02T10:00:00.000Z", "2026-12-04T10:00:00.000Z")).toBe("2 d");
  });

  it("devuelve un guion si faltan marcas, son inválidas o el orden es incorrecto", () => {
    expect(formatDuration(null, "2026-12-02T10:00:00.000Z")).toBe("—");
    expect(formatDuration("2026-12-02T10:00:00.000Z", undefined)).toBe("—");
    expect(formatDuration("no-es-fecha", "2026-12-02T10:00:00.000Z")).toBe("—");
    expect(formatDuration("2026-12-02T11:00:00.000Z", "2026-12-02T10:00:00.000Z")).toBe("—");
  });
});

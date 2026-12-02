import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EstudiantesPage } from "./EstudiantesPage";
import type { Student } from "../lib/types";

const { get, post, patch, del, can } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  del: vi.fn(),
  can: vi.fn(),
}));

vi.mock("../lib/api", async () => {
  const actual = await vi.importActual<typeof import("../lib/api")>("../lib/api");
  return {
    ...actual,
    api: {
      get: (path: string) => get(path),
      post: (path: string, body?: unknown) => post(path, body),
      patch: (path: string, body?: unknown) => patch(path, body),
      del: (path: string) => del(path),
    },
  };
});

vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ can }) }));

const students: Student[] = Array.from({ length: 12 }, (_, index) => {
  const fullName = `Estudiante ${String(index + 1).padStart(2, "0")}`;
  return {
    id: `student-${index + 1}`,
    fullName,
    normalizedName: fullName.toLocaleLowerCase("es"),
    email: index === 0 ? "estudiante01@institucion.edu.pe" : null,
    code: `EST-${String(index + 1).padStart(3, "0")}`,
    active: true,
    createdAt: "2026-12-02T00:00:00.000Z",
    updatedAt: "2026-12-02T00:00:00.000Z",
  };
});

function studentsResponse(path: string) {
  const url = new URL(path, "http://localhost");
  const limit = Number(url.searchParams.get("limit") ?? 10);
  const requestedPage = Number(url.searchParams.get("page") ?? 1);
  const totalPages = Math.max(1, Math.ceil(students.length / limit));
  const page = Math.min(requestedPage, totalPages);
  return {
    data: students.slice((page - 1) * limit, page * limit),
    meta: { page, limit, total: students.length, totalPages },
  };
}

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  patch.mockReset();
  del.mockReset();
  can.mockReset();
  can.mockImplementation(() => true);
  get.mockImplementation((path: string) => {
    if (path.startsWith("/students?")) return Promise.resolve(studentsResponse(path));
    if (path.startsWith("/students/")) {
      const id = path.split("/")[2];
      return Promise.resolve({ data: students.find((student) => student.id === id) ?? students[0] });
    }
    return Promise.resolve({ data: [] });
  });
  post.mockImplementation((_path: string, body: Record<string, unknown>) =>
    Promise.resolve({ data: { ...students[0], ...body, id: "student-new" } }));
  patch.mockImplementation((path: string, body: Record<string, unknown>) => {
    const id = path.split("/")[2];
    const current = students.find((student) => student.id === id) ?? students[0];
    return Promise.resolve({ data: { ...current, ...body } });
  });
});

describe("Catálogo de estudiantes", () => {
  it("interpreta el envelope y muestra el listado paginado", async () => {
    render(<EstudiantesPage />);

    expect(await screen.findByText("12 registro(s) · página 1 de 2")).toBeTruthy();
    expect(get).toHaveBeenCalledWith("/students?page=1&limit=10");
    expect(screen.getAllByRole("row")).toHaveLength(11);
    expect(screen.getByText("Estudiante 01")).toBeTruthy();
  });

  it("registra un estudiante y recarga el catálogo", async () => {
    render(<EstudiantesPage />);
    await screen.findByText("12 registro(s) · página 1 de 2");
    const callsBeforeCreate = get.mock.calls.length;

    fireEvent.change(screen.getByLabelText("Nombre completo"), { target: { value: "Ana Torres" } });
    fireEvent.change(screen.getByLabelText("Correo (opcional)"), { target: { value: "ana@institucion.edu.pe" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar estudiante" }));

    await waitFor(() => expect(post).toHaveBeenCalledWith("/students", {
      fullName: "Ana Torres",
      email: "ana@institucion.edu.pe",
    }));
    expect(await screen.findByText(/Estudiante Ana Torres registrado/)).toBeTruthy();
    await waitFor(() => expect(get.mock.calls.length).toBeGreaterThan(callsBeforeCreate));
  });

  it("abre el detalle y permite desactivar un estudiante", async () => {
    render(<EstudiantesPage />);
    await screen.findByText("12 registro(s) · página 1 de 2");

    fireEvent.click(screen.getByRole("button", { name: "Ver detalle de Estudiante 01" }));
    expect(await screen.findByText("Editar estudiante")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Desactivar" }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith("/students/student-1", { active: false }));
    expect(await screen.findByText(/Estudiante desactivado/)).toBeTruthy();
  });
});

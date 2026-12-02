import { useCallback, useEffect, useState, type FormEvent } from "react";
import { FileText, Search } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { api, query } from "../lib/api";
import type { Student } from "../lib/types";
import {
  Badge, Button, EmptyState, ErrorBanner, Field, Input, Loading, NoPermission, Pagination,
  Panel, Select, SuccessBanner, type PageSize,
} from "../components/ui";
import { DetailDrawer, SearchBox } from "../components/table";

type EditState = { fullName: string; email: string; code: string };

const EMPTY_EDIT: EditState = { fullName: "", email: "", code: "" };

export function EstudiantesPage() {
  const { can } = useAuth();
  const canWrite = can("students:write");
  const [items, setItems] = useState<Student[]>([]);
  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState<PageSize>(10);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState("");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");

  const [detail, setDetail] = useState<Student | null>(null);
  const [edit, setEdit] = useState<EditState>(EMPTY_EDIT);
  const [detailBusy, setDetailBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, meta } = await api.get<Student[]>(`/students${query({
        search, active: activeFilter, page, limit,
      })}`);
      setItems(data);
      setTotal(Number(meta?.total ?? data.length));
      setTotalPages(Number(meta?.totalPages ?? 1));
    } catch (caught) {
      setError(caught);
    } finally {
      setLoading(false);
    }
  }, [search, activeFilter, page, limit]);

  useEffect(() => {
    if (!can("students:read")) return;
    void load();
  }, [can, load]);

  if (!can("students:read")) return <NoPermission permission="students:read" />;

  async function createStudent(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const { data } = await api.post<Student>("/students", {
        fullName: fullName.trim(),
        ...(email.trim() ? { email: email.trim() } : {}),
        ...(code.trim() ? { code: code.trim() } : {}),
      });
      setNotice(`Estudiante ${data.fullName} registrado.`);
      setFullName(""); setEmail(""); setCode("");
      void load();
    } catch (caught) {
      setError(caught);
    }
  }

  async function openDetail(id: string) {
    setError(null);
    setDetailBusy(true);
    try {
      const { data } = await api.get<Student>(`/students/${id}`);
      setDetail(data);
      setEdit({ fullName: data.fullName, email: data.email ?? "", code: data.code ?? "" });
    } catch (caught) {
      setError(caught);
    } finally {
      setDetailBusy(false);
    }
  }

  async function saveDetail(event: FormEvent) {
    event.preventDefault();
    if (!detail) return;
    setError(null);
    setDetailBusy(true);
    try {
      const body: Record<string, unknown> = {};
      if (edit.fullName.trim() && edit.fullName.trim() !== detail.fullName) body.fullName = edit.fullName.trim();
      if (edit.email.trim() !== (detail.email ?? "")) body.email = edit.email.trim() || null;
      if (edit.code.trim() !== (detail.code ?? "")) body.code = edit.code.trim() || null;
      const { data } = Object.keys(body).length
        ? await api.patch<Student>(`/students/${detail.id}`, body)
        : { data: detail };
      setDetail(data);
      setEdit({ fullName: data.fullName, email: data.email ?? "", code: data.code ?? "" });
      setNotice("Estudiante actualizado.");
      void load();
    } catch (caught) {
      setError(caught);
    } finally {
      setDetailBusy(false);
    }
  }

  async function toggleActive(student: Student) {
    setError(null);
    try {
      const { data } = await api.patch<Student>(`/students/${student.id}`, { active: !student.active });
      setDetail((current) => current?.id === data.id ? data : current);
      setNotice(data.active ? "Estudiante activado." : "Estudiante desactivado; se conserva su historial.");
      void load();
    } catch (caught) {
      setError(caught);
    }
  }

  return (
    <>
      <Panel title="Catálogo de estudiantes" subtitle="Los estudiantes se vinculan a incidencias para trazabilidad. No intervienen en la clasificación ni en la asociación de remitentes.">
        <ErrorBanner error={error} onClose={() => setError(null)} />
        <SuccessBanner>{notice}</SuccessBanner>
        <div className="filter-row">
          <SearchBox value={search} onChange={(value) => { setSearch(value); setPage(1); }}
            placeholder="Nombre, código o correo" label="Buscar estudiante" />
          <Field label="Estado">
            <Select value={activeFilter} onChange={(event) => { setActiveFilter(event.target.value); setPage(1); }}>
              <option value="">Todos</option>
              <option value="true">Activos</option>
              <option value="false">Inactivos</option>
            </Select>
          </Field>
          <Button onClick={() => { setPage(1); void load(); }}><Search size={15} /> Buscar</Button>
        </div>
        {loading ? <Loading label="Cargando estudiantes…" /> : items.length === 0 ? (
          <EmptyState title="Sin estudiantes" description="Registra estudiantes para vincularlos a las incidencias." />
        ) : (
          <div className="tablewrap">
            <table className="data-table">
              <thead><tr><th>Nombre completo</th><th>Código</th><th>Correo</th><th>Estado</th><th className="action-col">Detalle</th></tr></thead>
              <tbody>
                {items.map((student) => (
                  <tr key={student.id}>
                    <td>{student.fullName}</td>
                    <td>{student.code ?? "—"}</td>
                    <td><div className="clamp-cell" title={student.email ?? ""}>{student.email ?? "—"}</div></td>
                    <td><Badge tone={student.active ? "success" : "neutral"}>{student.active ? "Activo" : "Inactivo"}</Badge></td>
                    <td>
                      <button type="button" className="icon-btn" aria-label={`Ver detalle de ${student.fullName}`}
                        onClick={() => void openDetail(student.id)}><FileText size={15} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage}
          limit={limit} onLimitChange={(next) => { setLimit(next); setPage(1); }} />
      </Panel>

      {canWrite && (
        <Panel title="Registrar estudiante">
          <form onSubmit={createStudent} className="form-stack">
            <Field label="Nombre completo"><Input value={fullName} onChange={(event) => setFullName(event.target.value)} required minLength={3} /></Field>
            <Field label="Correo (opcional)"><Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></Field>
            <Field label="Código (opcional)" hint="Debe ser único si se registra."><Input value={code} onChange={(event) => setCode(event.target.value)} /></Field>
            <Button type="submit" variant="primary">Guardar estudiante</Button>
          </form>
        </Panel>
      )}

      {detail && (
        <DetailDrawer title={detail.fullName} subtitle="Catálogo de estudiantes" label="Detalle de estudiante"
          onClose={() => setDetail(null)}>
          <div className="badge-row"><Badge tone={detail.active ? "success" : "neutral"}>{detail.active ? "Activo" : "Inactivo"}</Badge></div>
          <p className="muted">Correo: {detail.email ?? "sin registrar"} · Código: {detail.code ?? "sin registrar"}</p>
          {canWrite ? (
            <form onSubmit={saveDetail} className="form-stack drawer-section">
              <h3>Editar estudiante</h3>
              <Field label="Nombre completo"><Input value={edit.fullName} onChange={(event) => setEdit((current) => ({ ...current, fullName: event.target.value }))} required minLength={3} /></Field>
              <Field label="Correo"><Input type="email" value={edit.email} onChange={(event) => setEdit((current) => ({ ...current, email: event.target.value }))} /></Field>
              <Field label="Código"><Input value={edit.code} onChange={(event) => setEdit((current) => ({ ...current, code: event.target.value }))} /></Field>
              <div className="button-row">
                <Button type="submit" variant="primary" disabled={detailBusy}>Guardar cambios</Button>
                <Button type="button" onClick={() => void toggleActive(detail)} disabled={detailBusy}>
                  {detail.active ? "Desactivar" : "Activar"}
                </Button>
              </div>
            </form>
          ) : (
            <p className="muted">Tu perfil sólo puede consultar el catálogo.</p>
          )}
        </DetailDrawer>
      )}
    </>
  );
}

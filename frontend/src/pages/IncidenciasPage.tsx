import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Filter, PencilLine, RefreshCw, X } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { api, errorMessage, query } from "../lib/api";
import { formatDate, formatDateTime, formatDuration } from "../lib/format";
import {
  ALLOWED_TRANSITIONS, INCIDENT_ORIGIN_LABELS, REQUESTER_KIND_LABELS, REQUEST_TYPE_LABELS, STATUS_LABELS,
  type ContextOrigin, type FilterOptions, type IncidentDetail, type IncidentListItem, type RequesterKind, type Status,
} from "../lib/types";
import {
  Badge, Button, EmptyState, ErrorBanner, Field, Input, Loading, NoPermission, Pagination,
  Panel, Select, SuccessBanner, TextArea, type PageSize,
} from "../components/ui";
import { SearchBox } from "../components/table";

export function IncidenciasPage() {
  const { can } = useAuth();
  const [items, setItems] = useState<IncidentListItem[]>([]);
  const [filtersMeta, setFiltersMeta] = useState<FilterOptions | null>(null);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState<PageSize>(10);
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState("");
  const [requestType, setRequestType] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [requesterKind, setRequesterKind] = useState("");
  const [origin, setOrigin] = useState("");
  const [studentId, setStudentId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [detail, setDetail] = useState<IncidentDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, meta } = await api.get<IncidentListItem[]>(`/incidents${query({
        page, limit, search, from, to, status, requestType, categoryId, teacherId, assignedTo,
        requesterKind, origin, studentId,
      })}`);
      setItems(data);
      setTotal(Number(meta?.total ?? data.length));
      setTotalPages(Number(meta?.totalPages ?? 1));
    } catch (caught) {
      setError(caught);
    } finally {
      setLoading(false);
    }
  }, [page, limit, search, from, to, status, requestType, categoryId, teacherId, assignedTo, requesterKind, origin, studentId]);

  useEffect(() => {
    if (!can("incidents:read")) return;
    void load();
  }, [can, load]);

  useEffect(() => {
    if (!can("incidents:read")) return;
    api.get<FilterOptions>("/incidents/filters").then(({ data }) => setFiltersMeta(data)).catch(setError);
  }, [can]);

  if (!can("incidents:read")) return <NoPermission permission="incidents:read" />;

  async function openDetail(id: string) {
    setDetailLoading(true);
    setError(null);
    try {
      const { data } = await api.get<IncidentDetail>(`/incidents/${id}`);
      setDetail(data);
    } catch (caught) {
      setError(caught);
    } finally {
      setDetailLoading(false);
    }
  }

  function resetFilters() {
    setSearch(""); setFrom(""); setTo(""); setStatus(""); setRequestType("");
    setCategoryId(""); setTeacherId(""); setAssignedTo("");
    setRequesterKind(""); setOrigin(""); setStudentId(""); setPage(1);
  }

  /** Edición inline: se guarda en el backend y se recarga para conservar los joins. */
  async function patchIncident(id: string, patch: Record<string, unknown>) {
    setError(null);
    try {
      await api.patch(`/incidents/${id}`, patch);
      setNotice("Incidencia actualizada.");
      await load();
    } catch (caught) {
      setError(caught);
    }
  }

  return (
    <>
      <Panel title="Registro de incidencias" subtitle="Consulta, filtra y gestiona los registros persistidos en PostgreSQL.">
        <ErrorBanner error={error} onClose={() => setError(null)} />
        <SuccessBanner>{notice}</SuccessBanner>
        <div className="filter-grid">
          <SearchBox value={search} onChange={(value) => { setSearch(value); setPage(1); }}
            placeholder="Docente, mensaje o contextualización" />
          <Field label="Desde"><Input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} /></Field>
          <Field label="Hasta"><Input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} /></Field>
          <Field label="Estado">
            <Select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="">Todos</option>
              {(filtersMeta?.statuses ?? []).map((value) => <option key={value} value={value}>{STATUS_LABELS[value] ?? value}</option>)}
            </Select>
          </Field>
          <Field label="Tipo">
            <Select value={requestType} onChange={(event) => { setRequestType(event.target.value); setPage(1); }}>
              <option value="">Todos</option>
              {(filtersMeta?.requestTypes ?? []).map((value) => <option key={value} value={value}>{REQUEST_TYPE_LABELS[value] ?? value}</option>)}
            </Select>
          </Field>
          <Field label="Categoría">
            <Select value={categoryId} onChange={(event) => { setCategoryId(event.target.value); setPage(1); }}>
              <option value="">Todas</option>
              {(filtersMeta?.categories ?? []).map((value) => <option key={value.id} value={value.id}>{value.name}</option>)}
            </Select>
          </Field>
          <Field label="Docente">
            <Select value={teacherId} onChange={(event) => { setTeacherId(event.target.value); setPage(1); }}>
              <option value="">Todos</option>
              {(filtersMeta?.teachers ?? []).map((value) => <option key={value.id} value={value.id}>{value.fullName}</option>)}
            </Select>
          </Field>
          <Field label="Responsable">
            <Select value={assignedTo} onChange={(event) => { setAssignedTo(event.target.value); setPage(1); }}>
              <option value="">Todos</option>
              {(filtersMeta?.responsibles ?? []).map((value) => <option key={value.id} value={value.id}>{value.fullName}</option>)}
            </Select>
          </Field>
          <Field label="Solicitante">
            <Select value={requesterKind} onChange={(event) => { setRequesterKind(event.target.value); setPage(1); }}>
              <option value="">Todos</option>
              {(filtersMeta?.requesterKinds ?? []).map((value) =>
                <option key={value} value={value}>{REQUESTER_KIND_LABELS[value as RequesterKind] ?? value}</option>)}
            </Select>
          </Field>
          <Field label="Origen">
            <Select value={origin} onChange={(event) => { setOrigin(event.target.value); setPage(1); }}>
              <option value="">Todos</option>
              {(filtersMeta?.origins ?? []).map((value) =>
                <option key={value} value={value}>{INCIDENT_ORIGIN_LABELS[value] ?? value}</option>)}
            </Select>
          </Field>
          <Field label="Estudiante">
            <Select value={studentId} onChange={(event) => { setStudentId(event.target.value); setPage(1); }}>
              <option value="">Todos</option>
              {(filtersMeta?.students ?? []).map((value) => <option key={value.id} value={value.id}>{value.fullName}</option>)}
            </Select>
          </Field>
        </div>
        <div className="panel-actions">
          <Button onClick={() => void load()}><RefreshCw size={15} /> Actualizar</Button>
          <Button variant="ghost" onClick={resetFilters}><Filter size={15} /> Limpiar filtros</Button>
        </div>

        {loading && <Loading label="Consultando incidencias…" />}
        {!loading && items.length === 0 ? <EmptyState title="Sin incidencias" description="Ajusta los filtros o importa una conversación." /> : (
          <div className="tablewrap">
            <table className="data-table table-six">
              <thead>
                <tr>
                  <th className="date-col">Fecha</th>
                  <th className="time-col">Hora</th>
                  <th className="teacher-col">Docente</th>
                  <th>Mensaje</th>
                  <th className="category-col">Categoría</th>
                  <th className="context-col">Contextualización</th>
                  <th className="action-col">Detalle</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const categoryOptions = (filtersMeta?.categories ?? []).some((value) => value.name === item.categoryLabel)
                    ? filtersMeta?.categories ?? []
                    : [{ id: "temp", name: item.categoryLabel }, ...(filtersMeta?.categories ?? [])];
                  return (
                    <tr key={item.id}>
                      <td className="nowrap">{formatDate(item.incidentDate)}</td>
                      <td className="nowrap">{item.incidentTime}</td>
                      <td>
                        {can("incidents:write") ? (
                          <select aria-label={`Docente de ${item.id}`} value={item.teacherId ?? ""}
                            onChange={(event) => void patchIncident(item.id, { teacherId: event.target.value || null })}>
                            <option value="">Docente no identificado</option>
                            {(filtersMeta?.teachers ?? []).map((teacher) =>
                              <option key={teacher.id} value={teacher.id}>{teacher.fullName}</option>)}
                          </select>
                        ) : (item.teacherName ?? "Docente no identificado")}
                      </td>
                      <td className="message-cell">
                        <div className="clamp-cell" title={item.originalMessage}>{item.originalMessage}</div>
                        <div className="badge-row compact-badges">
                          <StatusBadge status={item.status} />
                          {item.requesterKind && <Badge tone="info">{REQUESTER_KIND_LABELS[item.requesterKind]}</Badge>}
                          <Badge tone="neutral">{INCIDENT_ORIGIN_LABELS[item.origin]}</Badge>
                          {item.possibleDuplicate && <Badge tone="warning">Duplicado posible</Badge>}
                        </div>
                      </td>
                      <td>
                        {can("incidents:write") ? (
                          <select aria-label={`Categoría de ${item.id}`} value={item.categoryLabel}
                            onChange={(event) => void patchIncident(item.id, { categoryLabel: event.target.value })}>
                            {categoryOptions.map((category) =>
                              <option key={category.id} value={category.name}>{category.name}</option>)}
                          </select>
                        ) : <div className="clamp-cell" title={item.categoryLabel}>{item.categoryLabel}</div>}
                      </td>
                      <td className="context-cell">
                        {can("incidents:write") ? (
                          <InlineContextEditor id={item.id} value={item.contextualization} origin={item.contextOrigin}
                            onSave={(value) => patchIncident(item.id, { contextualization: value })} />
                        ) : (
                          <>
                            <div className="clamp-cell" title={item.contextualization ?? ""}>{item.contextualization || "—"}</div>
                            {item.contextOrigin && <OriginTag origin={item.contextOrigin} />}
                          </>
                        )}
                      </td>
                      <td>
                        <button type="button" className="icon-btn" aria-label={`Abrir ${item.id}`}
                          onClick={() => void openDetail(item.id)}><PencilLine size={15} /></button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage}
          limit={limit} onLimitChange={(next) => { setLimit(next); setPage(1); }} />
      </Panel>

      {detailLoading && <Panel><Loading label="Cargando detalle…" /></Panel>}
      {detail && (
        <IncidentDrawer
          detail={detail}
          responsibles={filtersMeta?.responsibles ?? []}
          studentOptions={filtersMeta?.students ?? []}
          canWrite={can("incidents:write")}
          onClose={() => setDetail(null)}
          onSaved={(message, updated) => {
            setNotice(message);
            if (updated) setDetail(updated);
            void load();
          }}
        />
      )}
    </>
  );
}

function StatusBadge({ status }: { status: string }) {
  const tone = status === "resuelto" || status === "cerrado" ? "success" : status === "pendiente" ? "warning" : status === "descartado" ? "danger" : "info";
  return <Badge tone={tone}>{STATUS_LABELS[status] ?? status}</Badge>;
}

const ORIGIN_TAGS: Record<ContextOrigin, string> = {
  SOLUCION_REAL: "REAL",
  CONTEXTO_REAL: "CONTEXTO",
  PLANTILLA_GENERICA: "GENERADA",
  REVISION_MANUAL: "REVISIÓN",
};

const ORIGIN_TITLES: Record<ContextOrigin, string> = {
  SOLUCION_REAL: "Respuesta de WhatsApp con solución ejecutada explícita.",
  CONTEXTO_REAL: "Diagnóstico, indicación o seguimiento de WhatsApp; no acredita resolución.",
  PLANTILLA_GENERICA: "Texto de plantilla; no acredita que el incidente haya sido resuelto.",
  REVISION_MANUAL: "Sin solución real ni plantilla aplicable; requiere revisión humana.",
};

function OriginTag({ origin }: { origin: ContextOrigin }) {
  return <small className={`context-origin origin-${origin.toLocaleLowerCase("es")}`}
    title={ORIGIN_TITLES[origin]}>{ORIGIN_TAGS[origin]}</small>;
}

/** Textarea controlado que guarda al perder el foco para no saturar la API. */
function InlineContextEditor({ id, value, origin, onSave }: {
  id: string;
  value: string | null;
  origin: ContextOrigin | null;
  onSave: (value: string | null) => Promise<void>;
}) {
  const [draft, setDraft] = useState(value ?? "");
  useEffect(() => { setDraft(value ?? ""); }, [value]);
  return (
    <>
      <textarea aria-label={`Contextualización de ${id}`} rows={2} value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          const next = draft.trim();
          if (next !== (value ?? "")) void onSave(next || null);
        }} />
      {origin && <OriginTag origin={origin} />}
    </>
  );
}

/** Hitos operativos de la incidencia; no intervienen en el clasificador. */
function MilestonePanel({ detail }: { detail: IncidentDetail }) {
  const attentionBase = detail.attentionStartedAt ?? detail.createdAt;
  const items = [
    { label: "Inicio de atención", value: detail.attentionStartedAt, duration: formatDuration(detail.createdAt, detail.attentionStartedAt) },
    { label: "Primera respuesta", value: detail.firstResponseAt, duration: formatDuration(detail.createdAt, detail.firstResponseAt) },
    { label: "Resolución", value: detail.resolvedAt, duration: formatDuration(attentionBase, detail.resolvedAt) },
    { label: "Cierre", value: detail.closedAt, duration: formatDuration(detail.resolvedAt ?? attentionBase, detail.closedAt) },
  ];
  return (
    <Panel title="Hitos de atención" subtitle="Tiempos operativos; no alteran la clasificación ni la asociación de remitentes.">
      <div className="milestone-grid">
        {items.map((item) => (
          <div key={item.label} className="milestone">
            <strong>{item.label}</strong>
            <span>{item.value ? formatDateTime(item.value) : "Pendiente"}</span>
            <small>{item.value ? `Duración: ${item.duration}` : "Sin registrar"}</small>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function IncidentDrawer({ detail, responsibles, studentOptions, canWrite, onClose, onSaved }: {
  detail: IncidentDetail;
  responsibles: Array<{ id: string; fullName: string }>;
  studentOptions: Array<{ id: string; fullName: string }>;
  canWrite: boolean;
  onClose: () => void;
  onSaved: (message: string, updated?: IncidentDetail) => void;
}) {
  const [status, setStatus] = useState("");
  const [assignedTo, setAssignedTo] = useState(detail.assignedTo ?? "");
  const [solution, setSolution] = useState(detail.solution ?? "");
  const [responseText, setResponseText] = useState("");
  const [responseType, setResponseType] = useState<"respuesta" | "seguimiento" | "confirmacion">("respuesta");
  const [linkStudentId, setLinkStudentId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const transitions = ALLOWED_TRANSITIONS[detail.status as Status] ?? [];
  const availableStudents = studentOptions.filter((option) =>
    !detail.students.some((linked) => linked.id === option.id));

  async function save(event: FormEvent) {
    event.preventDefault();
    if (status === "resuelto" && solution.trim().length < 5) {
      setError("Para marcar como resuelto se requiere una solución de al menos 5 caracteres.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {};
      if (status) body.status = status;
      if (assignedTo !== (detail.assignedTo ?? "")) body.assignedTo = assignedTo || null;
      if (solution.trim() && solution.trim() !== (detail.solution ?? "")) body.solution = solution.trim();
      const { data } = await api.patch<IncidentDetail>(`/incidents/${detail.id}`, body);
      const refreshed = await api.get<IncidentDetail>(`/incidents/${detail.id}`);
      setStatus("");
      onSaved("Incidencia actualizada correctamente.", refreshed.data ?? data);
    } catch (caught) {
      setError(caught);
    } finally {
      setBusy(false);
    }
  }

  async function addResponse(event: FormEvent) {
    event.preventDefault();
    if (responseText.trim().length < 2) return;
    setBusy(true);
    setError(null);
    try {
      await api.post(`/incidents/${detail.id}/responses`, { text: responseText.trim(), type: responseType });
      const refreshed = await api.get<IncidentDetail>(`/incidents/${detail.id}`);
      setResponseText("");
      onSaved("Respuesta registrada.", refreshed.data);
    } catch (caught) {
      setError(caught);
    } finally {
      setBusy(false);
    }
  }

  async function linkStudent() {
    if (!linkStudentId) return;
    setBusy(true);
    setError(null);
    try {
      await api.post(`/incidents/${detail.id}/students`, { studentId: linkStudentId });
      const refreshed = await api.get<IncidentDetail>(`/incidents/${detail.id}`);
      setLinkStudentId("");
      onSaved("Estudiante vinculado.", refreshed.data);
    } catch (caught) {
      setError(caught);
    } finally {
      setBusy(false);
    }
  }

  async function unlinkStudent(studentId: string) {
    setBusy(true);
    setError(null);
    try {
      await api.del(`/incidents/${detail.id}/students/${studentId}`);
      const refreshed = await api.get<IncidentDetail>(`/incidents/${detail.id}`);
      onSaved("Estudiante desvinculado.", refreshed.data);
    } catch (caught) {
      setError(caught);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <aside className="drawer" aria-label="Detalle de incidencia">
        <div className="drawer-head">
          <div>
            <small>{detail.id}</small>
            <h2>{detail.categoryLabel}</h2>
            <p className="muted">{formatDate(detail.incidentDate)} · {detail.incidentTime}</p>
          </div>
          <button className="icon-btn" aria-label="Cerrar detalle" onClick={onClose}><X size={18} /></button>
        </div>
        <ErrorBanner error={error} />
        <div className="drawer-body">
          <Panel title="Solicitud original">
            <p className="quote">{detail.originalMessage}</p>
            <p className="muted">Solicitante: {detail.requesterName} · Docente: {detail.teacherName ?? "sin identificar"}</p>
            {detail.contextualization && <p className="context-box">{detail.contextualization}</p>}
            <div className="badge-row">
              <StatusBadge status={detail.status} />
              <Badge>{REQUEST_TYPE_LABELS[detail.requestType] ?? detail.requestType}</Badge>
              <Badge tone="info">Confianza: {detail.confidenceLevel ?? "no registrada"}</Badge>
              {detail.requesterKind && <Badge tone="info">{REQUESTER_KIND_LABELS[detail.requesterKind]}</Badge>}
              <Badge tone="neutral">Origen: {INCIDENT_ORIGIN_LABELS[detail.origin]}</Badge>
            </div>
          </Panel>

          <Panel title="Mensajes y respuestas" subtitle="El historial se conserva íntegramente.">
            {detail.messages.map((message) => (
              <div key={message.id} className="timeline-item">
                <Badge tone={message.isStaff ? "info" : "neutral"}>{message.type}</Badge>
                <strong>{message.senderName}</strong>
                <span>{message.messageText}</span>
                <small className="muted">{message.messageTime}</small>
              </div>
            ))}
            {detail.responses.map((response) => (
              <div key={response.id} className="timeline-item response">
                <Badge tone={response.isUncertain ? "warning" : "success"}>{response.associationConfidence}</Badge>
                <strong>{response.responderName}</strong>
                <span>{response.responseText}</span>
                <small className="muted">{response.responseTime}</small>
              </div>
            ))}
          </Panel>

          <MilestonePanel detail={detail} />

          <Panel title="Estudiantes vinculados" subtitle="Vínculos de trazabilidad; no modifican la clasificación de la incidencia.">
            {detail.students.length === 0 ? <p className="muted">Sin estudiantes vinculados.</p> : (
              <div className="form-stack">
                {detail.students.map((student) => (
                  <div key={student.id} className="timeline-item">
                    <div className="badge-row">
                      <Badge tone={student.isRequester ? "info" : "neutral"}>{student.isRequester ? "Solicitante" : "Vinculado"}</Badge>
                      <small className="muted">{formatDate(student.linkedAt)}</small>
                    </div>
                    <strong>{student.fullName}</strong>
                    <span>{student.code ?? student.email ?? "sin código"}</span>
                    {canWrite && (
                      <Button variant="ghost" disabled={busy} onClick={() => void unlinkStudent(student.id)}>Desvincular</Button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {canWrite && (
              <div className="form-stack separated">
                <Field label="Vincular estudiante">
                  <Select value={linkStudentId} onChange={(event) => setLinkStudentId(event.target.value)}>
                    <option value="">Selecciona un estudiante</option>
                    {availableStudents.map((student) => <option key={student.id} value={student.id}>{student.fullName}</option>)}
                  </Select>
                </Field>
                <Button variant="secondary" disabled={busy || !linkStudentId} onClick={() => void linkStudent()}>Vincular</Button>
                {availableStudents.length === 0 && <small className="muted">Todos los estudiantes activos ya están vinculados.</small>}
              </div>
            )}
          </Panel>

          <Panel title="Historial de cambios">
            {detail.history.length === 0 ? <p className="muted">Sin cambios registrados.</p> : detail.history.map((entry) => (
              <div key={entry.id} className="history-item">
                <strong>{entry.action}</strong>
                <span>{entry.actor ?? "sistema"} · {formatDateTime(entry.createdAt)}</span>
                {entry.notes && <small>{entry.notes}</small>}
              </div>
            ))}
          </Panel>

          {canWrite && (
            <Panel title="Gestión" subtitle="Las transiciones y la solución se validan también en el backend.">
              <form onSubmit={save} className="form-stack">
                <Field label="Nuevo estado">
                  <Select value={status} onChange={(event) => setStatus(event.target.value as Status | "")}>
                    <option value="">Sin cambio</option>
                    {transitions.map((value) => <option key={value} value={value}>{STATUS_LABELS[value]}</option>)}
                  </Select>
                </Field>
                <Field label="Responsable">
                  <Select value={assignedTo} onChange={(event) => setAssignedTo(event.target.value)}>
                    <option value="">Sin asignar</option>
                    {responsibles.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}
                  </Select>
                </Field>
                <Field label="Solución" hint="Obligatoria para pasar a resuelto.">
                  <TextArea rows={3} value={solution} onChange={(event) => setSolution(event.target.value)} />
                </Field>
                <Button type="submit" variant="primary" disabled={busy}>Guardar cambios</Button>
              </form>
              <form onSubmit={addResponse} className="form-stack separated">
                <Field label="Registrar respuesta o seguimiento">
                  <TextArea rows={3} value={responseText} onChange={(event) => setResponseText(event.target.value)} placeholder="Texto de la atención" />
                </Field>
                <div className="inline-fields">
                  <Field label="Tipo">
                    <Select value={responseType} onChange={(event) => setResponseType(event.target.value as typeof responseType)}>
                      <option value="respuesta">Respuesta</option>
                      <option value="seguimiento">Seguimiento</option>
                      <option value="confirmacion">Confirmación</option>
                    </Select>
                  </Field>
                  <Button type="submit" variant="secondary" disabled={busy || responseText.trim().length < 2}>Agregar</Button>
                </div>
              </form>
            </Panel>
          )}
        </div>
      </aside>
    </div>
  );
}

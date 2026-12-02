import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, FileText, MessageSquareText, Search, Upload } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { api, errorMessage, query } from "../lib/api";
import {
  INCLUSION_LABELS, type Category, type CommitResult, type ContextOrigin, type ExcludedMessage,
  type ImportPreview, type InclusionStatus, type PreviewCandidate, type Teacher, type UnlinkedResponse,
} from "../lib/types";
import {
  Badge, Button, ErrorBanner, Field, Input, Loading, NoPermission, Pagination,
  Panel, Select, SuccessBanner, TextArea, type PageSize,
} from "../components/ui";
import {
  DetailDrawer, SearchBox, SelectCheckbox, SelectionToolbar, useLocalPager,
} from "../components/table";

type CandidatePatch = Partial<PreviewCandidate>;

type CandidateFilter = "" | InclusionStatus | "duplicado";

type ResponseDecision = { messageId: string; action: "link" | "unrelated"; candidateId?: string };
type ManualSenderMapping = { sender: string; teacherId: string };
type PhoneAssociationDecision = { sender: string; teacherId: string };

const ORIGIN_LABELS: Record<ContextOrigin, string> = {
  SOLUCION_REAL: "solución real de WhatsApp",
  CONTEXTO_REAL: "contexto real de WhatsApp",
  PLANTILLA_GENERICA: "plantilla genérica (no prueba resolución)",
  REVISION_MANUAL: "revisión manual",
};

const ORIGIN_TAGS: Record<ContextOrigin, string> = {
  SOLUCION_REAL: "REAL",
  CONTEXTO_REAL: "CONTEXTO",
  PLANTILLA_GENERICA: "GENERADA",
  REVISION_MANUAL: "REVISIÓN",
};

function originHint(candidate: PreviewCandidate): string | undefined {
  if (!candidate.contextOrigin) return undefined;
  const template = candidate.contextTemplateId ? ` · ${candidate.contextTemplateId}` : "";
  return `Origen: ${ORIGIN_LABELS[candidate.contextOrigin]}${template}`;
}

const STATUS_FILTERS: Array<{ value: CandidateFilter; label: string }> = [
  { value: "", label: "Todos los estados" },
  { value: "ti_detectada", label: "Incidencia TI detectada" },
  { value: "atencion_ti", label: "Atención de TI vinculada" },
  { value: "requiere_revision", label: "Requiere revisión" },
  { value: "fuera_alcance", label: "Fuera del alcance TI" },
  { value: "no_pertinente", label: "Mensaje no pertinente" },
  { value: "pendiente_identificacion", label: "Pendiente de identificación" },
  { value: "duplicado", label: "Posible duplicado" },
];

function toneFor(status: InclusionStatus | "duplicado" | string): "neutral" | "info" | "success" | "warning" | "danger" {
  if (status === "ti_detectada") return "success";
  if (status === "atencion_ti") return "info";
  if (status === "requiere_revision" || status === "duplicado") return "warning";
  if (status === "fuera_alcance" || status === "no_pertinente") return "danger";
  if (status === "pendiente_identificacion") return "warning";
  return "neutral";
}

function minutesAfter(candidate: PreviewCandidate, response: UnlinkedResponse): number {
  const reportTime = Date.parse(`${candidate.date}T${candidate.time}:00Z`);
  const responseTime = Date.parse(`${response.date}T${response.time}:00Z`);
  return Math.round((responseTime - reportTime) / 60_000);
}

export function ImportWizardPage() {
  const { can } = useAuth();
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [conversationKey, setConversationKey] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [candidates, setCandidates] = useState<PreviewCandidate[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState("");
  const [commitResult, setCommitResult] = useState<CommitResult | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [excludedDetail, setExcludedDetail] = useState<ExcludedMessage | null>(null);
  const [responseDecisions, setResponseDecisions] = useState<ResponseDecision[]>([]);
  const [linkingResponseId, setLinkingResponseId] = useState<string | null>(null);
  const [responseTargets, setResponseTargets] = useState<Record<string, string>>({});
  const [expandedResponseId, setExpandedResponseId] = useState<string | null>(null);
  const [manualSenderMappings, setManualSenderMappings] = useState<ManualSenderMapping[]>([]);
  const [manualTeacherForSender, setManualTeacherForSender] = useState("");
  const [registerPhoneForSender, setRegisterPhoneForSender] = useState(false);
  const [phoneAssociations, setPhoneAssociations] = useState<PhoneAssociationDecision[]>([]);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<CandidateFilter>("");
  const [confidenceFilter, setConfidenceFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [teacherFilter, setTeacherFilter] = useState("");
  const [excludedSearch, setExcludedSearch] = useState("");
  const [unlinkedSearch, setUnlinkedSearch] = useState("");
  const [unlinkedTypeFilter, setUnlinkedTypeFilter] = useState("");
  const [unlinkedStatusFilter, setUnlinkedStatusFilter] = useState("");

  useEffect(() => {
    if (!can("import")) return;
    Promise.all([
      api.get<Category[]>(`/categories${query({ all: "true" })}`),
      api.get<Teacher[]>(`/teachers${query({ active: "true" })}`),
    ]).then(([categoryResult, teacherResult]) => {
      setCategories(categoryResult.data);
      setTeachers(teacherResult.data);
    }).catch(setError);
  }, [can]);

  const filteredCandidates = useMemo(() => candidates.filter((candidate) => {
    if (search && !`${candidate.originalMessage} ${candidate.teacherName ?? ""} ${candidate.requesterName} ${candidate.inclusionReason}`
      .toLocaleLowerCase("es").includes(search.toLocaleLowerCase("es"))) return false;
    if (statusFilter === "duplicado" && !candidate.possibleDuplicate) return false;
    if (statusFilter && statusFilter !== "duplicado" && candidate.inclusionStatus !== statusFilter) return false;
    if (confidenceFilter && candidate.confidence !== confidenceFilter) return false;
    if (categoryFilter && candidate.categoryLabel !== categoryFilter) return false;
    if (teacherFilter === "identificado" && !candidate.teacherId) return false;
    if (teacherFilter === "no_identificado" && candidate.teacherId) return false;
    return true;
  }), [candidates, search, statusFilter, confidenceFilter, categoryFilter, teacherFilter]);

  const filteredExcluded = useMemo(() => (preview?.excluded ?? []).filter((row) => {
    if (!excludedSearch) return true;
    return `${row.originalMessage} ${row.sender} ${row.reason}`.toLocaleLowerCase("es")
      .includes(excludedSearch.toLocaleLowerCase("es"));
  }), [preview, excludedSearch]);

  const filteredUnlinkedResponses = useMemo(() => (preview?.unlinkedResponses ?? []).filter((response) => {
    const savedDecision = responseDecisions.find((item) => item.messageId === response.id);
    const isLinked = savedDecision?.action === "link"
      && candidates.some((candidate) => candidate.candidateId === savedDecision.candidateId && candidate.selected);
    const status = savedDecision?.action === "unrelated" ? "unrelated" : isLinked ? "linked" : "pending";
    if (unlinkedStatusFilter && status !== unlinkedStatusFilter) return false;
    if (unlinkedTypeFilter === "unclassified" && response.responseType) return false;
    if (unlinkedTypeFilter && unlinkedTypeFilter !== "unclassified" && response.responseType !== unlinkedTypeFilter) return false;
    if (!unlinkedSearch) return true;
    const related = response.suggestedCandidates.map(({ candidateId }) => {
      const candidate = candidates.find((item) => item.candidateId === candidateId);
      return candidate ? `${candidate.teacherName ?? candidate.requesterName} ${candidate.originalMessage}` : "";
    }).join(" ");
    return `${response.sender} ${response.text} ${response.reason} ${related}`.toLocaleLowerCase("es")
      .includes(unlinkedSearch.toLocaleLowerCase("es"));
  }), [preview, responseDecisions, candidates, unlinkedStatusFilter, unlinkedTypeFilter, unlinkedSearch]);

  const pager = useLocalPager(filteredCandidates);
  const excludedPager = useLocalPager(filteredExcluded);
  const unlinkedPager = useLocalPager(filteredUnlinkedResponses, 10);

  if (!can("import")) return <NoPermission permission="import" />;

  function resetSource() {
    setPreview(null);
    setCandidates([]);
    setPhoneAssociations([]);
    setManualSenderMappings([]);
    setCommitResult(null);
    setNotice("");
    setError(null);
    setConfirming(false);
    setDetailId(null);
    setExcludedDetail(null);
    setResponseDecisions([]);
    setLinkingResponseId(null);
    setResponseTargets({});
    setExpandedResponseId(null);
    setManualSenderMappings([]);
    setManualTeacherForSender("");
    setRegisterPhoneForSender(false);
    setPhoneAssociations([]);
    pager.reset();
    excludedPager.reset();
  }

  function patchCandidate(candidateId: string, patch: CandidatePatch) {
    setCandidates((current) => current.map((candidate) =>
      candidate.candidateId === candidateId ? { ...candidate, ...patch } : candidate));
  }

  function applyResponseDecisions(decisions: ResponseDecision[]) {
    setResponseDecisions(decisions);
    if (!preview) return;
    setCandidates((current) => current.map((candidate) => {
      const base = preview.candidates.find((item) => item.candidateId === candidate.candidateId) ?? candidate;
      const linked = decisions.filter((decision) => decision.action === "link" && decision.candidateId === candidate.candidateId)
        .map((decision) => preview.unlinkedResponses.find((response) => response.id === decision.messageId))
        .filter((response): response is UnlinkedResponse => Boolean(response));
      const contextualizable = linked.filter((response) => response.responseType !== null);
      const contextualization = contextualizable.length
        ? [
          ...(base.contextOrigin === "SOLUCION_REAL" || base.contextOrigin === "CONTEXTO_REAL" ? [base.contextualization] : []),
          ...contextualizable.map((response) => response.text),
        ].filter(Boolean).join("\n")
        : base.contextualization;
      const contextOrigin: ContextOrigin | undefined = contextualizable.some((response) => response.responseType === "SOLUCION_REAL")
        ? "SOLUCION_REAL"
        : contextualizable.length ? "CONTEXTO_REAL" : base.contextOrigin;
      const manualResponses = linked.map((response) => ({
        id: response.id,
        position: response.position,
        sender: response.sender,
        text: response.text,
        date: response.date,
        time: response.time,
        role: response.responseType === "SOLUCION_REAL" ? "confirmacion" : "respuesta",
        score: 10,
        uncertain: false,
        isStaff: true,
        associationSource: "manual" as const,
      }));
      return {
        ...candidate,
        contextualization,
        contextOrigin,
        responses: [...base.responses, ...manualResponses],
      };
    }));
  }

  function decideResponse(response: UnlinkedResponse, action: "link" | "unrelated", candidateId?: string) {
    const decisions = responseDecisions.filter((decision) => decision.messageId !== response.id);
    if (action === "link" && candidateId) decisions.push({ messageId: response.id, action, candidateId });
    if (action === "unrelated") decisions.push({ messageId: response.id, action });
    applyResponseDecisions(decisions);
    setLinkingResponseId(null);
  }

  function undoResponseDecision(response: UnlinkedResponse) {
    applyResponseDecisions(responseDecisions.filter((decision) => decision.messageId !== response.id));
  }

  function setAllFiltered(selected: boolean) {
    const ids = new Set(filteredCandidates.map((candidate) => candidate.candidateId));
    setCandidates((current) => current.map((candidate) =>
      ids.has(candidate.candidateId) ? { ...candidate, selected } : candidate));
  }

  function setCurrentPage(selected: boolean) {
    const ids = new Set(pager.visible.map((candidate) => candidate.candidateId));
    setCandidates((current) => current.map((candidate) =>
      ids.has(candidate.candidateId) ? { ...candidate, selected } : candidate));
  }

  async function analyze(senderMappings = manualSenderMappings) {
    setBusy(true);
    setError(null);
    setNotice("");
    setCommitResult(null);
    setConfirming(false);
    pager.reset();
    excludedPager.reset();
    try {
      const form = new FormData();
      if (file) form.append("file", file);
      else form.append("text", text);
      if (conversationKey.trim()) form.append("conversationKey", conversationKey.trim());
      if (senderMappings.length) form.append("manualSenderMappings", JSON.stringify(senderMappings));

      const { data } = await api.post<ImportPreview>("/imports/preview", form);
      setPreview(data);
      setCandidates(data.candidates);
      setResponseDecisions([]);
      setManualSenderMappings(senderMappings);
      setNotice(
        `Análisis terminado: ${data.totalMessages} mensajes reconocidos, ${data.stats.detected} candidatos, ` +
        `${data.stats.low} de baja confianza y ${data.stats.discarded} descartados.`,
      );
    } catch (caught) {
      setError(caught);
      resetSource();
    } finally {
      setBusy(false);
    }
  }

  async function commit() {
    if (!preview) return;
    if (!candidates.some((candidate) => candidate.selected)) return;
    setBusy(true);
    setError(null);
    try {
      const { data } = await api.post<CommitResult>("/imports/commit", {
        token: preview.token,
        rows: candidates.map((candidate) => ({
          candidateId: candidate.candidateId,
          selected: candidate.selected,
          categoryLabel: candidate.categoryLabel,
          contextualization: candidate.contextualization,
          teacherId: candidate.teacherId,
        })),
        responseDecisions,
        phoneAssociations,
      });
      setCommitResult(data);
      setNotice(
        `Importación confirmada: ${data.saved} registros guardados, ${data.duplicateMessages} duplicados omitidos; ` +
        `${data.responsesLinkedAutomatically ?? 0} respuestas automáticas, ${data.responsesLinkedManually ?? 0} manuales, ` +
        `${data.responsesMarkedUnrelated ?? 0} no relacionadas y ${data.responsesPending ?? 0} pendientes.`,
      );
      setConfirming(false);
      setText("");
      setFile(null);
      setPreview(null);
      setCandidates([]);
    } catch (caught) {
      setError(caught);
      setNotice(`No se pudo completar la importación: ${errorMessage(caught)}`);
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }

  const selectedCount = candidates.filter((candidate) => candidate.selected).length;
  const allFilteredSelected = filteredCandidates.length > 0 && filteredCandidates.every((candidate) => candidate.selected);
  const someFilteredSelected = filteredCandidates.some((candidate) => candidate.selected);
  const detailCandidate = candidates.find((candidate) => candidate.candidateId === detailId) ?? null;
  const decidedResponseIds = new Set(responseDecisions.filter((decision) =>
    decision.action === "unrelated" || Boolean(candidates.find((candidate) =>
      candidate.candidateId === decision.candidateId && candidate.selected)))
    .map((decision) => decision.messageId));
  const pendingResponses = (preview?.unlinkedResponses ?? []).filter((response) => !decidedResponseIds.has(response.id));
  const manuallyLinkedCount = new Set(responseDecisions.filter((decision) => decision.action === "link"
    && candidates.some((candidate) => candidate.candidateId === decision.candidateId && candidate.selected))
    .map((decision) => decision.messageId)).size;
  const unrelatedCount = new Set(responseDecisions.filter((decision) => decision.action === "unrelated")
    .map((decision) => decision.messageId)).size;
  const automaticallyLinkedCount = new Set(candidates.filter((candidate) => candidate.selected)
    .flatMap((candidate) => candidate.responses.filter((response) => response.associationSource !== "manual").map((response) => response.id))).size;
  const pendingResponseCount = pendingResponses.length;

  return (
    <>
      <Panel
        title="Importación guiada de WhatsApp"
        subtitle="Perfil «Incidencias TI». El texto se analiza, se revisa manualmente y sólo se guarda tras confirmación explícita."
      >
        <ErrorBanner error={error} onClose={() => setError(null)} />
        <SuccessBanner tone="info">{notice}</SuccessBanner>
        {commitResult && <SuccessBanner>{commitResult.duplicateConversation
          ? "La conversación ya había sido importada; no se duplicaron registros."
          : `Registros Guardados: ${commitResult.saved}`}</SuccessBanner>}

        <div className="wizard-source">
          <Field label="Archivo TXT de WhatsApp" hint="Formatos Android, iOS y escritorio; tamaño máximo configurado en el backend.">
            <Input
              type="file"
              accept=".txt,text/plain"
              onChange={(event) => { setFile(event.target.files?.[0] ?? null); resetSource(); }}
            />
          </Field>
          <Field label="Clave de conversación (opcional)" hint="Distingue grupos con mensajes idénticos; se guarda como hash.">
            <Input value={conversationKey} onChange={(event) => setConversationKey(event.target.value)} placeholder="grupo-ti-2026" />
          </Field>
        </div>
        <Field label="O pega el contenido de la conversación">
          <TextArea
            rows={7}
            value={text}
            onChange={(event) => { setText(event.target.value); setFile(null); resetSource(); }}
            placeholder="26/11/26 20:01 - Docente: No tengo conexión a Internet"
          />
        </Field>
        <Button variant="primary" disabled={busy || (!file && !text.trim())} onClick={() => void analyze()}>
          {busy ? <Loading label="Procesando…" /> : <><Search size={16} /> Analizar conversación</>}
        </Button>
      </Panel>

      {preview && (
        <>
          <Panel title="Resumen del perfil Incidencias TI" subtitle={`Archivo: ${preview.sourceName} · formato: ${preview.format}`}>
            <div className="stat-grid compact">
              <div className="mini-stat"><span>Mensajes analizados</span><strong>{preview.stats.analyzed}</strong></div>
              <div className="mini-stat"><span>Incidencias TI detectadas</span><strong>{preview.stats.includedTi}</strong></div>
              <div className="mini-stat"><span>Con atención TI vinculada</span><strong>{preview.stats.tiWithAttention}</strong></div>
              <div className="mini-stat"><span>Requieren revisión</span><strong>{preview.stats.requiresReview}</strong></div>
              <div className="mini-stat"><span>Fuera del alcance TI</span><strong>{preview.stats.excludedOutOfScope}</strong></div>
              <div className="mini-stat"><span>No pertinentes</span><strong>{preview.stats.excludedNotRelevant}</strong></div>
              <div className="mini-stat"><span>Pendientes de identificación</span><strong>{preview.stats.excludedPendingIdentification ?? 0}</strong></div>
              <div className="mini-stat"><span>Respuestas TI detectadas</span><strong>{preview.stats.tiResponsesDetected}</strong></div>
              <div className="mini-stat"><span>Respuestas vinculadas automáticamente</span><strong>{automaticallyLinkedCount}</strong></div>
              <div className="mini-stat"><span>Respuestas vinculadas manualmente</span><strong>{manuallyLinkedCount}</strong></div>
              <div className="mini-stat"><span>Respuestas pendientes</span><strong>{pendingResponseCount}</strong></div>
              <div className="mini-stat"><span>Marcadas como no relacionadas</span><strong>{unrelatedCount}</strong></div>
              <div className="mini-stat"><span>Duplicados potenciales</span><strong>{preview.stats.possibleDuplicates}</strong></div>
              <div className="mini-stat"><span>Candidatos visibles</span><strong>{preview.stats.detected}</strong></div>
              <div className="mini-stat"><span>Fechas inválidas</span><strong>{preview.invalidDates}</strong></div>
            </div>
            {preview.invalidDates > 0 && <p className="hint-warning"><AlertTriangle size={15} /> Se omitieron fechas imposibles; no se convirtieron silenciosamente.</p>}
          </Panel>

          <Panel
            title={`Revisión de candidatos (${selectedCount} seleccionados)`}
            subtitle="Columnas institucionales: Fecha, Hora, Docente, Mensaje, Categoría y Contextualización. La confianza y la trazabilidad quedan en «Ver detalle»."
            actions={<Button variant="primary" disabled={busy || selectedCount === 0} onClick={() => setConfirming(true)}>
              <CheckCircle2 size={16} /> Confirmar e importar
            </Button>}
          >
            <div className="filter-grid">
              <SearchBox value={search} onChange={(value) => { setSearch(value); pager.reset(); }}
                placeholder="Problema, docente o motivo" />
              <Field label="Estado">
                <Select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value as CandidateFilter); pager.reset(); }}>
                  {STATUS_FILTERS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </Select>
              </Field>
              <Field label="Confianza">
                <Select value={confidenceFilter} onChange={(event) => { setConfidenceFilter(event.target.value); pager.reset(); }}>
                  <option value="">Todas</option>
                  <option value="alta">Alta</option>
                  <option value="media">Media</option>
                  <option value="baja">Baja</option>
                </Select>
              </Field>
              <Field label="Categoría">
                <Select value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value); pager.reset(); }}>
                  <option value="">Todas</option>
                  {[...new Map(candidates.map((candidate) =>
                    [candidate.categoryLabel, candidate.displayCategoryLabel ?? candidate.categoryLabel])).entries()]
                    .map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </Select>
              </Field>
              <Field label="Docente">
                <Select value={teacherFilter} onChange={(event) => { setTeacherFilter(event.target.value); pager.reset(); }}>
                  <option value="">Todos</option>
                  <option value="identificado">Identificado</option>
                  <option value="no_identificado">Docente no identificado</option>
                </Select>
              </Field>
            </div>

            <SelectionToolbar
              selectedCount={selectedCount}
              filteredCount={filteredCandidates.length}
              pageCount={pager.visible.length}
              onSelectPage={() => setCurrentPage(true)}
              onSelectFiltered={() => setAllFiltered(true)}
              onClear={() => setAllFiltered(false)}
            />

            {filteredCandidates.length === 0 ? (
              <p className="muted">No hay candidatos con estos filtros. Revisa los mensajes excluidos más abajo.</p>
            ) : (
              <div className="tablewrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="checkbox-col">
                        <SelectCheckbox
                          checked={allFilteredSelected}
                          indeterminate={someFilteredSelected && !allFilteredSelected}
                          onChange={setAllFiltered}
                          label="Seleccionar todos los candidatos filtrados"
                        />
                      </th>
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
                    {pager.visible.map((candidate) => (
                      <CandidateRow
                        key={candidate.candidateId}
                        candidate={candidate}
                        categories={categories}
                        teachers={teachers}
                        onSelect={(selected) => patchCandidate(candidate.candidateId, { selected })}
                        onOpenDetail={() => setDetailId(candidate.candidateId)}
                        onPatch={(patch) => patchCandidate(candidate.candidateId, patch)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pagination page={pager.page} totalPages={pager.totalPages} total={pager.total}
              limit={pager.limit} onLimitChange={(limit: PageSize) => pager.setLimit(limit)}
              onChange={pager.setPage} />
          </Panel>

          <section className="unlinked-accordion">
            <details>
              <summary className="unlinked-summary">
                <span>Respuestas sin vincular ({pendingResponses.length})</span>
                <ChevronDown size={18} aria-hidden="true" />
              </summary>
              <div className="unlinked-content">
                <div className="filter-grid">
                  <SearchBox value={unlinkedSearch} onChange={(value) => { setUnlinkedSearch(value); unlinkedPager.reset(); }}
                    placeholder="Respuesta, personal TI o incidencia" label="Buscar respuestas sin vincular" />
                  <Field label="Tipo de respuesta">
                    <Select value={unlinkedTypeFilter} onChange={(event) => {
                      setUnlinkedTypeFilter(event.target.value);
                      unlinkedPager.reset();
                    }}>
                      <option value="">Todos los tipos</option>
                      <option value="SOLUCION_REAL">Solución real</option>
                      <option value="CONTEXTO_REAL">Contexto real</option>
                      <option value="unclassified">Sin clasificación técnica</option>
                    </Select>
                  </Field>
                  <Field label="Estado de vinculación">
                    <Select value={unlinkedStatusFilter} onChange={(event) => {
                      setUnlinkedStatusFilter(event.target.value);
                      unlinkedPager.reset();
                    }}>
                      <option value="">Todos los estados</option>
                      <option value="pending">Pendiente</option>
                      <option value="linked">Vinculada manualmente</option>
                      <option value="unrelated">No relacionada</option>
                    </Select>
                  </Field>
                </div>
                {preview.unlinkedResponses.length === 0 ? <p className="muted">No hay respuestas TI pendientes.</p>
                  : filteredUnlinkedResponses.length === 0 ? <p className="muted">No hay respuestas con estos filtros.</p> : (
                    <div className="tablewrap">
                      <table className="data-table">
                        <thead><tr><th>Fecha</th><th>Hora</th><th>Personal TI</th><th>Respuesta</th><th>Incidencia sugerida</th><th>Acción</th></tr></thead>
                        <tbody>
                          {unlinkedPager.visible.map((response) => {
                            const savedDecision = responseDecisions.find((item) => item.messageId === response.id);
                            const decision = savedDecision?.action === "link"
                              && !candidates.some((candidate) => candidate.candidateId === savedDecision.candidateId && candidate.selected)
                              ? undefined : savedDecision;
                            const suggestion = response.suggestedCandidates[0];
                            const suggestedCandidate = candidates.find((candidate) => candidate.candidateId === suggestion?.candidateId);
                            const earlier = candidates.filter((candidate) => candidate.date < response.date
                              || (candidate.date === response.date && candidate.time <= response.time))
                              .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
                            return (
                              <tr key={response.id}>
                                <td>{response.date}</td>
                                <td>{response.time}</td>
                                <td>{response.sender}</td>
                                <td>
                                  <div className="clamp-cell" title={expandedResponseId === response.id ? undefined : response.text}>
                                    {expandedResponseId === response.id ? response.text : response.text.slice(0, 100)}
                                  </div>
                                  {response.text.length > 100 && <Button variant="ghost" onClick={() =>
                                    setExpandedResponseId(expandedResponseId === response.id ? null : response.id)}>
                                    {expandedResponseId === response.id ? "Ocultar" : "Ver respuesta completa"}
                                  </Button>}
                                  <small className="muted">{response.responseType ?? "sin clasificación técnica"} · {response.reason}</small>
                                </td>
                                <td>
                                  {suggestedCandidate
                                    ? `${suggestedCandidate.teacherName ?? suggestedCandidate.requesterName} · ${suggestedCandidate.time} · ${suggestedCandidate.originalMessage}`
                                    : "Sin sugerencia temática"}
                                  {response.suggestedCandidates.length > 1 && (
                                    <details>
                                      <summary>Ver incidencias relacionadas ({response.suggestedCandidates.length})</summary>
                                      <ul>
                                        {response.suggestedCandidates.map((related) => {
                                          const candidate = candidates.find((item) => item.candidateId === related.candidateId);
                                          return candidate ? <li key={related.candidateId}>
                                            {candidate.teacherName ?? candidate.requesterName} · {candidate.time} · {related.minutesAfterReport} min · {candidate.originalMessage}
                                          </li> : null;
                                        })}
                                      </ul>
                                    </details>
                                  )}
                                  {suggestion && suggestion.minutesAfterReport > 10 && (
                                    <small className="hint-warning">Fuera de la ventana automática: {suggestion.minutesAfterReport} min</small>
                                  )}
                                </td>
                                <td>
                                  {decision ? (
                                    <div className="form-stack">
                                      <Badge tone={decision.action === "link" ? "info" : "neutral"}>
                                        {decision.action === "link" ? "Vinculada manualmente" : "No relacionada"}
                                      </Badge>
                                      {decision.action === "link" && <small className="muted">
                                        {candidates.find((candidate) => candidate.candidateId === decision.candidateId)?.requesterName ?? "Incidencia seleccionada"}
                                      </small>}
                                      <Button variant="ghost" onClick={() => undoResponseDecision(response)}>Deshacer decisión</Button>
                                    </div>
                                  ) : linkingResponseId === response.id ? (
                                    <div className="form-stack">
                                      <Field label="Incidencia anterior">
                                        <Select value={responseTargets[response.id] ?? ""}
                                          onChange={(event) => setResponseTargets((current) => ({ ...current, [response.id]: event.target.value }))}>
                                          <option value="">Selecciona incidencia</option>
                                          {earlier.map((candidate) => (
                                            <option key={candidate.candidateId} value={candidate.candidateId}>
                                              {candidate.teacherName ?? candidate.requesterName} · {candidate.time} · {minutesAfter(candidate, response)} min
                                              {minutesAfter(candidate, response) > 10 ? " (fuera de ventana; manual)" : ""}
                                              {" · "}{candidate.displayCategoryLabel ?? candidate.categoryLabel} · {candidate.originalMessage.slice(0, 80)}
                                            </option>
                                          ))}
                                        </Select>
                                      </Field>
                                      <Button variant="primary" disabled={!responseTargets[response.id]}
                                        onClick={() => decideResponse(response, "link", responseTargets[response.id])}>Vincular</Button>
                                      <Button variant="ghost" onClick={() => setLinkingResponseId(null)}>Cancelar</Button>
                                    </div>
                                  ) : (
                                    <div className="button-row">
                                      <Button onClick={() => setLinkingResponseId(response.id)}>Vincular</Button>
                                      <Button variant="ghost" onClick={() => decideResponse(response, "unrelated")}>No relacionada</Button>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                {filteredUnlinkedResponses.length > 0 && (
                  <Pagination page={unlinkedPager.page} totalPages={unlinkedPager.totalPages} total={unlinkedPager.total}
                    onChange={unlinkedPager.setPage} />
                )}
              </div>
            </details>
          </section>

          <Panel title={`Mensajes excluidos del perfil TI (${filteredExcluded.length})`}
            subtitle="Se conserva la evidencia del análisis, pero no se seleccionan automáticamente para guardar.">
            <div className="filter-row">
              <SearchBox value={excludedSearch} onChange={(value) => { setExcludedSearch(value); excludedPager.reset(); }}
                placeholder="Buscar en excluidos" label="Buscar excluidos" />
              <Button variant="ghost" onClick={() => { setExcludedSearch(""); excludedPager.reset(); }}>Limpiar</Button>
            </div>
            {preview.excludedReasons.length > 0 && (
              <div className="badge-row">
                {preview.excludedReasons.slice(0, 8).map((entry) => (
                  <Badge key={`${entry.status}-${entry.reason}`} tone={toneFor(entry.status)}>{entry.reason}: {entry.count}</Badge>
                ))}
              </div>
            )}
            {filteredExcluded.length === 0 ? (
              <p className="muted">No hay mensajes excluidos con este filtro.</p>
            ) : (
              <div className="tablewrap">
                <table className="data-table">
                  <thead>
                    <tr><th className="date-col">Fecha y hora</th><th>Mensaje</th><th>Estado</th><th>Motivo</th><th className="action-col">Detalle</th></tr>
                  </thead>
                  <tbody>
                    {excludedPager.visible.map((row) => (
                      <tr key={`${row.position}-${row.date}-${row.time}`}>
                        <td className="nowrap">{row.date}<br /><small>{row.time}</small></td>
                        <td><div className="clamp-cell" title={row.originalMessage}>{row.originalMessage}</div></td>
                        <td><Badge tone={toneFor(row.status)}>{row.status === "duplicado" ? "Posible duplicado" : INCLUSION_LABELS[row.status] ?? row.status}</Badge></td>
                        <td><div className="clamp-cell muted" title={row.reason}>{row.reason}</div></td>
                        <td><button type="button" className="icon-btn" aria-label={`Ver detalle del excluido ${row.position}`}
                          onClick={() => setExcludedDetail(row)}><FileText size={15} /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pagination page={excludedPager.page} totalPages={excludedPager.totalPages} total={excludedPager.total}
              limit={excludedPager.limit} onLimitChange={(limit: PageSize) => excludedPager.setLimit(limit)}
              onChange={excludedPager.setPage} />
          </Panel>
        </>
      )}

      {confirming && (
        <DetailDrawer title="Confirmar importación" subtitle="Revisión humana final" label="Confirmación de importación"
          onClose={() => setConfirming(false)}>
          <p>Se guardarán <strong>{selectedCount}</strong> incidencias TI seleccionadas. Los mensajes excluidos y no seleccionados no se guardarán.</p>
          {phoneAssociations.length > 0 && <p className="hint-warning">
            Se agregarán {phoneAssociations.length} teléfono(s) al catálogo del docente. Esta acción requiere permisos de administrador y sólo se ejecuta al confirmar.
          </p>}
          <p className="muted">La operación se audita y la deduplicación se aplica en el backend.</p>
          <div className="button-row">
            <Button variant="primary" disabled={busy} onClick={() => void commit()}>
              {busy ? "Guardando…" : "Sí, guardar selección"}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>Cancelar</Button>
          </div>
        </DetailDrawer>
      )}

      {detailCandidate && (
        <CandidateDetail
          candidate={detailCandidate}
          categories={categories}
          teachers={teachers}
          onClose={() => setDetailId(null)}
          onPatch={(patch) => patchCandidate(detailCandidate.candidateId, patch)}
        />
      )}

      {excludedDetail && (
        <DetailDrawer title="Mensaje excluido" subtitle={`Posición ${excludedDetail.position}`} label="Detalle de mensaje excluido"
          onClose={() => setExcludedDetail(null)}>
          <div className="badge-row"><Badge tone={toneFor(excludedDetail.status)}>
            {excludedDetail.status === "duplicado" ? "Posible duplicado" : INCLUSION_LABELS[excludedDetail.status] ?? excludedDetail.status}
          </Badge></div>
          <p className="quote">{excludedDetail.originalMessage}</p>
          <p className="muted">Remitente original: {excludedDetail.sender} · {excludedDetail.date} {excludedDetail.time}</p>
          <p className="context-box">{excludedDetail.reason}</p>
          {excludedDetail.status === "pendiente_identificacion" && (
            <div className="drawer-section form-stack">
              <h3>Vinculación manual para este análisis</h3>
              <Field label="Docente">
                <Select value={manualTeacherForSender} onChange={(event) => setManualTeacherForSender(event.target.value)}>
                  <option value="">Selecciona el docente</option>
                  {teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.fullName}</option>)}
                </Select>
              </Field>
              <p className="muted">No se crea un docente ni se modifica el catálogo. Se volverá a analizar el archivo con esta decisión temporal.</p>
              {can("teachers:write") && /^\+?[\d\s().-]{9,}$/.test(excludedDetail.sender) && (
                <Field label="Teléfono de WhatsApp">
                  <label className="inline-check">
                    <input type="checkbox" checked={registerPhoneForSender}
                      onChange={(event) => setRegisterPhoneForSender(event.target.checked)} />
                    <span>Agregar este número al catálogo al confirmar la importación (administrador)</span>
                  </label>
                </Field>
              )}
              <Button variant="primary" disabled={!manualTeacherForSender || busy} onClick={() => {
                if (!manualTeacherForSender) return;
                const next = [...manualSenderMappings.filter((mapping) => mapping.sender !== excludedDetail.sender),
                  { sender: excludedDetail.sender, teacherId: manualTeacherForSender }];
                const nextPhones = phoneAssociations.filter((phone) => phone.sender !== excludedDetail.sender);
                if (registerPhoneForSender && can("teachers:write")) {
                  nextPhones.push({ sender: excludedDetail.sender, teacherId: manualTeacherForSender });
                }
                setManualSenderMappings(next);
                setPhoneAssociations(nextPhones);
                setManualTeacherForSender("");
                setRegisterPhoneForSender(false);
                setExcludedDetail(null);
                void analyze(next);
              }}>Vincular y volver a analizar</Button>
            </div>
          )}
        </DetailDrawer>
      )}
    </>
  );
}

function CandidateRow({ candidate, categories, teachers, onSelect, onPatch, onOpenDetail }: {
  candidate: PreviewCandidate;
  categories: Category[];
  teachers: Teacher[];
  onSelect: (selected: boolean) => void;
  onPatch: (patch: CandidatePatch) => void;
  onOpenDetail: () => void;
}) {
  const options = new Map<string, string>(teachers.map((teacher) => [teacher.id, teacher.fullName]));
  for (const suggestion of candidate.teacherCandidates) {
    if (!options.has(suggestion.teacherId)) options.set(suggestion.teacherId, `${suggestion.fullName} (${suggestion.method})`);
  }
  const categoryOptions = categories.some((category) => category.name === candidate.categoryLabel)
    ? categories
    : [{ id: "temp", name: candidate.categoryLabel, group: "otros" as const, description: null, keywords: [], active: true }, ...categories];

  return (
    <tr className={candidate.possibleDuplicate ? "row-warning" : ""}>
      <td>
        <input type="checkbox" checked={candidate.selected} aria-label={`Guardar mensaje de ${candidate.candidateId}`}
          onChange={(event) => onSelect(event.target.checked)} />
      </td>
      <td className="nowrap">{candidate.date}</td>
      <td className="nowrap">{candidate.time}</td>
      <td>
        <select aria-label={`Docente de ${candidate.candidateId}`} value={candidate.teacherId ?? ""}
          onChange={(event) => onPatch({ teacherId: event.target.value || null })}>
          <option value="">Docente no identificado</option>
          {[...options.entries()].map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </td>
      <td className="message-cell">
        <div className="clamp-cell" title={candidate.originalMessage}>{candidate.originalMessage}</div>
        <div className="badge-row compact-badges">
          {candidate.fragments && candidate.fragments.length > 1 && (
            <Badge tone="neutral">{candidate.fragments.length} fragmentos</Badge>
          )}
          {candidate.mixed && <Badge tone="warning">Caso mixto</Badge>}
          {candidate.possibleDuplicate && <Badge tone="warning">Posible duplicado</Badge>}
        </div>
      </td>
      <td>
        <select aria-label={`Categoría de ${candidate.candidateId}`} value={candidate.categoryLabel}
          onChange={(event) => onPatch({ categoryLabel: event.target.value })}>
          {categoryOptions.map((category) => <option key={category.id} value={category.name}>{category.name}</option>)}
        </select>
        {candidate.displayCategoryLabel && candidate.displayCategoryLabel !== candidate.categoryLabel && (
          <small className="muted">Etiqueta: {candidate.displayCategoryLabel}</small>
        )}
      </td>
      <td className="context-cell">
        <textarea aria-label={`Contextualización de ${candidate.candidateId}`} rows={2}
          value={candidate.contextualization} onChange={(event) => onPatch({ contextualization: event.target.value })} />
        {candidate.contextOrigin && (
          <small className={`context-origin origin-${candidate.contextOrigin.toLocaleLowerCase("es")}`}
            title={originHint(candidate)}>{ORIGIN_TAGS[candidate.contextOrigin]}</small>
        )}
      </td>
      <td>
        <button type="button" className="icon-btn" aria-label={`Ver detalle de ${candidate.candidateId}`} onClick={onOpenDetail}>
          <FileText size={15} />
        </button>
      </td>
    </tr>
  );
}

function CandidateDetail({ candidate, categories, teachers, onClose, onPatch }: {
  candidate: PreviewCandidate;
  categories: Category[];
  teachers: Teacher[];
  onClose: () => void;
  onPatch: (patch: CandidatePatch) => void;
}) {
  const options = new Map<string, string>(teachers.map((teacher) => [teacher.id, teacher.fullName]));
  for (const suggestion of candidate.teacherCandidates) {
    if (!options.has(suggestion.teacherId)) options.set(suggestion.teacherId, `${suggestion.fullName} (${suggestion.method})`);
  }

  return (
    <DetailDrawer title="Detalle del candidato" subtitle={`${candidate.date} ${candidate.time}`} label="Detalle de candidato" onClose={onClose}>
      <div className="badge-row">
        <Badge tone={toneFor(candidate.inclusionStatus)}>{INCLUSION_LABELS[candidate.inclusionStatus] ?? candidate.inclusionStatus}</Badge>
        <Badge tone={candidate.confidence === "alta" ? "success" : candidate.confidence === "media" ? "info" : "warning"}>
          Confianza: {candidate.confidence}
        </Badge>
        {candidate.possibleDuplicate && <Badge tone="warning">Posible duplicado</Badge>}
      </div>
      <p className="context-box">{candidate.inclusionReason}</p>

      <div className="drawer-section">
        <h3>Mensaje original</h3>
        <p className="quote">{candidate.originalMessage}</p>
        {candidate.fragments && candidate.fragments.length > 1 && (
          <div className="fragment-list">
            <p className="muted">Fragmentos agrupados como una sola solicitud:</p>
            {candidate.fragments.map((fragment) => (
              <div key={fragment.id || `${fragment.position}-${fragment.time}`} className="fragment-item">
                <small className="muted">{fragment.date} {fragment.time} · {fragment.sender}</small>
                <span>{fragment.text}</span>
              </div>
            ))}
          </div>
        )}
        <p className="muted">Remitente original (trazabilidad, no editable): {candidate.requesterName}</p>
        {candidate.tiTopics.length > 0 && <p className="muted">Temas TI: {candidate.tiTopics.join("; ")}</p>}
        {candidate.nonTiTopics.length > 0 && <p className="muted">Otros temas: {candidate.nonTiTopics.join("; ")}</p>}
        {candidate.mixed && <p className="hint-warning"><AlertTriangle size={14} /> Caso mixto: se conserva el mensaje completo; revisión humana antes de guardar.</p>}
      </div>

      <div className="drawer-section form-stack">
        <h3>Corrección manual</h3>
        <Field label="Docente" hint="Nombre institucional del catálogo; las coincidencias ambiguas no se enlazan solas.">
          <select aria-label="Docente seleccionado" value={candidate.teacherId ?? ""}
            onChange={(event) => onPatch({ teacherId: event.target.value || null })}>
            <option value="">Docente no identificado</option>
            {[...options.entries()].map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </Field>
        {candidate.teacherSuggestion && !candidate.teacherId && (
          <p className="muted">Sugerencia no Vinculada automáticamente: {candidate.teacherSuggestion.fullName} ({candidate.teacherSuggestion.method}).</p>
        )}
        <Field label="Categoría">
          <select aria-label="Categoría seleccionada" value={candidate.categoryLabel}
            onChange={(event) => onPatch({ categoryLabel: event.target.value })}>
            {(categories.some((category) => category.name === candidate.categoryLabel)
              ? categories
              : [{ id: "temp", name: candidate.categoryLabel }, ...categories]).map((category) =>
              <option key={category.id} value={category.name}>{category.name}</option>)}
          </select>
        </Field>
        <Field label="Contextualización" hint={originHint(candidate)}>
          <TextArea rows={3} value={candidate.contextualization}
            onChange={(event) => onPatch({ contextualization: event.target.value })} />
        </Field>
      </div>

      <div className="drawer-section">
        <h3>Respuestas y seguimiento ({candidate.responses.length})</h3>
        {candidate.responses.length === 0 ? <p className="muted">Sin respuestas dentro de la ventana de contexto.</p> : (
          <ul className="response-list">
            {candidate.responses.map((response) => (
              <li key={`${response.date}-${response.time}-${response.sender}`}>
                <Badge tone={response.role === "confirmacion" ? "success" : response.role === "ack" ? "info" : "neutral"}>{response.role}</Badge>
                <span><b>{response.sender}</b>{response.isStaff ? " · personal" : ""} · {response.date} {response.time}</span>
                <span>{response.text}</span>
                {response.uncertain && <Badge tone="warning">Asociación incierta</Badge>}
              </li>
            ))}
          </ul>
        )}
        <p className="muted">Categorías coincidentes: {candidate.matchedCategories.join("; ")} · estado sugerido: {candidate.suggestedStatus}</p>
        {candidate.suggestedStatus === "en_atencion" && (
          <p className="hint-warning">La atención iniciada («me acerco», «voy a revisar») no implica incidencia resuelta.</p>
        )}
        <p className="muted">Regla: {candidate.explanation}</p>
      </div>
    </DetailDrawer>
  );
}

export function ImportSourceIcon() {
  return <><Upload size={16} /><FileText size={16} /><MessageSquareText size={16} /></>;
}

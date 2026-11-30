import { useEffect, useState } from "react";
import { Activity, ArrowDownRight, ArrowUpRight } from "lucide-react";
import { api, query } from "../lib/api";
import { limaToday, percent } from "../lib/format";
import type { DashboardData } from "../lib/types";
import { CategoryChart, StatusChart, TrendChart } from "../components/Charts";
import { Badge, Button, ErrorBanner, Field, Input, Loading, NoPermission, Panel, StatCard } from "../components/ui";
import { useAuth } from "../auth/AuthContext";

type Granularity = "daily" | "weekly" | "monthly";

export function DashboardPage() {
  const { can } = useAuth();
  const [from, setFrom] = useState(limaToday(-29));
  const [to, setTo] = useState(limaToday());
  const [granularity, setGranularity] = useState<Granularity>("daily");
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const { data: result } = await api.get<DashboardData>(`/dashboard${query({ from, to })}`);
      setData(result);
    } catch (caught) {
      setError(caught);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (can("incidents:read")) void load();
  }, [from, to, can]);

  if (!can("incidents:read")) return <NoPermission permission="incidents:read" />;

  const indicators = data?.indicators;
  const comparison = data?.charts.comparison;

  return (
    <>
      <Panel
        title="Indicadores del periodo"
        subtitle="Los valores se calculan con SQL sobre PostgreSQL; no se estiman ni se rellenan con datos sintéticos."
        actions={<div className="filter-row">
          <Field label="Desde"><Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
          <Field label="Hasta"><Input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
          <Button variant="primary" onClick={load} disabled={loading || !from || !to}>Actualizar</Button>
        </div>}
      >
        <ErrorBanner error={error} />
        {loading && !data ? <Loading label="Consultando indicadores…" /> : !indicators ? null : (
          <>
            <div className="stat-grid">
              <StatCard label="Total de incidencias" value={indicators.total} hint={`${from} al ${to}`} />
              <StatCard label="Pendientes" value={indicators.pendientes} tone="warning" />
              <StatCard label="En atención" value={indicators.enAtencion} tone="info" />
              <StatCard label="Resueltos" value={indicators.resueltos} tone="success" />
              <StatCard label="Tasa de resolución" value={percent(indicators.resolutionRate)} hint="(resueltos + cerrados) / total" tone="success" />
              <StatCard label="Docentes identificados" value={indicators.teachersIdentified} hint="COUNT(DISTINCT teacher_id)" />
              <StatCard label="Importaciones" value={indicators.totalImports} hint="Total histórico" />
            </div>
            {comparison && (
              <div className="comparison">
                <Badge tone={comparison.delta >= 0 ? "warning" : "success"}>
                  {comparison.delta >= 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                  {comparison.delta >= 0 ? "+" : ""}{comparison.delta}
                </Badge>
                <span>vs. periodo anterior ({comparison.previous})</span>
              </div>
            )}
          </>
        )}
      </Panel>

      {data && (
        <>
          <div className="chart-grid">
            <CategoryChart data={data.charts.topCategories} />
            <StatusChart data={data.charts.byStatus} />
          </div>
          <Panel
            title="Tendencia temporal"
            actions={<div className="segmented">
              {(["daily", "weekly", "monthly"] as Granularity[]).map((value) => (
                <button key={value} className={granularity === value ? "active" : ""} onClick={() => setGranularity(value)}>
                  {value === "daily" ? "Diaria" : value === "weekly" ? "Semanal" : "Mensual"}
                </button>
              ))}
            </div>}
          >
            <TrendChart data={data.charts[granularity]} />
          </Panel>
          <Panel title="Fórmulas y alcance" subtitle="Transparencia de cálculo exigida por el reporte institucional">
            <ul className="formula-list">
              {Object.entries(data.formulas).map(([key, value]) => <li key={key}><strong>{key}:</strong> {value}</li>)}
            </ul>
            <p className="muted"><Activity size={14} /> No se muestran tiempos de atención estimados: el sistema no dispone de esa medición verificable.</p>
          </Panel>
        </>
      )}
    </>
  );
}

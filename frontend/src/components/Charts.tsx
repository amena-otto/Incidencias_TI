import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { Panel } from "./ui";
import { STATUS_LABELS } from "../lib/types";

type Point = { label: string; value: number };

const COLORS = ["#176b98", "#2e7d5b", "#d98324", "#7b5ea7", "#b42318", "#16828b", "#64748b"];

function shorten(label: string): string {
  return label.length > 24 ? `${label.slice(0, 22)}…` : label;
}

export function CategoryChart({ data }: { data: Point[] }) {
  return (
    <Panel title="Incidencias por categoría" subtitle="Fuente: /api/dashboard (datos reales)">
      {data.length === 0 ? <p className="muted">Sin registros en el periodo.</p> : (
        <div className="chart-box">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={data.map((item) => ({ ...item, short: shorten(item.label) }))} margin={{ top: 8, right: 12, left: 0, bottom: 60 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="short" angle={-32} textAnchor="end" interval={0} fontSize={10} />
              <YAxis allowDecimals={false} fontSize={11} />
              <Tooltip formatter={(value) => [Number(value), "Incidencias"]} />
              <Bar dataKey="value" fill="#176b98" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}

export function StatusChart({ data }: { data: Point[] }) {
  const rows = data.map((item) => ({ ...item, label: STATUS_LABELS[item.label] ?? item.label }));
  return (
    <Panel title="Distribución por estado" subtitle="Estados vigentes de las incidencias filtradas">
      {rows.length === 0 ? <p className="muted">Sin registros en el periodo.</p> : (
        <div className="chart-box">
          <ResponsiveContainer width="100%" height={280}>
            <PieChart>
              <Pie data={rows} dataKey="value" nameKey="label" innerRadius={55} outerRadius={95} paddingAngle={2}>
                {rows.map((entry, index) => <Cell key={entry.label} fill={COLORS[index % COLORS.length]} />)}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}

export function TrendChart({ data, title = "Tendencia de incidencias" }: { data: Point[]; title?: string }) {
  return (
    <Panel title={title} subtitle="Agrupado por fecha local de America/Lima">
      {data.length === 0 ? <p className="muted">Sin registros en el periodo.</p> : (
        <div className="chart-box">
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" fontSize={10} />
              <YAxis allowDecimals={false} fontSize={11} />
              <Tooltip />
              <Line type="monotone" dataKey="value" name="Incidencias" stroke="#2e7d5b" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}

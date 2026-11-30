import { useEffect, useState, type FormEvent } from "react";
import { Database, ShieldCheck } from "lucide-react";
import { api } from "../lib/api";
import type { AppConfig, HealthData } from "../lib/types";
import { Badge, Button, ErrorBanner, Field, Input, Loading, NoPermission, Panel, SuccessBanner } from "../components/ui";
import { useAuth } from "../auth/AuthContext";

type DriveStatus = { configured: boolean; enabled: boolean; reason: string };

export function ConfiguracionPage() {
  const { can } = useAuth();
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [health, setHealth] = useState<HealthData | null>(null);
  const [drive, setDrive] = useState<DriveStatus | null>(null);
  const [windowMinutes, setWindowMinutes] = useState(90);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState("");

  async function load() {
    setError(null);
    try {
      const [configResult, healthResult, driveResult] = await Promise.all([
        api.get<AppConfig>("/config"),
        api.get<HealthData>("/health"),
        api.get<DriveStatus>("/drive/status"),
      ]);
      setConfig(configResult.data);
      setHealth(healthResult.data);
      setDrive(driveResult.data);
      setWindowMinutes(configResult.data.contextWindowMinutes);
    } catch (caught) {
      setError(caught);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    try {
      await api.patch("/config", { contextWindowMinutes: Number(windowMinutes) });
      setNotice("Configuración actualizada.");
      void load();
    } catch (caught) {
      setError(caught);
    }
  }

  return (
    <>
      <Panel title="Configuración operativa" subtitle="Los valores se leen del backend; el frontend no duplica reglas de negocio.">
        <ErrorBanner error={error} onClose={() => setError(null)} />
        <SuccessBanner>{notice}</SuccessBanner>
        {!config ? <Loading label="Cargando configuración…" /> : (
          <div className="config-grid">
            <div><span>Zona horaria</span><strong>{config.timezone}</strong></div>
            <div><span>Ventana de contexto</span><strong>{config.contextWindowMinutes} min</strong></div>
            <div><span>Tamaño máximo de carga</span><strong>{config.maxUploadMb} MB</strong></div>
            <div><span>Entorno</span><strong>{config.environment}</strong></div>
            <div><span>Versión</span><strong>{config.version}</strong></div>
          </div>
        )}
        {can("config:write") && config && (
          <form onSubmit={save} className="form-stack narrow">
            <Field label="Ventana de contexto (minutos)" hint="Rango permitido: 5 a 10080.">
              <Input type="number" min={5} max={10080} value={windowMinutes} onChange={(event) => setWindowMinutes(Number(event.target.value))} />
            </Field>
            <Button type="submit" variant="primary">Guardar</Button>
          </form>
        )}
      </Panel>

      <div className="two-columns">
        <Panel title="Salud del servicio">
          {!health ? <Loading /> : (
            <>
              <div className="badge-row">
                <Badge tone={health.database.connected ? "success" : "danger"}>
                  <Database size={14} /> {health.database.connected ? "PostgreSQL conectado" : "PostgreSQL no disponible"}
                </Badge>
                <Badge tone="info">Latencia {health.database.latencyMs} ms</Badge>
              </div>
              <p className="muted">Uptime: {Math.round(health.uptimeSeconds / 60)} min · entorno {health.environment}</p>
              {!health.database.connected && <p className="hint-warning">El endpoint /api/health devuelve 503 cuando la base no responde; no muestra un estado falso.</p>}
            </>
          )}
        </Panel>
        <Panel title="Capacidades y seguridad">
          {config && <ul className="capability-list">
            {Object.entries(config.capabilities).map(([key, value]) => (
              <li key={key}><span>{key}</span><Badge tone={value ? "success" : "neutral"}>{value ? "sí" : "no"}</Badge></li>
            ))}
          </ul>}
          <p className="muted"><ShieldCheck size={14} /> Sesiones HttpOnly + SameSite=Strict, CSRF, RBAC y auditoría activos en el backend.</p>
          {drive && <p className="muted">Drive: {drive.reason}</p>}
        </Panel>
      </div>

      <Panel title="Notas operativas" subtitle="Estado real de esta versión candidata">
        <ul className="formula-list">
          <li>Las migraciones se aplican manualmente con <code>npm run db:migrate</code>; la interfaz nunca ejecuta DDL.</li>
          <li>No existen usuarios ni contraseñas por defecto: crea al administrador con <code>npm run create:admin</code>.</li>
          <li>Las importaciones requieren previsualización y confirmación; el token caduca y no confía en datos del cliente.</li>
          <li>Los reportes Excel se descargan localmente; Google Drive permanece deshabilitado sin credenciales OAuth.</li>
        </ul>
      </Panel>
    </>
  );
}

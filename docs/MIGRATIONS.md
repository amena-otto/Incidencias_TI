# Migraciones de base de datos

Este documento describe las migraciones de Drizzle y el procedimiento seguro para aplicarlas o revertirlas. **Ninguna migración pendiente se aplica automáticamente** y `db:push` no debe usarse sobre datos reales.

## Estado

| Migración | Contenido | Estado |
| --- | --- | --- |
| `0000`–`0002` | Esquema base: incidencias, docentes, importaciones, auditoría y sesiones | Aplicadas históricamente |
| `0003_material_swordsman` | Diccionario, retroalimentación y sugerencias del clasificador | **Pendiente** |
| `0004_teacher_phones_and_response_decisions` | Teléfonos por docente y origen de asociación de respuestas | **Pendiente** |
| `0005_students_and_traceability` | Estudiantes, tipo de solicitante, hitos de tiempo y correcciones | **Pendiente** |

Las migraciones `0003`, `0004` y `0005` están versionadas en el repositorio, pero **no se aplicaron en Neon**. La aplicación del clasificador funciona con datos semilla en memoria mientras no se apliquen.

## Migración 0005

Es **aditiva y reversible**. No elimina ni reescribe mensajes, categorías, estados ni resultados del clasificador.

- `students`: catálogo de estudiantes (`full_name`, `normalized_name`, `email`, `code`, `active`).
- `incident_students`: vínculo N:M entre incidencias y estudiantes, con marca de solicitante.
- `incident_time_events`: hitos auditables (`creacion`, `asignacion`, `inicio`, `pausa`, `reanudacion`, `resolucion`, `cierre`, `reapertura`, `nota`).
- `incident_corrections`: correcciones de campos o hitos, con valor anterior/nuevo, motivo y actor.
- `incidents.requester_kind`: `docente`, `estudiante`, `otra_area`, `ti` o `desconocido`.
- `incidents.origin`: `importacion`, `manual` o `api`; las filas existentes con `channel = 'manual'` se marcan como `manual`.
- Tiempos explícitos: `first_response_at`, `attention_started_at`, `closed_at`.
- Índices para filtros y reportes: `(status, incident_date)`, `(request_type, incident_date)`, `resolved_at`, estudiantes y eventos.

Los rellenos de `origin` y `requester_kind` sólo completan filas existentes; no modifican el contenido de las incidencias.

La Fase 5 (hitos de atención) **no introduce una migración nueva**: consume las columnas `first_response_at`, `attention_started_at`, `closed_at` y la tabla `incident_time_events` ya incluidas en `0005`. Por tanto, la UI y la API de hitos requieren que `0005` esté aplicada.

## Aplicar (sólo con autorización)

1. Respaldar la base (snapshot de Neon o `pg_dump`).
2. Verificar que `DATABASE_URL` apunte al entorno correcto.
3. Desde `backend/`:

```bash
npm run db:migrate
```

4. Comprobar el historial de Drizzle y hacer una consulta de humo sobre `incidents`, `students` e `incident_time_events`.

No ejecutar `db:push`: puede generar DDL no revisado sobre datos reales.

## Revertir 0005

Drizzle no ejecuta migraciones "down" automáticamente. Usar el script versionado:

```bash
psql "$DATABASE_URL" -f backend/drizzle/rollback/0005_students_and_traceability.down.sql
```

El script elimina primero las tablas dependientes y luego los tipos, y conserva intactas las incidencias y el catálogo docente. Debe ejecutarse con respaldo previo y autorización explícita.

## Reglas para nuevas migraciones

- Sólo cambios aditivos: crear tablas, columnas e índices; evitar renombrar o eliminar.
- Incluir un script de rollback en `backend/drizzle/rollback/`.
- No incluir datos personales ni conversaciones reales.
- Actualizar este documento y el `CHANGELOG`.
- No aplicar en Neon dentro del mismo cambio que introduce la migración.

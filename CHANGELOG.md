# Changelog

Esquema usado: **versión · fecha · commit · añadidos · corregidos · cambios importantes · limitaciones conocidas · resultado de pruebas**.

Las versiones se ordenan de más reciente a más antigua. Un estado «en desarrollo» no implica merge a `main` ni despliegue.

---

## [Fase 5 · hitos de atención] — 2026-12-02 — en desarrollo

**Rama:** `feat/smartdesk-2.0-fase5`. Consume las columnas y la tabla de hitos de `0005`; no añade migración nueva.

### Añadidos

- Backend: hitos `attentionStartedAt` (primera entrada en `en_atencion`), `firstResponseAt` (primera respuesta interna), `resolvedAt` y `closedAt` (cierre).
- Las transiciones de estado y las asignaciones se registran en `incident_time_events` como auditoría (`inicio`, `reanudacion`, `resolucion`, `cierre`, `pausa`, `reapertura`, `asignacion`).
- Listado y detalle de incidencias exponen los cuatro hitos.
- Detalle en la interfaz: panel **Hitos de atención** con fecha y duración de cada hito.
- Helper puro `formatDuration` para mostrar duraciones legibles.

### Invariantes respetadas

- Sin cambios en el clasificador, sus reglas, diccionarios, prioridades, asociación de remitentes ni contratos de resultado.
- La tabla de incidencias conserva sus seis columnas; los hitos viven en el detalle y en la API.
- No se aplicaron migraciones ni se escribió en Neon.

### Resultado de pruebas

- `typecheck` y `build` correctos en frontend y backend.
- Backend: **100/100** pruebas (4 nuevas de hitos).
- Frontend: **37/37** pruebas (2 nuevas de duraciones).
- `eval:v4` sin cambios: V4 P/R/F1 0.9286 · Asociación V4 1 · V3 0.6 · Fidelidad/origen 0.6667.

### Limitaciones conocidas

- Requiere `0005` aplicada en el entorno.
- Los hitos históricos previos a la fase quedan en `null` hasta que ocurra la transición o respuesta correspondiente; no se hace backfill automático.
- No incluye corrección manual de hitos (`incident_corrections`).

---

## [Fase 4 · interfaz de estudiantes y filtros de trazabilidad] — 2026-12-02 — en desarrollo

**Rama:** `feat/smartdesk-2.0-fase4`. Requiere las migraciones de Fase 2 y las rutas de Fase 3.

### Añadidos

- Vista **Estudiantes** en el menú (permiso `students:read`): listado con búsqueda, filtro por estado, paginación y detalle.
- Alta y edición de estudiantes desde la interfaz; el botón de alta y los cambios sólo aparecen con `students:write`.
- Filtros de incidencias por **solicitante**, **origen** y **estudiante**.
- Badges de tipo de solicitante y origen en el listado y en el detalle de incidencia.
- Panel de **estudiantes vinculados** en el detalle, con vínculo y desvínculo para `incidents:write`.
- `/api/incidents/filters` incluye los estudiantes activos para alimentar el filtro.

### Invariantes respetadas

- La tabla de incidencias mantiene sus seis columnas; los nuevos datos se muestran como badges dentro de las celdas existentes.
- Sin cambios en el clasificador, sus reglas, diccionarios, contratos de resultado ni asociación de remitentes.
- No se aplicaron migraciones ni se escribió en Neon.

### Resultado de pruebas

- `typecheck` y `build` correctos en frontend y backend.
- Frontend: **35/35** pruebas (3 nuevas de estudiantes).
- Backend: **96/96** pruebas.
- `eval:v4` sin cambios: V4 P/R/F1 0.9286 · Asociación V4 1 · V3 0.6 · Fidelidad/origen 0.6667.

### Limitaciones conocidas

- Las pantallas requieren la migración `0005` aplicada en el entorno.
- No incluye importación masiva de estudiantes ni edición de hitos de atención.

---

## [Fase 3 · estudiantes y trazabilidad en la API] — 2026-12-02 — en desarrollo

**Rama:** `feat/smartdesk-2.0-fase3`. Requiere la migración `0005` para operar contra una base real.

### Añadidos

- Catálogo de estudiantes: `GET/POST /api/students` y `GET/PATCH /api/students/:id`, con búsqueda, paginación, estado activo y validación de códigos duplicados.
- Permisos `students:read` (admin y técnico) y `students:write` (admin).
- Tipo de solicitante (`requesterKind`) derivado del rol del clasificador V4, sin modificarlo, y origen formal (`origin`).
- Filtros de incidencias por `requesterKind`, `origin` y `studentId`; los campos se devuelven en el listado.
- Detalle de incidencia con estudiantes vinculados (`students`).
- Vínculo N:M mediante `POST /api/incidents/:id/students` y `DELETE /api/incidents/:id/students/:studentId`.
- `PATCH /api/incidents/:id` acepta `requesterKind` y lo audita en el historial.
- Importación: cada candidato incluye `requesterKind`; la incidencia se persiste con `origin: "importacion"` y el historial registra ambos campos.

### Cambios importantes

- El clasificador, sus reglas, diccionarios, umbrales y contratos de resultado no cambian.
- La tabla de seis columnas se mantiene intacta.
- Las rutas nuevas requieren la migración `0005_students_and_traceability`, aún **no aplicada en Neon**.

### Resultado de pruebas

- `typecheck` y `build` correctos; 96/96 pruebas backend (incluye mapeo rol → tipo de solicitante).
- `eval:v4` sin cambios frente a la línea base (V4 P/R/F1 0.9286; asociación V4 1; fidelidad/origen 0.6667).

---

## [Fase 2 · esquema aditivo de estudiantes y trazabilidad] — 2026-12-02 — en desarrollo

**Rama:** `feat/smartdesk-2.0-fase2`. Migración no aplicada.

### Añadidos

- `students`: catálogo de estudiantes independiente del de docentes.
- `incident_students`: vínculo N:M entre incidencias y estudiantes, con marca de solicitante.
- `incident_time_events`: hitos auditables de atención (creación, asignación, inicio, pausa, resolución, cierre, reapertura, nota).
- `incident_corrections`: correcciones de campos o hitos con valor anterior/nuevo, motivo y actor.
- `incidents.requester_kind` y `incidents.origin`: tipo de solicitante y origen formal del registro.
- Tiempos explícitos (`first_response_at`, `attention_started_at`, `closed_at`) e índices para filtros y reportes.

### Migración y límites

- Migración `0005_students_and_traceability` generada con Drizzle y **no aplicada en Neon**.
- Rollback versionado en `backend/drizzle/rollback/0005_students_and_traceability.down.sql`.
- Procedimiento y reglas en `docs/MIGRATIONS.md`.
- Sin cambios en el clasificador, en los contratos de resultados ni en la tabla de seis columnas.

### Resultado de pruebas

- `typecheck` y `build` correctos; 93/93 pruebas backend.
- `db:generate` sin cambios pendientes (snapshot sincronizado).
- `eval:v4` idéntico a la línea base (P/R/F1 0.9286).

---

## [V4.1 · contextualización y teléfonos] — 2026-12-01 — en desarrollo

**Rama:** `feat/v4.1-clasificacion`. Se conservaron los cambios locales preexistentes.

### Añadidos

- Tres orígenes diferenciados en las contextualizaciones: `SOLUCION_REAL`, `CONTEXTO_REAL` y `PLANTILLA_GENERICA`. Diagnósticos, instrucciones y promesas pueden ser contexto real sin marcar la incidencia resuelta; acuses breves no aportan contexto.
- Sección **Respuestas sin vincular** en la previsualización, con remitente, fecha, hora, texto, incidencias relacionadas, motivo y decisión manual reversible antes de confirmar.
- Identificación exacta de docentes por teléfono activo, previa a la coincidencia por nombre/alias; los remitentes desconocidos pueden vincularse sólo para el análisis actual. El alta permanente de un teléfono desde esa revisión queda pendiente hasta la confirmación administrativa de la importación.
- Catálogo relacional `teacher_phones`: varios números, principal/secundario, activo/histórico, formato E.164, historial conservado al editar y unicidad de número activo. La sección de teléfonos está restringida a administradores; la auditoría no registra el número.
- Registro de la fuente humana/automática de las respuestas vinculadas y sus decisiones en el historial de la incidencia.

### Corregidos

- La correlación automática exige remitente TI reconocido, respuesta posterior dentro de 10 minutos y evidencia temática, ubicación o seguimiento inmediato; respuestas ambiguas entre incidencias simultáneas quedan pendientes.
- El teléfono de un docente identificado no se publica como nombre en reportes: se conserva el remitente original en el mensaje de evidencia y la incidencia utiliza el nombre del catálogo.
- Las respuestas manuales se guardan sólo si la incidencia queda seleccionada; una respuesta no se duplica entre incidencias.

### Migración y límites

- Se generó `backend/drizzle/0004_teacher_phones_and_response_decisions.sql` y su snapshot. **No se aplicó en Neon.**
- No se confirmaron importaciones reales, no se ejecutó `db:push` y no se hizo merge a `main`.
- La asociación de remitente desconocido en una previsualización es temporal. Sólo el administrador puede pedir que su teléfono se agregue al catálogo al confirmar la importación.
- El catálogo de personal TI y otras áreas ya no incluye nombres ni teléfonos en el código: se configura con `TI_STAFF_ALIASES`, `OTHER_AREA_ALIASES` o el setting `sender_catalog`. Las pruebas usan alias sintéticos.
- La comparación de noviembre es de sólo lectura y no modifica registros históricos.

### Evaluación de `noviembre.txt`

60 filas de referencia y 591 mensajes; 73 candidatos en el informe base frente a 48 ahora; 46 coincidencias con las filas que tienen texto; categorías correctas 39/46 (84,8 %); 19 remitentes docentes identificados (260 mensajes), 13 remitentes pendientes (59 mensajes); 248 respuestas TI, 7 vinculadas automáticamente y 241 sin asociar; 7 soluciones reales, 0 contextos reales, 38 plantillas y 3 revisiones manuales.

### Resultado de validación

| Comando | Resultado |
| --- | --- |
| Backend `npm run typecheck` / `npm test` / `npm run build` | ✅ 93/93 pruebas; build correcto |
| Frontend `npm run typecheck` / `npm test` / `npm run build` | ✅ 30/30 pruebas; build correcto |
| `backend npm run eval:noviembre` | ✅ Sólo lectura; métricas arriba |

---

## [CI · Node 24] — 2026-12-01 — commit `fcd135a`

**Rama:** `feat/v4.1-clasificacion` (PR #6).

### Añadidos

- `.nvmrc` con Node `24.20.0` para reproducir localmente el entorno de CI.
- `engines.node >= 24.15.0` en `frontend/package.json` y su `package-lock.json`, para declarar el requisito real de las dependencias instaladas.

### Corregidos

- Los dos jobs de frontend del PR #6 fallaban al iniciar los workers de Vitest con Node 20: `undici@8.13.1` (dependencia de `jsdom@31.0.1`) exige Node >=22.19 y no está soportado por Node 20.
- `.github/workflows/ci.yml` usa ahora Node `24.20.0` en backend y frontend, la misma versión mayor y exacta en ambos jobs.

### Modificaciones importantes

- No se modificó código funcional del clasificador ni se desactivaron pruebas ni auditorías.
- Se actualizaron `README.md`, `docs/TEST-REPORT.md`, `docs/DEPLOYMENT.md`, `docs/INSTALLATION.md`, `docs/SECURITY.md`, `docs/RELEASE-STATUS.md` y `docs/ROADMAP.md` para reflejar Node 24 y el estado real del PR #6.

### Limitaciones conocidas

- No se hizo merge a `main` ni despliegue; la verificación final de los cuatro checks debe confirmarse en el PR #6.
- La migración `0003` sigue sin aplicarse y no se hicieron escrituras en Neon.

### Resultado de pruebas (ejecutadas el 2026-12-01 con Node v24.20.0 / npm 12.2.0)

| Comando | Backend | Frontend |
| --- | --- | --- |
| `npm ci` | ✅ 309 paquetes, 0 vulnerabilidades | ✅ 127 paquetes, 0 vulnerabilidades |
| `npm run typecheck` | ✅ sin errores | ✅ sin errores |
| `npm test` | ✅ 69/69 | ✅ 28/28 |
| `npm run build` | ✅ correcto | ✅ correcto |
| `npm audit --audit-level=high` | ✅ 0 vulnerabilidades | ✅ 0 vulnerabilidades |

---

## [V4.1.0] — 2026-12-01 — commit base `04930ce`; trabajo confirmado en `feat/v4.1-clasificacion`

**Rama:** `feat/v4.1-clasificacion` (creada desde `d9fabe0`, con todo el trabajo sin confirmar trasladado sin pérdida y posteriormente confirmado como `cd4b6e3`).
**Commit de referencia:** `04930ce` contiene las constantes `V4.1.0`, `V4.1.0-seed` y `V4.1.0-plantillas`; se conserva como `backup/v4.1-base`.

### Añadidos

- Pipeline de clasificación puro (`backend/src/classifier/v4/pipeline.ts`), sin acceso a base de datos, reutilizable por el adaptador y por la evaluación de sólo lectura.
- Agrupación de mensajes consecutivos del mismo remitente (`grouping.ts`) con conservación de todos los fragmentos originales como evidencia.
- Evaluación local contra el Excel institucional (`npm run eval:noviembre`): mide cobertura, categoría, soluciones reales, plantillas y revisiones sin escrituras en Neon.
- Tabla de seis columnas en previsualización y listado: **Fecha, Hora, Docente, Mensaje, Categoría y Contextualización**, con edición inline de categoría, contexto y docente.
- Exportación Excel institucional de dos hojas: `Incidencias` (seis columnas, sin prefijos `TI ·`) y `Resumen` (estadísticas y filtros), con fecha peruana `dd/mm/yyyy`.
- Documentación específica: [V4.0](docs/VERSION-V4.0.md), [V4.1](docs/VERSION-V4.1.md).

### Corregidos

- Las promesas y estados futuros («se regularizará», «se está coordinando», «se revisará») ya no se acreditan como `SOLUCION_REAL`.
- «ok», «voy», «me acerco» y demás confirmaciones siguen sin probar resolución.
- El genérico de apoyo sólo se activa con «apoyo/ayuda/colaboración», no con «por favor» o «solicitud» aislados.
- Los multimedia del mismo remitente ya no rompen un grupo de solicitud; los fragmentos de texto posteriores se agrupan.
- Se excluyen materiales, biopacks, sillas/mesas, limpieza, apertura no técnica y logística administrativa como incidencias TI seleccionables.
- Las plantillas se fusionan de forma no destructiva; una plantilla nunca afirma que el problema fue resuelto.

### Modificaciones importantes

- `adapter.ts` pasa a resolver diccionario/plantillas desde Neon y delega la clasificación en `pipeline.ts`; no hay un segundo motor.
- `contextualizer.ts` aplica estrictamente `SOLUCION_REAL` → `PLANTILLA_GENERICA` → `REVISION_MANUAL`, con ventana de 10 minutos.
- `detector.ts` usa prioridades por categoría (Redes > Software > Audiovisuales > Impresoras > Marcación > Hardware) y trata causa/consecuencia como un solo problema.
- `reports.ts` elimina las hojas `Dashboard` e `Importaciones` del XLSX y conserva sólo `Incidencias` y `Resumen`.
- `incidents.ts` expone `teacherId`, `categoryId`, `channel`, `importId` y `contextOrigin` para la edición del listado.
- Versiones declaradas en código: `CLASSIFIER_VERSION = "V4.1.0"`, `DICTIONARY_VERSION = "V4.1.0-seed"`, `TEMPLATE_CATALOG_VERSION = "V4.1.0-plantillas"`.

### Limitaciones conocidas

- Los cambios de esta entrada se confirmaron como `cd4b6e3` en `feat/v4.1-clasificacion` y se publicaron en el PR #6; no se hizo merge a `main` ni despliegue.
- La migración `0003_material_swordsman.sql` sigue generada pero **no aplicada**; no se ejecutaron migraciones ni escrituras en Neon.
- La comparación con el Excel institucional es de sólo lectura: sus datos y el archivo de origen no se versionan.
- Hay filas del Excel que provienen de audio/multimedia y no tienen texto original en el TXT; no se reconstruyen ni se copian anotaciones manuales como mensajes originales.
- Las soluciones posteriores a 10 minutos quedan fuera de `SOLUCION_REAL` por diseño; pasan a plantilla o revisión.
- sigue pendiente la validación del XLSX en sala y la decisión formal sobre OAuth/Google Drive.

### Resultado de pruebas (ejecutadas el 2026-12-01 sobre el árbol de trabajo)

| Comando | Resultado |
| --- | --- |
| `backend npm run typecheck` | ✅ sin errores |
| `backend npm test` | ✅ 69/69 pruebas, 10 suites |
| `backend npm run build` | ✅ correcto |
| `frontend npm run typecheck` | ✅ sin errores |
| `frontend npm test` | ✅ 28/28 pruebas, 6 archivos |
| `frontend npm run build` | ✅ correcto |

Comparación institucional ejecutada el 2026-11-30 con `npm run eval:noviembre`: 60 filas de referencia, 48 con texto en el TXT, 46 coincidencias (95,8 % sobre filas con texto), categoría 39/46 (84,8 %), 18 soluciones reales, 4 revisiones manuales, 0 revisiones injustificadas y 0 promesas tomadas como solución. El detalle queda en un archivo local no versionado.

---

## [V4.1.0] — 2026-11-30 — commit `04930ce`

**Rama de respaldo:** `backup/v4.1-base`. El tag antiguo `v4.0-backup-antes-simplificacion` apunta a este mismo commit, pero su código declara `V4.1.0`: el nombre del tag es engañoso y no debe tomarse como evidencia de V4.0.

### Añadidos

- Catálogo de plantillas contextuales (`template-seed.ts`, `templates.ts`) con origen `PLANTILLA_GENERICA` editable y trazable.
- Ventana fija de 10 minutos para correlacionar respuestas técnicas (`CONTEXT_WINDOW_MINUTES = 10`).
- Identificación explícita de personal TI (`isStaffSender`, `tiStaffNames`) para distinguir respuestas TI de conversaciones entre docentes.

### Corregidos

- Las respuestas de personal TI se distinguen de los acuses y confirmaciones.
- El perfil `TI_INSTITUCIONAL` conserva la categoría original aunque el caso quede fuera de alcance.

### Modificaciones importantes

- El README de este commit ya describe el motor como V4.1.0 y el reporte Excel de cuatro hojas (`Dashboard`, `Incidencias`, `Resumen`, `Importaciones`); ese detalle del reporte quedó obsoleto en el trabajo posterior.
- `d9fabe0` (merge de PR #5) incorpora este mismo estado a `main`; es el punto de partida de la rama de desarrollo actual.

### Limitaciones conocidas

- No incluye la agrupación de fragmentos ni el pipeline puro: ambos son trabajo posterior sin confirmar.
- No se aplicaron migraciones en esta sesión sobre este respaldo.

### Resultado de pruebas

- El README del commit registra 67/67 pruebas de backend y 28/28 de frontend. **Esas cifras son documentación histórica del commit; no se reejecutaron las pruebas sobre la rama de respaldo en esta sesión.**

---

## [V4.0.0] — 2026-11-28 — commit `f80aadf`

**Rama de respaldo:** `backup/v4.0`. El motor V4.0 fue introducido en `64099ae` y `f80aadf` conserva ese estado antes de la simplificación de `04930ce`.

### Añadidos

- Motor V4 original (`CLASSIFIER_VERSION = "V4.0.0"`, `DICTIONARY_VERSION = "V4.0.0-seed"`) con diccionario dinámico de conceptos, normalización en español peruano, alternativas y evidencia por término.
- Perfil `TI_INSTITUCIONAL`, correlación conversacional por autor/tema/ubicación/dispositivo/tiempo y administración de conceptos con `config:write`.
- Columna única de Docente desde el catálogo, paginación 5/10/20 y persistencia transaccional con deduplicación.

### Corregidos

- «Me acerco» pasa a contar como atención, nunca como resolución.
- Un «ok» aislado o una respuesta anterior no se asocian a una incidencia.

### Modificaciones importantes

- Reporte Excel de cuatro hojas y migración `0003` generada pero no aplicada.
- El README de `f80aadf` conserva marcadores de conflicto de merge sin resolver; el respaldo se creó sin modificar su contenido.

### Limitaciones conocidas

- Todavía no existían el catálogo de plantillas genéricas ni la agrupación de fragmentos.
- No se reejecutaron pruebas sobre este respaldo en esta sesión.

### Resultado de pruebas

- `docs/TEST-REPORT.md` en ese commit registra 61/61 pruebas de backend y 27/27 de frontend. **Son cifras históricas documentadas allí, no verificaciones ejecutadas ahora.**

---

## Versiones anteriores

- **V3** — línea base con reglas heurísticas (`feat/clasificador-v2-requerimientos`, `ebbe1e4`), conservada como comparación mediante `classifierEngine`.
- **V1/V2** — estructura inicial (`454b588`) e importación/deduplicación temprana (`fix/importacion-deduplicacion`, `dca4552`).

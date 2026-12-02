# Versión V4.1.0

## Evidencia verificada

| Dato | Valor |
| --- | --- |
| Constantes en código | `CLASSIFIER_VERSION = "V4.1.0"`, `DICTIONARY_VERSION = "V4.1.0-seed"`, `TEMPLATE_CATALOG_VERSION = "V4.1.0-plantillas"` |
| Commit base | `04930ce` (2026-11-30), conservado como `backup/v4.1-base` |
| Estado actual | rama `feat/v4.1-clasificacion`, derivada de `d9fabe0`; cambios locales conservados, sin confirmar |

El tag `v4.0-backup-antes-simplificacion` apunta a `04930ce`, pero el código de ese commit declara V4.1.0. No se debe usar ese tag como evidencia de V4.0.

## Mejoras documentadas

El estado de cada mejora se refiere al **árbol de trabajo actual**, no a un lanzamiento.

| Mejora | Estado | Ubicación / evidencia |
| --- | --- | --- |
| Identificación de docentes | Implementada en la base V4.1 | Matching exacto y por alias en `backend/src/teachers`; coincidencias dudosas nunca automáticas. |
| Identificación del personal TI | Implementada en la base V4.1 | `isStaffSender` y `tiStaffNames` en `backend/src/classifier/message-kind.ts` y `v4/conversation.ts`. |
| Catálogo de remitentes | Configurable, sin datos en código | Alias de personal TI y otras áreas desde `TI_STAFF_ALIASES`, `OTHER_AREA_ALIASES` o el setting `sender_catalog`; no se versionan nombres ni teléfonos. |
| Exclusión de comunicados | Implementada y reforzada | Filtros de `scope.ts` y señal de solicitud/problema en `detector.ts`; los comunicados no generan candidato. |
| Exclusión de materiales y asuntos ajenos a TI | Implementada y reforzada | Negativos del diccionario y perfil TI: materiales, biopacks, sillas/mesas, limpieza, apertura no técnica y logística administrativa. |
| Respuestas TI usadas como contexto | Mejorada en el árbol actual | `SOLUCION_REAL`, `CONTEXTO_REAL` y `PLANTILLA_GENERICA`; autor TI, evidencia temática/ubicación y ventana automática de 10 minutos. |
| Respuestas sin vincular | Implementada en previsualización | Panel independiente, causas y sugerencias, asociación humana reversible antes de confirmar; no crea incidencias. |
| Teléfonos por docente | Implementada con migración pendiente | Números E.164 múltiples, principal/secundario, activos/históricos, coincidencia exacta y acceso restringido a administradores. |
| Remitentes desconocidos | Vinculación temporal en revisión | Se reanaliza el archivo con la elección humana; el catálogo no cambia en previsualización. El registro telefónico permanente se difiere a la confirmación administrativa. |
| Agrupación de mensajes fragmentados | Implementada sin confirmar | `backend/src/classifier/v4/grouping.ts`; conserva todos los fragmentos y corta el grupo ante un cierre. |
| Clasificación por diccionario configurable | Implementada | `v4/dictionary.ts`, `v4/repository.ts` y `v4/pipeline.ts`; sin frases de un mes concreto, con reglas específicas prioritarias. |
| Plantillas genéricas | Implementadas | `v4/template-seed.ts` y `v4/templates.ts`; texto editable, fusión no destructiva, nunca acredita resolución. |
| Tabla de seis columnas | Implementada sin confirmar | `ImportWizardPage.tsx` e `IncidenciasPage.tsx`: Fecha, Hora, Docente, Mensaje, Categoría y Contextualización, con edición inline. |
| Comparación contra el Excel institucional | Implementada sin confirmar | Script local de evaluación de sólo lectura; métricas agregadas en `CHANGELOG.md`, datos detallados no versionados. |

## Detalles del trabajo actual sin confirmar

- Separación del pipeline de clasificación respecto de Neon: `adapter.ts` resuelve los snapshots y delega en `pipeline.ts`.
- Prioridades por categoría para distinguir problema principal de consecuencia; dos problemas independientes de categorías distintas se envían a revisión.
- Solicitudes generales de apoyo TI («solicito apoyo», «apoyo en aula 105 C») se conservan como candidatas cuando no hay palabra clave técnica.
- Exportación Excel reducida a `Incidencias` y `Resumen`, sin columnas técnicas y con fecha peruana `dd/mm/yyyy`.
- Las incidencias identificadas por teléfono muestran el nombre del catálogo en informes; el remitente original se conserva en `incident_messages`.
- Las decisiones manuales de respuesta se registran como tales, y se respetan las incidencias finalmente seleccionadas.

## Migración pendiente

- `backend/drizzle/0004_teacher_phones_and_response_decisions.sql` crea `teacher_phones` y agrega la fuente de asociación a `incident_responses`.
- La migración no se ejecutó en Neon. No se usó `db:push`, no se modificaron datos existentes y no se reprocesaron importaciones históricas.
- Los teléfonos se consultan y administran mediante rutas autenticadas con permiso de administrador; la auditoría registra la operación sin el número.

## Revisión de noviembre (sólo lectura)

Al ejecutar `backend npm run eval:noviembre`: 591 mensajes y 60 filas de referencia; 73 candidatos en el informe base frente a 48 en el análisis actual; 46 coincidencias con las filas que tienen texto; categorías correctas 39/46 (84,8 %); 19 remitentes docentes identificados (260 mensajes), 13 remitentes pendientes (59 mensajes); 248 respuestas TI detectadas, 7 vinculadas automáticamente y 241 sin asociar; 7 soluciones reales, 0 contextos reales, 38 plantillas y 3 revisiones manuales. El detalle se escribe sólo en el informe local ignorado por Git.

## Pendiente

- Confirmar los cambios en un commit de `feat/v4.1-clasificacion`.
- Aplicar la migración `0003_material_swordsman.sql` **sólo con autorización**; hasta entonces el diccionario semilla funciona en memoria.
- Completar UAT y validar el XLSX generado en sala.
- Decidir formalmente sobre OAuth/Google Drive (Drive permanece deshabilitado).
- No se hizo push, PR, merge ni despliegue; no se modificó Neon ni se confirmaron importaciones reales de forma automática.

## Pruebas ejecutadas en esta sesión (2026-12-01)

| Comando | Resultado |
| --- | --- |
| `backend npm run typecheck` | ✅ sin errores |
| `backend npm test` | ✅ 93/93 pruebas |
| `backend npm run build` | ✅ correcto |
| `frontend npm run typecheck` | ✅ sin errores |
| `frontend npm test` | ✅ 30/30 pruebas |
| `frontend npm run build` | ✅ correcto |

# Clasificador V4 · palabras clave, plantillas y trazabilidad del contexto

**Versión del motor:** `V4.1.0` · **Diccionario semilla:** `V4.1.0-seed` · **Catálogo de plantillas:** `V4.1.0-plantillas` · **Perfil:** `TI_INSTITUCIONAL`
**Estado:** implementado y verificado localmente. La persistencia del diccionario en tablas propias depende de aplicar la migración `0003` con autorización; hasta entonces se usa el diccionario semilla en memoria. El catálogo de plantillas y el feedback se guardan en `app_settings` (tabla ya existente), sin migraciones nuevas. V3 permanece intacto como línea base.

## 1. Objetivo y principios

V4 convierte conversaciones de WhatsApp en candidatos de incidencia con una decisión **explicable, verificable y reversible**, sin IA externa de pago ni servicios nuevos. Principios obligatorios:

1. **Sólo palabras clave configurables.** La categoría se decide con términos del diccionario, sin frases exclusivas de un mes ni modelos estadísticos activos.
2. **El mensaje original nunca se reescribe.** La normalización produce una vista canónica que sólo se usa para análisis; `originalMessage` conserva texto, remitente, fecha y hora tal como se importaron.
3. **Contexto real sólo en los 10 minutos posteriores.** Se aceptan soluciones o acciones técnicas concretas; «ok», «voy», «me acerco» y «estoy llegando» nunca se usan como contexto.
4. **Prioridad estricta del origen:** `SOLUCION_REAL` → `PLANTILLA_GENERICA` → `REVISION_MANUAL`. Una plantilla genérica **no prueba resolución**.
5. **El alcance no destruye el catálogo.** Los asuntos no TI se excluyen del flujo TI, pero sus categorías siguen existiendo y se muestran en revisión. Una marcación de entrada/salida se admite por sus palabras clave.
6. **La corrección humana manda y no es retroactiva.** Los cambios de categoría y de texto de contextualización se registran; las reglas nuevas requieren aprobación explícita y rigen sólo para próximos meses. Nunca se reclasifica el histórico.

## 2. Arquitectura

```text
backend/src/classifier/
├── rules.ts              V3 intacto: línea base de comparación
├── context.ts            V3 intacto: correlación anterior
├── ti-scope.ts           V3 intacto: contrato de alcance compartido
└── v4/
    ├── types.ts          Contratos y versiones; CONTEXT_WINDOW_MINUTES = 10
    ├── normalize.ts      Vista canónica en español peruano; conserva el original
    ├── dictionary.ts     Conceptos semilla sobre las 13 categorías canónicas
    ├── detector.ts       Clasificación por palabras clave y detección de contradicciones
    ├── scope.ts          Perfil TI_INSTITUCIONAL; inclusión/exclusión sin borrar categorías
    ├── conversation.ts   Correlación posterior de 10 minutos; filtro de acks
    ├── contextualizer.ts Prioridad solución real → plantilla → revisión manual
    ├── template-seed.ts  Catálogo semilla y helpers puros (sin Base de Datos)
    ├── templates.ts      Repositorio de plantillas y feedback en app_settings
    ├── repository.ts     Neon con fallback en memoria; conceptos, feedback y versiones
    ├── classifier.ts     Orquestación sin modelo estadístico activo
    ├── adapter.ts        Convierte V4 al Candidate[] de V3 para import-service
    ├── evaluation-dataset.ts  30 casos sintéticos enero–diciembre
    └── v4.test.ts        15 pruebas unitarias
```

El adaptador es el único punto de integración: devuelve el mismo `Candidate[]` que consume `import-service.ts`, por lo que no cambian el parser, la deduplicación, el preview con token opaco, la paginación, el historial, el dashboard ni los reportes Excel. `createImportPreview()` lee el flag `classifier_engine` y ejecuta V4 o V3. El texto original y la huella estable se calculan igual en ambos motores. El adaptador propaga `contextOrigin` y `contextTemplateId` en el `Candidate` (campos opcionales, por lo que V3 conserva su contrato) y deduplica por identificador de mensaje.

## 3. Fases implementadas

| Fase | Implementación | Resultado observable |
| --- | --- | --- |
| Diccionario dinámico | Conceptos persistentes en `classifier_concepts` (semilla mientras `0003` no se aplica) | Sinónimos, expresiones, variantes, abreviaturas, negaciones, peso, prioridad, `active` y versión; ampliable por API |
| Normalización española peruana | `normalize.ts`: plegado de acentos, emojis, typos (`interneet`, `wiffi`, `kaptop`, `markacion`), abreviaturas (`lab`, `xfa`, `prof`) y detección de aula/dispositivo | «No tengo interneeet en el aula 203» se analiza como `no tengo internet en el aula 203`; el original se conserva |
| Detección por palabras clave | `detector.ts` recorre los conceptos activos y suma coincidencias de expresiones/sinónimos/variantes; los términos de ubicación o cortesía no definen categoría | Categoría ganadora, alternativas con puntuación, confianza `alta`/`media`/`baja`, `ambiguous` y explicación con las palabras clave |
| Contradicciones a revisión | Si una segunda categoría alcanza al menos `max(2, mejor * 0.45)`, se marca `ambiguous` | Dos categorías fuertes (p. ej. tinta + equipo de impresión) van a revisión manual, sin selección automática |
| Perfil `TI_INSTITUCIONAL` | Categorías permitidas y condicionales configurables; marcación aceptada por palabras clave de entrada/salida | `ti_detectada`, `atencion_ti`, `requiere_revision`, `fuera_alcance`, `no_pertinente`; motivos en el preview |
| Correlación de 10 minutos | Sólo mensajes posteriores dentro de la ventana fija; `SOLUTION_PATTERNS` y `ACTION_PATTERNS`, con filtro de acks | Vínculos con `evidence[]` y `score`; «Me acerco» o «Ok» nunca generan vínculo; una respuesta anterior no se asocia |
| Contextualización con origen | Prioridad `SOLUCION_REAL` → `PLANTILLA_GENERICA` → `REVISION_MANUAL`; catálogo configurable en `app_settings` | Texto editable en revisión; la plantilla nunca afirma resolución; el origen se muestra de forma discreta |
| Retroalimentación progresiva | Correcciones de categoría y de plantilla; sugerencias generadas al repetirse 3 veces; aprobación explícita | Registro trazable, `rulesActivated: false` al aprobar; cambios válidos sólo para próximas importaciones |
| Pruebas multi-mes | 30 casos sintéticos enero–diciembre y evaluación opcional de `noviembre.txt`, separados del seed | `npm run eval:v4` y `npm run eval:v4 -- --noviembre` escriben informes en `backend/reports/` |

## 4. Diccionario y normalización

Cada concepto pertenece a una de las 13 categorías canónicas y define:

- `expressions`, `synonyms`, `variants` y `abbreviations`: palabras clave del concepto (entradas de coincidencia).
- `negatives`: términos que reducen la puntuación de esa categoría.
- `weight` y `priority`: peso numérico y desempate de reglas concretas frente a genéricas.
- `active` y `version`: control de vigencia y trazabilidad.

La normalización elimina diacríticos, unifica `wi-fi`/`wi fi`/`wifi`, colapsa repeticiones de letras, mapea typos y extrae ubicación (`aula`, `salón`, `laboratorio`, `piso`) y dispositivo (`laptop`, `proyector`, `impresora`, etc.). No modifica nombres de docentes ni palabras almacenadas.

Los términos puramente de contexto o cortesía (`aula`, `salón`, `pasillo`, `estudiantes`, `hojas`, `cursor`, `por favor`, `gracias`, …) se excluyen de las entradas de coincidencia: nunca definen una categoría por sí solos. El mensaje debe contener además una **señal de solicitud o problema** (`solicito`, `necesito`, `no`, `sin`, `falla`, `lento`, `faltan`, `reporto`, …). Si no hay señal ni palabras clave, `detect()` devuelve `null` y el mensaje se descarta.

## 5. Detección y explicación

`detect()` recorre los conceptos activos y genera coincidencias con `kind`, `matchedTerm`, `position`, `weight`, `priority` y una cadena `evidence` legible. La puntuación de una categoría suma el peso de los conceptos que coinciden (máximo dos términos por concepto) y resta 1 por cada término negativo presente. Las negaciones de capacidad («no levanta», «no imprime») cuentan como evidencia del problema, no como exclusión.

La categoría ganadora se ordena por puntuación y nombre. `confidence` es `alta` si la puntuación es ≥5 sin contradicción, `media` en caso contrario, y `baja` si hay contradicción. Se marca `ambiguous` cuando otra categoría alcanza `max(2, mejor * 0.45)`. La explicación incluye hasta tres alternativas y se guarda en `confidence_explanation` con el prefijo `[V4.1.0|V4.1.0-seed|V4.1.0-plantillas|origen]`, que permite recuperar motor, diccionario, catálogo y origen sin columnas dedicadas nuevas.

## 6. Perfil TI_INSTITUCIONAL

Configuración por defecto:

```json
{
  "profile": "TI_INSTITUCIONAL",
  "allowedCategories": [
    "TI · Redes e Internet",
    "TI · Equipos audiovisuales",
    "TI · Hardware y periféricos",
    "TI · Software y plataformas",
    "TI · Impresoras"
  ],
  "conditionalCategories": ["Asistencia · Marcación y asistencia"],
  "excludeNonTiByDefault": true,
  "requireTiEvidenceForNonTi": true
}
```

Se puede ajustar con `PATCH /api/config` (`tiScope`). La marcación de entrada/salida se clasifica por palabras clave (`marcar`, `registrar`, `firmar`, `ingreso`, `entrada`, `salida`) y se admite en el flujo TI; la dirección elegida selecciona la plantilla `marcacion_entrada` o `marcacion_salida`. Los asuntos ajenos a TI quedan en `fuera_alcance` o `requiere_revision`, pero conservan su categoría en el catálogo. Ninguna ruta elimina categorías ni reclasifica incidencias confirmadas.

## 7. Correlación conversacional

`analyzeConversation()` examina **únicamente los mensajes posteriores al reporte dentro de los 10 minutos** (límite duro: aunque el setting diga 90, V4 nunca lo supera). Un vínculo requiere que el autor sea personal reconocido o el mismo remitente del reporte, y que el texto describa una solución o acción técnica concreta según `SOLUTION_PATTERNS`/`ACTION_PATTERNS`.

Etapas: `confirmacion_solucion`, `accion_tecnica`, `respuesta_ti`, `solicitud_ubicacion`, `desplazamiento`, `seguimiento`, `no_relacionado`. «Me acerco», «voy» y «estoy llegando» se descartan explícitamente. Una respuesta fechada antes del reporte no se vincula. `suggestedStatus` es `resuelto` sólo con solución vinculada, `en_atencion` si hay acción técnica y `pendiente` en caso contrario. El estado sugerido siempre pasa por revisión humana en el preview.

## 8. Contextualización y origen del texto

`contextualize()` aplica esta prioridad:

1. **`SOLUCION_REAL`** · si hay una solución explícita dentro de la ventana, se copia el texto literal de WhatsApp (`text`), `resolved: true` y `templateKey: null`.
2. **`PLANTILLA_GENERICA`** · si no hay solución pero sí una plantilla activa para la categoría, se usa su texto, `resolved: false`, con una inferencia explícita: «no constituye evidencia de que el incidente haya sido resuelto».
3. **`REVISION_MANUAL`** · si hay contradicción de categorías o no hay solución ni plantilla, el texto es «Pendiente de revisión manual.» y `resolved: false`.

Cada `Contextualization` incluye `facts`, `inferences`, `evidence` (reporte + mensajes vinculados), `verifiedDates` y `explanation`. El texto es editable en el drawer de detalle del preview; el origen se muestra con un hint discreto, por ejemplo «Origen: plantilla genérica (no prueba resolución) · red».

## 9. Catálogo configurable de plantillas

El catálogo semilla vive en `template-seed.ts` (módulo puro, sin Base de Datos, usado también por las evaluaciones). `templates.ts` expone `templateRepository`, que guarda el catálogo y el feedback en `app_settings` (`context_templates` y `classifier_template_feedback`) con fallback en memoria.

- `GET /api/classifier/templates` → `{ version, templates, source }`.
- `PATCH /api/classifier/templates/:key` con `{ text?: string, active?: boolean }` → plantilla actualizada; registra auditoría y nueva versión del catálogo.
- La interfaz **Clasificador V4** muestra la versión de plantillas, permite editar el texto, activar/desactivar cada plantilla y ver las correcciones de texto repetidas.

Las plantillas seed se redactaron de forma neutra («Solicitud … registrada para seguimiento») para que una plantilla genérica nunca se lea como prueba de resolución. Cambiar una plantilla afecta sólo a futuras importaciones; no altera contextualizaciones ya guardadas.

## 10. Retroalimentación, administración y versionado

- Al confirmar una importación, `recordHumanFeedback()` compara la categoría y el texto de contextualización del preview con lo enviado en el commit. Si cambia la categoría, registra `feedbackRepository` (texto original, hash, conceptos, regla, revisor, versión de motor/diccionario, origen y plantilla sugerida/corregida). Si cambia el texto, registra `templateFeedbackRepository` (texto sugerido → corregido, categoría, origen, revisor).
- `POST /api/classifier/suggestions/generate` agrupa correcciones repetidas (mínimo 3 iguales) y crea sugerencias `pendiente`, tanto de categoría como de plantilla repetida. `PATCH /api/classifier/suggestions/:id` las aprueba o rechaza con notas y responde `rulesActivated: false`: la regla o plantilla debe editarse explícitamente para regir en próximos meses.
- Toda edición de un concepto captura una instantánea en `classifier_rule_versions`. `POST /api/classifier/versions/:version/revert` restaura una versión anterior generando una nueva; no sobrescribe silenciosamente ni toca incidencias ya guardadas.
- Las rutas administrativas están en `/api/classifier` y requieren sesión y `config:write`; cada mutación se escribe en `audit_logs`.
- La interfaz **Clasificador V4** (en `Configuración`, sólo para `config:write`) permite cambiar el motor, buscar/editar conceptos, agregar sinónimos, editar plantillas, revisar correcciones, generar y resolver sugerencias, y revertir versiones. Muestra si la migración de conceptos está pendiente.

## 11. Persistencia y migración pendiente

La migración `backend/drizzle/0003_material_swordsman.sql` está **generada y revisada, pero NO aplicada**. Crea cuatro tablas aditivas:

- `classifier_concepts` (índices por categoría y estado; FK a `profiles`).
- `classifier_feedback` (índices por fecha y revisor; FKs a `profiles` y `chat_imports`).
- `classifier_rule_versions` (FK a `profiles`).
- `classifier_suggestions` (índice por estado; FKs a `profiles`).

No contiene `DROP`, `TRUNCATE` ni `DELETE FROM`. Mientras no se autorice `npm run db:migrate`, `repository.ts` detecta la ausencia de tablas y usa `seedDictionary()` en memoria para conceptos, feedback, sugerencias y versiones; la interfaz lo indica con `storage: "memoria"` y `migrationPending: true`. Las plantillas y su feedback no dependen de `0003`: se guardan en `app_settings` (tabla ya existente desde `0001`). **No se han hecho escrituras nuevas en Neon durante esta fase.**

## 12. Evaluación sintética y de noviembre

```bash
cd backend
npm run eval:v4             # 30 casos sintéticos enero–diciembre
npm run eval:v4 -- --noviembre   # además, lee ../noviembre.txt sin escribir en Neon
```

El dataset sintético tiene 30 casos, sin frases exclusivas de noviembre de 2026. Se comparan V4 y V3 en clasificación y asociación; se mide fidelidad de contextualización y precisión del origen. Resultado en `backend/reports/v4-eval.json`:

| Métrica | V4 | V3 |
| --- | ---: | ---: |
| Clasificación: precisión / recall / F1 | 1 / 0.8929 / **0.9434** | 1 / 0.1786 / 0.303 |
| Asociación conversacional: precisión / recall / F1 | **1 / 1 / 1** | 0.6 / 0.6 / 0.6 |
| Fidelidad de contextualización | **1** | no aplica |
| Precisión del origen del contexto | **1** | no aplica |

El recall de V4 queda por debajo de 1 porque dos casos de marcación sin señal explícita de solicitud se descartan deliberadamente: el motor prefiere descartar antes que inventar una incidencia.

Evaluación del archivo real `noviembre.txt` (sólo lectura del TXT, sin escrituras en Neon, sin cambios retroactivos), registrada en `backend/reports/noviembre-eval.json`:

| Indicador | Valor |
| --- | ---: |
| Mensajes analizados | 591 (formato `desktop`, 0 fechas inválidas) |
| V4 detectados / seleccionables / ambiguos / descartados | 98 / 40 / 13 / 225 |
| V4 por origen | 78 `PLANTILLA_GENERICA`, 15 `REVISION_MANUAL`, 5 `SOLUCION_REAL` |
| V4 con estado `resuelto` por solución real | 5 |
| V3 detectados / seleccionables | 41 / 8 |

Las 5 soluciones reales son confirmaciones concretas de los propios reportantes dentro de los 10 minutos («Ya lo solucione…Gracias», «se hizo el cambio de laptop», «ya se arregló laptop»), no acks aislados. Estas cifras son descriptivas del archivo evaluado, **no una medición de exactitud sobre datos institucionales etiquetados**.

## 13. Modelo estadístico local: interfaz preparada, no activo

La interfaz `OptionalStatisticalClassifier` existe para un futuro modelo local entrenado con correcciones humanas ya aprobadas. Hoy `enabled: false` y `/api/config` publica `capabilities.localStatisticalModel: false`. El orquestador `ClassificationDecisionService` **no lo invoca**: la decisión la toman reglas y plantillas. No se usa IA externa de pago ni se envían conversaciones fuera del servidor.

## 14. Límites y operación segura

- No ejecutar `npm run db:migrate`, `db:push`, seed ni reimportaciones sin autorización explícita.
- No borrar registros ni reclasificar históricos; el rollback es el flag `classifier_engine: "v3"`, no una migración destructiva.
- Los cambios de diccionario o plantillas rigen sólo para próximas importaciones; aprobar una sugerencia no activa reglas por sí sola.
- No hacer push, PR, merge ni despliegue sin autorización.
- No tocar autenticación, RBAC, catálogo de docentes, paginación, selección múltiple, historial, deduplicación, dashboard ni reportes Excel.
- Antes de aplicar `0003`, conviene previsualizar el DDL y confirmar que el esquema de Neon sigue en `0002`.

## 15. Verificación local de esta entrega

- Backend (2026-12-01): `npm run typecheck`, `npm test` (69/69) y `npm run build` correctos. Las evaluaciones `eval:v4` no se reejecutaron en esta sesión.
- Frontend (2026-12-01): `npm run typecheck`, `npm test` (28/28) y `npm run build` correctos; `ClasificadorPage` se genera como chunk independiente.
- Sin migraciones nuevas aplicadas y sin escrituras nuevas en Neon.

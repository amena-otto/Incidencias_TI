# Versión V4.0.0

## Evidencia verificada

| Dato | Valor |
| --- | --- |
| Constantes en código | `CLASSIFIER_VERSION = "V4.0.0"` y `DICTIONARY_VERSION = "V4.0.0-seed"` en `backend/src/classifier/v4/types.ts` |
| Commit que introdujo V4.0 | `64099ae` (`v3`) |
| Commit de respaldo elegido | `f80aadf` (`Merge pull request #4 from amena-otto/clasificador-v3`, 2026-11-28) |
| Rama local creada | `backup/v4.0` → `f80aadf` |
| Constantes en el commit posterior | `04930ce` ya declara `V4.1.0`; por eso **no** se identifica como V4.0 |

El tag `v4.0-backup-antes-simplificacion` apunta a `04930ce`, que en realidad declara V4.1.0. La evidencia del código, no el nombre del tag, determina la versión.

## Funcionalidades de V4.0

- Motor V4 explicable con diccionario dinámico de conceptos y normalización en español peruano.
- Puntuación por evidencia, alternativas por categoría y conservación del mensaje original.
- Perfil exclusivo `TI_INSTITUCIONAL`: excluye asuntos ajenos y envía casos mixtos a revisión.
- Correlación conversacional por autor, tema, ubicación, dispositivo y tiempo absoluto, con rechazo de respuestas anteriores y de acuses aislados.
- Administración de conceptos del clasificador con permiso `config:write`; V3 permanece como línea base.
- Docente editable desde catálogo, coincidencias dudosas nunca automáticas.
- Paginación 5/10/20, persistencia transaccional y deduplicación por huella.
- Catálogo de 13 categorías canónicas y reporte Excel de cuatro hojas.

## Lo que aún no existía en V4.0

- Catálogo de plantillas contextuales (`PLANTILLA_GENERICA`).
- Agrupación de mensajes fragmentados.
- Pipeline puro sin base de datos ni evaluación de sólo lectura contra el Excel institucional.
- Tabla de seis columnas con Fecha/Hora separadas y edición inline de categoría y contexto.

## Estado del respaldo

`backup/v4.0` se creó apuntando a `f80aadf` **sin modificar su contenido**. El README de ese commit contiene marcadores de conflicto de merge sin resolver; forman parte del estado histórico y se conservan tal cual.

## Pruebas

`docs/TEST-REPORT.md` en `f80aadf` documenta 61/61 pruebas de backend y 27/27 de frontend. Esa información es un registro histórico del commit: **no se reejecutaron las pruebas sobre esta rama de respaldo durante esta sesión**.

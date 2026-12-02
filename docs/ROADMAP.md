# Roadmap

El roadmap se reorganiza para reflejar el estado real de la versión candidata. Los puntos marcados como entregados están verificados con pruebas locales; los bloqueantes requieren autorización y/o entorno destino.

## Fase 0 · Base y seguridad (entregada)

1. ✅ Backend modular con configuración validada, errores consistentes, logger con redacción y health real.
2. ✅ Autenticación nominal, sesiones opacas, bcrypt, CSRF, Origin guard, RBAC, rate limiting y auditoría.
3. ✅ Migraciones Drizzle generadas y revisadas sin DDL destructivo.
4. ✅ CI con typecheck, pruebas, build y auditoría para backend y frontend.

## Fase 1 · Importación y clasificación (entregada)

5. ✅ Parser V3 de WhatsApp para Android, iOS y escritorio, con AM/PM, reloj 24 h, BOM y fechas inválidas controladas.
6. ✅ Clasificador heurístico V3 con 13 categorías canónicas, explicaciones y manejo de ambigüedad.
7. ✅ Correlación temporal de respuestas dentro de una ventana configurable; revisión humana siempre obligatoria.
8. ✅ Preview en memoria con token opaco; commit transaccional que no confía en datos del cliente.
9. ✅ Deduplicación por mensaje y por conversación.

## Fase 2 · Gestión y analítica (entregada en código)

10. ✅ Catálogo de docentes importable desde Excel, alias y coincidencias dudosas nunca automáticas.
11. ✅ Panel web con indicadores, filtros por fecha, docente, categoría, estado y tipo.
12. ✅ Gestión de incidencias: estados, responsable, solución, respuestas e historial.
13. ✅ Reporte Excel de dos hojas (`Incidencias` y `Resumen`) con tablas, barras visuales y fórmulas; sin gráficos nativos simulados.
14. ✅ Interfaz modular, categorías servidas por API y chunks separados por vista.

## Fase 3 · Lanzamiento (bloqueante)

15. ⛔ Aplicar migraciones en Neon con autorización y backup verificado.
16. ⛔ Crear administrador con credenciales inyectadas; verificar `/api/health` en entorno destino.
17. ⛔ Ejecutar flujo completo con datos sintéticos: importar → revisar → confirmar → listar → gestionar → descargar Excel.
18. ⛔ Completar validación en sala/UAT con personal institucional.
19. ✅ Push y PR #6 autorizados y CI ejecutado en GitHub Actions; merge a `main` sigue pendiente de autorización.
20. ⛔ Decidir formalmente mantener Drive deshabilitado o habilitarlo con OAuth y credenciales aprobadas.

## Fase 4 · Mejoras posteriores (fuera de esta candidata)

21. OAuth Google Drive completo con selección de carpeta y subida real; nunca simulada.
22. Store compartido para previsualizaciones y rate limiting si se escala a varias instancias.
23. Limpieza programada de sesiones expiradas.
24. CSP estricta acorde al build de producción.
25. Pruebas E2E de navegador con Playwright o Cypress.
26. Reportes programados diarios/semanales con distribución controlada.

## SmartDesk 2.0 · modernización por fases (entregada en código)

Pila de PRs #8–#12, cada fase con pruebas, comparación con línea base y documentación. Sin cambios en el clasificador.

- **Fase 1** — remitentes configurables desde settings/entorno; alias institucionales y PII fuera del código.
- **Fase 2** — migración aditiva `0005`: estudiantes, vínculos, hitos de tiempo, correcciones y trazabilidad.
- **Fase 3** — API de estudiantes, vínculos con incidencias, tipo de solicitante/origen y filtros.
- **Fase 4** — interfaz de estudiantes, badges de trazabilidad y panel de vínculos en el detalle.
- **Fase 5** — hitos de atención: inicio de atención, primera respuesta, resolución y cierre.

Estado verificado: backend **100/100** y frontend **37/37**; `eval:v4` sin cambios (P/R/F1 0.9286). Las migraciones `0003`–`0005` siguen **pendientes de aplicación autorizada** en Neon, por lo que los bloqueantes de lanzamiento (puntos 15–20) continúan vigentes.

## Decisiones de alcance

- No se migra a otra base de datos.
- No se incorpora IA de pago; la clasificación sigue siendo por reglas.
- No se usan datos reales en pruebas.
- No se ejecutan `db:push`, `DROP TABLE` ni `TRUNCATE`.
- No se declara lanzamiento final mientras existan puntos bloqueantes.

Seguimiento detallado: [RELEASE-STATUS.md](RELEASE-STATUS.md) e [TEST-REPORT.md](TEST-REPORT.md).

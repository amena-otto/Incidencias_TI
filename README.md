# TI SmartDesk — clasificador V4.1.0 (en desarrollo)

Registro, revisión y análisis de incidencias institucionales originadas en conversaciones de WhatsApp. La clasificación es **heurística, basada en palabras clave configurables y plantillas, y explicable** (motor V4.1.0): no se usa IA de pago ni se envían conversaciones a servicios externos.

> **Estado:** versión candidata con el clasificador V4.1.0 en desarrollo sobre la rama `feat/v4.1-clasificacion` (base `04930ce`; respaldos `backup/v4.0` y `backup/v4.1-base`), publicada en el PR #6. La corrección de CI está confirmada en esa rama; **no se hizo merge a `main` ni despliegue**. La migración `0003` del clasificador V4 sigue **generada pero no aplicada** y se usa el diccionario semilla en memoria. **No se declara lanzamiento final** hasta completar UAT, validar el XLSX en sala y decidir formalmente sobre OAuth/Google Drive. Esta revisión no aplicó migraciones ni hizo escrituras en Neon. Drive sigue deshabilitado.

## Capacidades

- Importación guiada de TXT de WhatsApp (Android, iOS y escritorio) o texto pegado.
- Previsualización obligatoria: total real de mensajes, candidatos, confianza, motivos de inclusión/exclusión, respuestas y posibles duplicados.
- **Clasificador V4.1.0 explicable**: clasificación por palabras clave del diccionario configurable, normalización en español peruano, alternativas y evidencia por término, contradicciones enviadas a revisión. Conserva siempre el mensaje original y no depende de frases de un mes concreto.
- **Perfil exclusivo de Incidencias TI**: exclusión de asuntos ajenos, casos mixtos enviados a revisión, marcación de entrada/salida aceptada por palabras clave y mensaje original preservado.
- **Contexto con trazabilidad**: busca soluciones o acciones técnicas concretas **sólo en los 10 minutos posteriores**; «ok», «voy» o «me acerco» nunca prueban resolución. Prioridad `SOLUCION_REAL` → `PLANTILLA_GENERICA` → `REVISION_MANUAL`; una plantilla genérica no acredita resolución.
- **Plantillas configurables**: catálogo editable desde la interfaz, guardado en `app_settings`; el origen del texto se muestra discretamente en revisión y el texto es editable antes de confirmar. Los cambios rigen sólo para próximas importaciones.
- **Administración del clasificador**: interfaz con permiso `config:write` para editar conceptos y plantillas, revisar correcciones humanas, generar sugerencias y revertir versiones. Las correcciones nunca activan reglas globales automáticamente; V3 sigue disponible como línea base mediante `classifierEngine`.
- Una sola columna editable de **Docente** desde el catálogo importado; el remitente original se conserva sólo para trazabilidad y deduplicación.
- Corrección humana de docente, categoría y contextualización antes de guardar; selección nunca automática en casos ambiguos o fuera de alcance.
- Paginación universal 5/10/20 (por defecto 10) con selección persistente, cabecera indeterminada, contadores y confirmación antes de guardar.
- Persistencia transaccional en PostgreSQL/Neon con deduplicación por huella de mensaje y de conversación; se guardan `requestType` y `categoryId`.
- Catálogo de docentes con alias, importación/exportación Excel, plantilla y previsualización con selección; coincidencias dudosas nunca automáticas.
- Catálogo único de 13 categorías canónicas, gestionable desde la interfaz; el perfil TI sólo limita qué se importa, no elimina categorías.
- Panel de indicadores con Recharts, filtros por periodo y comparación con el periodo anterior.
- Gestión de incidencias: estados, responsable, solución obligatoria para `resuelto`, respuestas e historial.
- Reporte Excel de dos hojas (`Incidencias` y `Resumen`) generado con ExcelJS, con seis columnas institucionales y fechas en formato peruano `dd/mm/yyyy`.
- Acceso nominal con RBAC (`admin`, `tecnico`, `consulta`), sesiones opacas HttpOnly, CSRF, Origin guard, rate limiting y auditoría.
- `/api/health` comprueba realmente `select 1` contra PostgreSQL y devuelve `503` si la base no responde.

## Arquitectura

```text
Incidencias_TI/
├── backend/                 # Express + TypeScript + Zod + Drizzle + ExcelJS
│   ├── src/auth/            # sesiones, contraseñas, RBAC, CSRF, auditoría
│   ├── src/classifier/      # reglas V3, ti-scope, categorías y motor V4 explicable
│   │   └── v4/              # palabras clave, plantillas, alcance, contexto de 10 min y trazabilidad
│   ├── scripts/             # evaluación sintética enero–diciembre y de noviembre.txt del clasificador
│   ├── src/config/          # variables de entorno validadas
│   ├── src/importer/        # parser V3 de WhatsApp
│   ├── src/lib/             # paginación compartida y utilidades
│   ├── src/services/        # preview, commit y configuración
│   ├── src/routes/          # API REST
│   ├── src/teachers/        # catálogo, Excel y matching
│   └── drizzle/             # migraciones generadas, sin DDL destructivo
├── frontend/                # React + TypeScript + Vite + CSS + Lucide + Recharts
│   ├── src/auth/            # sesión y permisos del cliente
│   ├── src/components/      # UI, búsqueda, selección, tablas y drawers
│   ├── src/lib/             # API, tipos y formato
│   └── src/pages/           # vistas cargadas bajo demanda
├── docs/                    # instalación, uso, API, seguridad, despliegue y pruebas
└── .github/workflows/ci.yml # typecheck, test, build y audit de ambos paquetes
```

## Requisitos

- Node.js **24.20.0** (fijado en `.nvmrc` y en `.github/workflows/ci.yml` para backend y frontend; validado con npm 12.2.0). El frontend declara `engines.node >= 24.15.0` porque las versiones instaladas de Vitest 5.1.2, jsdom 31.0.1 y undici 8.13.1 no son compatibles con Node 20; Node 24.15+ las satisface.
- Neon PostgreSQL con una cadena `DATABASE_URL` válida.
- No se requieren credenciales de Google para operar: Drive está deshabilitado.

## Inicio local

1. Copia los ejemplos de entorno:

   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env.local
   ```

2. Edita `backend/.env` y define al menos `DATABASE_URL` y `FRONTEND_ORIGIN`.

3. Instala dependencias:

   ```bash
   cd backend && npm ci
   cd ../frontend && npm ci
   ```

4. **Sólo con autorización**, aplica migraciones y seed en la base destinada:

   ```bash
   cd backend
   npm run db:migrate
   npm run db:seed
   ```

   Estos comandos escriben en PostgreSQL. No ejecutes `db:push`, `DROP TABLE` ni `TRUNCATE`.

5. **Sólo con autorización**, crea el primer administrador inyectando credenciales por entorno:

   ```bash
   ADMIN_EMAIL=admin@institucion.edu.pe \
   ADMIN_PASSWORD='contraseña-larga-y-única' \
   ADMIN_FULL_NAME='Administrador TI' \
   npm run create:admin
   ```

   No existen usuarios ni contraseñas predeterminadas.

6. Inicia los servicios en dos terminales:

   ```bash
   cd backend && npm run dev     # http://localhost:3001
   cd frontend && npm run dev    # http://localhost:5173
   ```

   En desarrollo, Vite proxya `/api` hacia `VITE_API_PROXY_TARGET` (por defecto `http://localhost:3001`). El frontend no fija `localhost` en el código: usa una URL relativa salvo que definas `VITE_API_URL` para un despliegue con dominio separado.

## Verificación

```bash
cd backend && npm run typecheck && npm test && npm run eval:v4 && npm run eval:v4 -- --noviembre && npm run build && npm audit
cd frontend && npm run typecheck && npm test -- --run && npm run build && npm audit
```

Resultados ejecutados el **2026-12-01** sobre el árbol de trabajo: backend typecheck correcto, **69/69** pruebas en 10 suites y build correcto; frontend typecheck correcto, **28/28** pruebas en 6 archivos y build correcto. La comparación local contra el Excel institucional se ejecutó el 2026-11-30 con `npm run eval:noviembre` (sólo lectura): 60 filas de referencia, 48 con texto, 46 coincidencias (95,8 % sobre filas con texto), categoría 39/46 (84,8 %), 18 soluciones reales, 4 revisiones manuales, 0 revisiones injustificadas y 0 promesas tomadas como solución. El script y el informe detallado contienen datos institucionales y **no se versionan**. Las cifras anteriores de 67/67 y 61/61 corresponden a commits de respaldo y están documentadas como históricas en el [CHANGELOG](CHANGELOG.md). El detalle técnico está en [docs/TEST-REPORT.md](docs/TEST-REPORT.md) y [docs/CLASSIFIER-V4.md](docs/CLASSIFIER-V4.md).

## Documentación

- [Changelog](CHANGELOG.md)
- [Versión V4.0](docs/VERSION-V4.0.md)
- [Versión V4.1](docs/VERSION-V4.1.md)
- [Instalación y configuración](docs/INSTALLATION.md)
- [Guía de uso](docs/USER-GUIDE.md)
- [API REST](docs/API.md)
- [Clasificador V4](docs/CLASSIFIER-V4.md)
- [Seguridad](docs/SECURITY.md)
- [Despliegue](docs/DEPLOYMENT.md)
- [Informe de pruebas](docs/TEST-REPORT.md)
- [Estado de lanzamiento · 20 puntos](docs/RELEASE-STATUS.md)
- [Guía de demostración · 5 minutos](docs/DEMO-GUIDE.md)
- [Roadmap](docs/ROADMAP.md)

## Restricciones operativas

- Migraciones `0000`, `0001` y `0002` aplicadas en Neon y seed ejecutado; el administrador fue creado por el operador. `0003_material_swordsman.sql` (tablas del clasificador V4) está generada, es aditiva y **no se aplicó** ni se hicieron nuevas escrituras en esta corrección.
- No se usan datos reales en pruebas: los fixtures son sintéticos.
- La rama `feat/v4.1-clasificacion` está publicada y asociada al PR #6; la corrección de CI se confirmó en esa rama. **No se hizo merge a `main` ni despliegue.** Los respaldos locales son `backup/v4.0` (`f80aadf`) y `backup/v4.1-base` (`04930ce`).
- No se incluyen en commits `noviembre.txt`, archivos `.env`, credenciales ni informes con datos institucionales.
- La descarga local de Excel siempre está disponible; `/api/drive/upload` responde `503` hasta que se habilite de forma explícita.

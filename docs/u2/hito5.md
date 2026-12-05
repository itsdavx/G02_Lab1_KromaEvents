# Hito 5 · Capas con repositorio

**Grupo:** G02  **Emprendimiento:** KromaEvents  **Recurso:** `agendas`

## 1. Capas de su recurso

| Capa (2.3.1) | Archivo | Qué hace | Qué NO hace |
|---|---|---|---|
| Presentación | `routes/agenda.routes.js` + `controllers/agenda.controller.js` | La ruta asocia verbo + URL con el controlador y pone `authenticateToken` en `POST`, `PATCH` y `DELETE`. El controlador solo lee `req.query`, `req.params`, `req.body` y `req.user`, llama al servicio y responde con el código HTTP (200, 201, 204); los errores van a `next(err)` | No valida reglas de negocio, no conoce Mongoose ni Prisma y no arma filtros |
| Negocio | `services/agenda.service.js` | Concentra las reglas: arma el filtro y el orden con los campos permitidos, valida `page`/`limit` (máximo 50) → 400, valida el formato del id → 400, lanza 404 si no existe, 403 si el usuario no es el autor ni ADMIN, aplica la lista blanca del `PATCH` y une las agendas con sus eventos | No hace `require` del modelo (`grep -rn 'require("../models' src/services` no devuelve nada) ni conoce `req`/`res` |
| Persistencia | `repositories/agenda.repository.js` (MongoDB) y `repositories/evento.repository.js` (PostgreSQL con Prisma) | Dentro de `src/` es el único lugar que usa el modelo `Agenda` y sus documentos: `find`, `countDocuments`, `findById`, `new Agenda()` + `validate`, `set` + `save`, `toJSON`, `deleteOne`, `deleteMany` y `aggregate`. Devuelve objetos planos en las listas, así el servicio nunca llama a un método de Mongoose; también expone `TIPOS` desde el `enum` del esquema para que el servicio no repita la lista. `evento.repository.js` lee eventos con `findUnique` y con `findMany` + `in` | No decide nada: no lanza 404/403 ni valida parámetros; solo guarda y busca |
| Datos | `models/agenda.js` + MongoDB | Esquema con validaciones (`required`, `enum`, `min`/`max`, `match`, `validator.isEmail`), actividades embebidas, virtual `horario`, `pre("validate")` y el índice `{ eventoId: 1, createdAt: -1 }` | No sabe de HTTP ni de usuarios ni de PostgreSQL |

Flujo de `PATCH /api/agendas/:id`: `agenda.routes` (`authenticateToken`) → `agendaController.update(req.user, req.params.id, req.body)` → `agendaService.update` (lista blanca, 400/404/403) → `agendaRepository.findById` y `agendaRepository.save` → `Agenda` (validaciones del esquema).

## 2. Funciones del repositorio

| Función | Llamada a Mongoose | La usa el servicio en… |
|---|---|---|
| `TIPOS` | `Agenda.schema.path("tipo").enumValues` | `buildQuery` (valida `?tipo=` con el mismo `enum` del modelo) |
| `build(data)` / `validate(agenda)` / `insert(agenda)` | `new Agenda(data)` / `agenda.validate()` / `agenda.save({ validateBeforeSave: false })` | `agendaService.create` (`POST /api/agendas`): valida una sola vez antes de consultar PostgreSQL y guarda el mismo documento sin volver a validarlo |
| `findPage({ filter, sort, skip, limit })` | `Agenda.find(filter).sort(sort).skip(skip).limit(limit)` y cada documento a objeto plano con `toJSON()` (incluye el virtual `horario`) | `agendaService.list` (`GET /api/agendas`) y `agendaService.listByEvento` (`GET /api/eventos/:id/agendas`): la misma función para las dos listas |
| `count(filter)` | `Agenda.countDocuments(filter)` | `agendaService.list`, con el mismo `filter` de `findPage` |
| `findById(id)` | `Agenda.findById(id)` (un id mal formado lanza `CastError` → 400 en `errorHandler`) | `agendaService.getById`, `update` y `remove` |
| `update(agenda, cambios)` | `agenda.set(cambios)` + `agenda.save()` (corren las validaciones y el `pre("validate")`) | `agendaService.update` (`PATCH /api/agendas/:id`), que solo le pasa los campos de la lista blanca |
| `remove(agenda)` | `agenda.deleteOne()` sobre el documento ya cargado | `agendaService.remove` (`DELETE /api/agendas/:id`) |
| `statsByEvento(eventoId)` | `Agenda.aggregate([$match, $group por tipo, $sort])` | hito 6 (`GET /api/eventos/:id/agendas`) |
| `deleteManyByEventoId(eventoId)` | `Agenda.deleteMany({ eventoId })` | hito 6 (`eventoService.remove`, borrado coherente) |

El script de datos de prueba `scripts/seed-agendas.js` usa el modelo directamente (`Agenda.deleteMany` e `insertMany`), igual que `prisma/seed.js` usa Prisma: no es parte de la API, así que no tiene sentido dejar en el repositorio funciones que borran toda la colección.

## 3. Una ventaja de las capas (2.3.2), con su código

**Mantenimiento: si `agendas` pasara de MongoDB a otra base (por ejemplo, una tabla `agendas` en PostgreSQL con Prisma), solo cambian `src/repositories/agenda.repository.js` y `src/models/agenda.js`.**

- `agenda.repository.js` mantiene los mismos nombres de funciones, pero por dentro `findPage` pasaría de `Agenda.find(filter).sort(sort).skip(skip).limit(limit)` a `prisma.agenda.findMany({ where, orderBy, skip, take })`, y `count` de `countDocuments` a `prisma.agenda.count({ where })`. Lo único que habría que traducir es el formato del filtro (`$gte` → `gte`, `$regex` → `contains` con `mode: "insensitive"`), y esa traducción también quedaría dentro del repositorio.
- `agenda.service.js` **no cambia**: sigue llamando a `agendaRepository.findPage(...)`, `count(...)`, `findById(...)` y `update(...)`, y las reglas (máximo de 50 en `limit`, `sort` permitido, 404, 403 del autor, lista blanca del `PATCH`) son las mismas.
- El servicio no llama a ningún método de un documento de Mongoose (`set`, `save`, `toJSON`…): recibe objetos planos y le pide al repositorio que aplique los cambios. `tests/agenda.detalle.test.js` lo comprueba, junto con el `grep` de la tarea.
- `agenda.controller.js` y `agenda.routes.js` **no cambian**: el cliente sigue recibiendo `{ data, total, page, limit, pages }` y los mismos códigos HTTP.
- Las pruebas lo demuestran: `tests/agenda.lista.test.js` y `tests/agenda.detalle.test.js` prueban el servicio reemplazando el repositorio con `mock.method(agendaRepository, ...)`, sin levantar MongoDB. Si cambiara la base, esas pruebas del servicio seguirían pasando sin tocarlas.

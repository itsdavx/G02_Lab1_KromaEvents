# Hito 4 · CRUD, filtros, orden, paginación e índices

**Grupo:** G02  **Emprendimiento:** KromaEvents  **Colección (hito 3):** `agendas`

## 1. Endpoints

| Verbo | Ruta | Protegida | Respuestas |
|---|---|---|---|
| GET | `/api/agendas` | No | 200 · 400 |
| GET | `/api/agendas/:id` | No | 200 · 400 · 404 |
| POST | `/api/agendas` | No (el hito 6 agrega el token) | 201 · 400 |
| PATCH | `/api/agendas/:id` | Sí (JWT, autor o ADMIN) | 200 · 400 · 401 · 403 · 404 |
| DELETE | `/api/agendas/:id` | Sí (JWT, autor o ADMIN) | 204 · 400 · 401 · 403 · 404 |

`GET /:id` responde 400 si el id no es un ObjectId válido: Mongoose lanza `CastError` al convertir el id, antes de enviar la consulta, y el `errorHandler` de la Unidad 2 (hito 3) ya lo traduce a 400; no se repite esa validación en el servicio. Si el id es válido pero no existe → 404. `DELETE /:id` borra el mismo documento que cargó para revisar el autor (`deleteOne()`), sin buscarlo otra vez. `PATCH /:id` busca con `findById` y el repositorio aplica solo los campos de la lista blanca con `set()` y guarda con `save()` (`agendaRepository.update`), así corren las validaciones del esquema, el `pre("validate")` y se actualiza `updatedAt`.

## 2. Parámetros de la lista

| Parámetro | Ejemplo | Filtro de MongoDB que arma el servicio |
|---|---|---|
| `eventoId` (igualdad) | `?eventoId=13` | `{ eventoId: 13 }` |
| `tipo` (igualdad) | `?tipo=taller` | `{ tipo: "taller" }`; los valores válidos salen del `enum` del esquema (`agendaRepository.TIPOS`), no se repiten en el servicio |
| `etiqueta` (igualdad en arreglo) | `?etiqueta=jazz` | `{ etiquetas: "jazz" }` (en minúsculas, como las guarda el `pre("validate")`) |
| `edadMin`, `edadMax` (rango) | `?edadMin=12&edadMax=16` | `{ edadMinima: { $gte: 12, $lte: 16 } }` |
| `q` (texto) | `?q=jazz` | `{ titulo: { $regex: "jazz", $options: "i" } }` (el texto se escapa) |
| `sort` | `?sort=-createdAt` | campos permitidos: `createdAt`, `titulo`, `edadMinima`, `eventoId`; por defecto `-createdAt` |
| `page`, `limit` | `?page=2&limit=10` | `skip((page-1)*limit).limit(limit)`; máximo de `limit`: **50** (por defecto 10) |

Respuesta: `{ data, total, page, limit, pages }`. `total` sale de `countDocuments(filter)` con el mismo `filter` de `find`, y `pages = Math.ceil(total / limit)`. Cada agenda de `data` trae su `evento` de PostgreSQL, leído con una sola consulta `where: { id: { in: ids } }`.

Errores 400: `page` o `limit` que no son enteros positivos, `limit > 50`, `sort` con un campo no permitido, `tipo` fuera del enum, `etiqueta` vacía, `eventoId` no numérico, `edadMin`/`edadMax` fuera de 0–21 o `edadMin > edadMax`, y `q` de menos de 2 caracteres.

A diferencia de las listas de la Unidad 1 (`/api/admin/reservas`, `/api/eventos/buscar`, `/api/eventos/:id/resenas`, que con `toInt` cambian en silencio un `page` o `limit` inválido por el valor por defecto), aquí se responde 400, como pide el hito 4: el cliente se entera de que pidió algo que no existe.

Campos que se pueden cambiar con `PATCH` (lista blanca): `titulo`, `tipo`, `edadMinima`, `contacto`, `actividades`, `etiquetas`. Los demás (`eventoId`, `creadoPor`, `_id`, `createdAt`) se ignoran; si no llega ningún campo editable → 400, y si un valor rompe una validación del esquema → 400 con un mensaje por campo.

## 3. Índice

Consulta más frecuente del workload (hito 2): **M1 · ver las agendas de un evento en su página de detalle, las más recientes primero** (~2 000 lecturas por día, picos de 300 por hora). Es la consulta de `GET /api/agendas?eventoId=13&sort=-createdAt` y de `GET /api/eventos/:id/agendas`.

```js
// src/models/agenda.js
agendaSchema.index({ eventoId: 1, createdAt: -1 });
```

El primer campo (`eventoId`) es el de igualdad y el segundo (`createdAt`, descendente) es el del orden, así MongoDB encuentra las agendas del evento y ya las recorre ordenadas, sin una etapa `SORT` en memoria.

Un evento tiene una o varias agendas (una por día, escenario o bloque; `docs/u2/hito2.md`), por eso el índice no es único.

Datos de prueba: `npm run db:seed` (PostgreSQL) y `npm run db:seed:mongo` (200 agendas en la base `kromaevents` de la app, 50 por cada uno de los 4 eventos que devuelve `eventoService.list()`). El playground `docs/u2/grupo02.mongodb.js` del hito 2 trabaja aparte, en la base `kromaevents_lab`, y no se usa en la API.

## 4. explain

El id 13 es la «Noche de Jazz KromaEvents» en nuestra base (cambia con cada `npm run db:seed`).

```js
db.agendas.find({ eventoId: 13 }).sort({ createdAt: -1 }).explain("executionStats")
```

`winningPlan` con el índice:

```
{
  stage: 'FETCH',
  inputStage: {
    stage: 'IXSCAN',
    keyPattern: { eventoId: 1, createdAt: -1 },
    indexName: 'eventoId_1_createdAt_-1',
    direction: 'forward',
    indexBounds: { eventoId: [ '[13, 13]' ], createdAt: [ '[MaxKey, MinKey]' ] }
  }
}
nReturned: 50 · totalKeysExamined: 50 · totalDocsExamined: 50 · executionTimeMillis: 0
```

- Etapa ganadora: **`IXSCAN`** (sin `SORT`: el índice ya entrega el orden)
- `totalDocsExamined`: **50**  ·  `nReturned`: **50**

Comparación sin el índice (`.hint({ $natural: 1 })`): `SORT ← COLLSCAN`, `totalDocsExamined: 200` para devolver los mismos 50 documentos.

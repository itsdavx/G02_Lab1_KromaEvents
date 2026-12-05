# Hito 4 · CRUD, filtros, orden, paginación e índices

**Grupo:** G02  **Emprendimiento:** KromaEvents  **Colección (hito 3):** `agendas`

## 1. Endpoints

| Verbo | Ruta | Protegida | Respuestas |
|---|---|---|---|
| GET | `/api/agendas` | No | 200 · 400 |
| GET | `/api/agendas/:id` | No | 200 · 400 · 404 |
| POST | `/api/agendas` | | 201 · 400 |
| PATCH | `/api/agendas/:id` | | 200 · 400 · 404 |
| DELETE | `/api/agendas/:id` | | |

## 2. Parámetros de la lista

| Parámetro | Ejemplo | Filtro de MongoDB que arma el servicio |
|---|---|---|
| (igualdad) | `?____=` | `{ ____: valor }` |
| (rango o texto) | `?____=` | `{ ____: { $gte: ... } }` o `{ ____: { $regex: ..., $options: "i" } }` |
| `sort` | `?sort=-____` | campos permitidos: ____ |
| `page`, `limit` | `?page=2&limit=10` | `skip((page-1)*limit).limit(limit)`; máximo de `limit`: ____ |

Campos que se pueden cambiar con `PATCH` (lista blanca): ____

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

# Hito 6 · API con PostgreSQL y MongoDB juntos

**Grupo:** G02  **Emprendimiento:** KromaEvents

## 1. Qué va a cada base

| Dato | Base | Por qué |
|---|---|---|
| Eventos (fecha, lugar, capacidad, `cupos_disponibles`, precio), usuarios, clientes, reservas, historial, reseñas y categorías | PostgreSQL | Tienen relaciones con FK y escrituras que no pueden quedar a medias: reservar descuenta cupos y crea la reserva en una sola `$transaction`. La FK `reservas.evento_id` con `Restrict` impide borrar un evento con reservas |
| Agendas de cada evento (`actividades[]` embebidas, horario, edad mínima, contacto, etiquetas) | MongoDB | Cada tipo de evento trae una agenda con forma distinta, se lee completa en una sola consulta y casi nunca cambia (≈1 000 lecturas por cada escritura, hito 2) |

Referencia entre bases: cada documento de MongoDB guarda `eventoId` (id de la tabla `eventos` de PostgreSQL). Un evento tiene una o varias agendas (N:1, una por día, escenario o bloque; ver `hito2.md`). No hay FK entre las dos bases, así que la mantiene el servicio. El usuario sale de `req.user.id` (token JWT) y se guarda en `creadoPor`; si el body manda `creadoPor`, se descarta.

## 2. Endpoints que usan las dos bases

| Endpoint | Lee de PostgreSQL | Lee/escribe en MongoDB | Consultas en total (con 50 documentos) |
|---|---|---|---|
| `POST /api/agendas` (JWT) | ¿existe el **evento**? `findUnique({ where: { id } })` → 404 «Evento no encontrado», el mismo mensaje del resto de la API | arma el documento (`build`), lo valida **una sola vez** (`validate`, sin consulta) y lo guarda con `save({ validateBeforeSave: false })` y `creadoPor = req.user.id` | **2**: 1 en PostgreSQL + 1 `insert` en MongoDB (si el documento es inválido: 0, responde 400 antes) |
| `GET /api/eventos/:id/agendas?page=&limit=&sort=` | el **evento** por id (`parseId` → 400; 404 si no existe) | `aggregate` (`$match` por `eventoId` + `$group` por `tipo`: agendas, actividades y promedio de edad mínima) + una página con el mismo `findPage` y `buildQuery` de `GET /api/agendas`, en paralelo. El `total` sale del `aggregate`, sin `countDocuments` | **3**, sin importar cuántas agendas tenga: 1 PostgreSQL + 1 `aggregate` + 1 `find` |
| `GET /api/agendas?limit=50` | los **eventos** de la página con una sola consulta `findMany({ where: { id: { in: ids } } })` | lista con `find(filter).sort().skip().limit()` y `countDocuments(filter)`, en paralelo | **3**: `find` + `countDocuments` + 1 `IN`. Con N+1 serían 52 (una consulta a PostgreSQL por cada agenda) |
| `DELETE /api/eventos/:id` (ADMIN) | borra el evento (`deleteMany`); 404 si no existe, 409 si tiene reservas | `deleteMany({ eventoId })` de sus agendas, **después** de PostgreSQL | **2**: 1 PostgreSQL + 1 MongoDB (si PostgreSQL responde 404 o 409: 1, MongoDB no se toca) |

Código: `src/services/agenda.service.js` (`create`, `list` → `unirEventos`, `listByEvento`) y `src/services/evento.service.js` (`remove`). Ninguno toca un modelo: usan `repositories/agenda.repository.js` y `repositories/evento.repository.js`.

Responde con la misma forma paginada que su endpoint hermano `GET /api/eventos/:id/resenas` (`total`, `page`, `limit`, `pages`, `data`), más el evento y el resumen. Ejemplo de `GET /api/eventos/148/agendas?limit=3` (el id de la «Noche de Jazz KromaEvents» cambia con cada `npm run db:seed`):

```json
{
  "evento": { "id": 148, "nombre": "Noche de Jazz KromaEvents", "fecha": "2026-10-17T00:00:00.000Z", "lugar": "Teatro Sucre, Quito", "cuposDisponibles": 77 },
  "resumen": {
    "totalAgendas": 50,
    "totalActividades": 150,
    "porTipo": [
      { "tipo": "concierto", "agendas": 13, "actividades": 39, "edadMinimaPromedio": 0 },
      { "tipo": "conferencia", "agendas": 12, "actividades": 36, "edadMinimaPromedio": 18 },
      { "tipo": "feria", "agendas": 12, "actividades": 36, "edadMinimaPromedio": 16 },
      { "tipo": "taller", "agendas": 13, "actividades": 39, "edadMinimaPromedio": 12 }
    ]
  },
  "total": 50,
  "page": 1,
  "limit": 3,
  "pages": 17,
  "data": [ "… 3 agendas, las más recientes primero …" ]
}
```

El id de la ruta se convierte con `src/utils/parseId.js`, la misma función que ahora comparten los controladores de eventos, reseñas, reservas, categorías y agendas (antes cada uno tenía su propia copia).

## 3. Borrado entre bases

Al borrar un **evento** de PostgreSQL, sus documentos de MongoDB **se borran después**. Si el evento tiene reservas, PostgreSQL **rechaza el borrado con 409** y las agendas no se tocan.

Orden de las operaciones (`eventoService.remove`):
1. `prisma.evento.deleteMany({ where: { id } })` en PostgreSQL: es la base que puede rechazar (FK `reservas.evento_id` con `Restrict` → P2003 → **409**; `count === 0` → **404**). Las reseñas se borran solas por su `onDelete: Cascade`.
2. Solo si el paso 1 borró el evento: `agendaRepository.deleteManyByEventoId(id)` → `Agenda.deleteMany({ eventoId })` en MongoDB. Responde **204**.

Al crear se sigue la misma regla, al revés: primero se valida todo lo que se puede sin escribir (esquema de Mongoose → 400, evento en PostgreSQL → 404) y la escritura en MongoDB va al final.

La colección `postman/G02_LabU2_Parte2.postman_collection.json` lo comprueba: 26 · borrar un evento con reservas → 409; 27 · sus agendas siguen ahí; 28 · borrar el evento temporal → 204; 29 · `GET /api/agendas?eventoId=…` → `total: 0`, sin huérfanos; 30 · la otra agenda → 404.

## 4. Sin transacción

No hay transacción entre PostgreSQL y MongoDB: si una escritura sale bien y la otra falla, la primera no se deshace.

- **Borrar evento:** si PostgreSQL borra el evento y luego MongoDB falla (contenedor caído, red), quedan agendas huérfanas con un `eventoId` que ya no existe. Por eso PostgreSQL va primero: si falla él (409, 404 o caída), MongoDB nunca se toca y no se pierde nada. El caso al revés (borrar primero las agendas y que luego PostgreSQL rechace con 409) dejaría un evento con reservas pero sin su agenda, que es peor porque no se puede recuperar.
- **Cómo se detecta:** el error de MongoDB llega a `errorHandler`, que responde 500 y lo registra en consola; además, cualquier agenda huérfana se encuentra comparando los `eventoId` de MongoDB con los ids de PostgreSQL: `db.agendas.distinct("eventoId")` contra `prisma.evento.findMany({ where: { id: { in: ids } } })`, y los que falten son huérfanos.
- **Cómo se corrige:** la operación es idempotente: `deleteMany({ eventoId })` se puede repetir sin efectos extra, así que basta con volver a ejecutarla para ese `eventoId` (a mano o con un script de limpieza). Mientras tanto, los endpoints no muestran esas agendas como válidas: `GET /api/eventos/:id/agendas` responde 404 porque el evento ya no existe, y en `GET /api/agendas` llegan con `evento: null`.
- **Crear agenda:** si el evento existe al validarlo pero se borra justo antes del `insert`, la agenda queda huérfana; se detecta y se corrige igual que arriba.

Evidencia: `docs/u2/postman-parte2-corridas.txt` (dos corridas seguidas con `postman collection run`, 30 peticiones y 46 aserciones cada una, 0 fallos; en local la API corrió en el puerto 3100).

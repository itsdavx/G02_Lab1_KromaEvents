# Workload y ER híbrido · KromaEvents

**Grupo:** G02  **Emprendimiento:** KromaEvents (catálogo de eventos y reserva de cupos)
**Bases:** PostgreSQL 17 con Prisma (datos relacionales y transaccionales) + MongoDB con Mongoose (agendas de eventos; contenedor `mongo` en local o MongoDB Atlas con la `MONGODB_URI` de `.env`)

> Las frecuencias son estimaciones para un emprendimiento con ~10 eventos activos al mes y ~2 000 visitas diarias, coherentes con las del hito 2. La columna **Código** dice si la operación ya existe en la API (Hecho) o todavía no (Pendiente).

## 1. Workload completo

### 1.1 PostgreSQL (Prisma)

| # | Actor | Operación (endpoint) | L/E | Frecuencia | Tablas / datos | Índice que la sostiene | Código |
|---|---|---|---|---|---|---|---|
| P1 | Visitante | Listar eventos (`GET /api/eventos`) | L | ~3 000/día | `eventos` | PK `id` (tabla pequeña) | Hecho |
| P2 | Visitante | Buscar por texto, categoría y precio, con orden y paginación (`GET /api/eventos/buscar`) | L | ~800/día | `eventos`, `_CategoriaToEvento`, `categorias` | `eventos_nombre_key`, `_CategoriaToEvento_B_index`, `categorias_nombre_key` | Hecho |
| P3 | Visitante | Ver el detalle de un evento: fecha, lugar, precio, cupos (`GET /api/eventos/:id`) | L | ~2 000/día (picos de 300/h antes de un concierto) | `eventos` | PK `id` | Hecho |
| P4 | Visitante | Ver las reseñas de un evento (`GET /api/eventos/:id/resenas`) | L | ~1 500/día | `resenas` + `users.name` | `resenas(evento_id, created_at)` | Hecho |
| P5 | Cliente | Registrarse (`POST /api/auth/register`) | E | ~30/día | `users`, `clientes` | `users_email_key`, `clientes_correo_key` | Hecho |
| P6 | Cliente | Iniciar sesión (`POST /api/auth/login`) | L + E | ~400/día | `users` (lee hash, actualiza `last_login_at`) | `users_email_key` | Hecho |
| P7 | Cliente | **Reservar cupos** en uno o varios eventos (`POST /api/reservas`) | E (transacción) | ~150/día; picos de 60/h al abrir la venta | `eventos.cupos_disponibles` (update condicional), `reservas`, `reserva_historial` | PK `eventos.id` | Hecho |
| P8 | Cliente | Ver mis reservas con su evento (`GET /api/reservas`) | L | ~300/día | `reservas` + `eventos` | `reservas(cliente_id)` | Hecho |
| P9 | Cliente | Cancelar una reserva y devolver cupos (`PATCH /api/reservas/:id/cancelar`) | E (transacción) | ~15/día | `reservas`, `eventos`, `reserva_historial` | PK `reservas.id` | Hecho |
| P10 | Cliente | Ver el historial de estados de su reserva (`GET /api/reservas/:id/historial`) | L | ~30/día | `reserva_historial` + `users.name` | `reserva_historial(reserva_id)` | Hecho |
| P11 | Cliente | Publicar una reseña (`POST /api/eventos/:id/resenas`) | E | ~40/día (después de cada evento) | `resenas` | `resenas(user_id, evento_id)` único | Hecho |
| P12 | Organizador | Listar reservas con filtros y paginación (`GET /api/admin/reservas`) | L | ~50/día | `reservas` + `clientes` + `eventos` | `reservas(estado, fecha_reserva)`, `reservas(evento_id, estado)` | Hecho |
| P13 | Organizador | Cambiar el estado de una reserva, p. ej. ASISTIDA en la puerta (`PATCH /api/admin/reservas/:id/estado`) | E (transacción) | ~100/día el día del evento | `reservas`, `reserva_historial` | PK `reservas.id` | Hecho |
| P14 | Organizador | Reportes: top eventos y estadísticas por estado (`GET /api/admin/reportes/top-eventos`, `/estadisticas`) | L (agregación) | ~10/día | `reservas` (`groupBy`) + `eventos` | `reservas(estado, fecha_reserva)` | Hecho |
| P15 | Organizador | Crear, editar o borrar un evento y asignarle categorías | E | 2–5/semana | `eventos`, `_CategoriaToEvento` | PK, `eventos_nombre_key` | Hecho |

### 1.2 MongoDB (Mongoose)

| # | Actor | Operación | L/E | Frecuencia | Colección / datos | Índice | Código |
|---|---|---|---|---|---|---|---|
| M1 | Visitante | Ver las agendas completas de un evento (actividades, horario, edad mínima) | L | ~2 000/día (picos de 300/h) | `agendas` por `eventoId`, las más recientes primero | `{ eventoId: 1, createdAt: -1 }` compuesto (hito 4) | Hecho (`GET /api/agendas?eventoId=`) |
| M2 | Visitante | Ver el nombre del ponente de cada actividad | L | junto con M1 | `agendas` + `ponentes` con `$lookup` | PK `ponentes._id` | Pendiente (solo en el playground) |
| M3 | Visitante | Buscar agendas por etiqueta o tipo ("jazz", "taller") (`GET /api/agendas?etiqueta=jazz&tipo=taller`) | L | ~500/día | `agendas.etiquetas`, `agendas.tipo` | `{ etiquetas: 1 }` multikey y `{ tipo: 1 }` (recomendados; no creados: ~500/día sobre una colección pequeña) | Hecho |
| M4 | Organizador | Crear una agenda de un evento (`POST /api/agendas`, con token; valida el evento en PostgreSQL) | E | 2–5/semana | documento completo con `actividades[]` embebidas y `creadoPor` del JWT | — | Hecho |
| M5 | Organizador | Cambiar la hora o el título de una actividad (`PATCH /api/agendas/:id` con `actividades`) | E | 5–10/semana | `agendas.actividades` (`findById` + `save()`: reemplaza el arreglo y vuelve a ordenar por hora con el `pre("validate")`) | PK `_id` | Hecho |
| M6 | Organizador | Registrar o actualizar un ponente | E | 1–3/semana | `ponentes` | PK `_id` | Pendiente |

### 1.3 Operaciones que cruzan las dos bases

| # | Operación | Cómo se resuelve | Riesgo |
|---|---|---|---|
| X1 | Página de detalle del evento = P3 + P4 + M1 | La API hace la consulta a PostgreSQL por `id` y la de MongoDB por `eventoId` (una o varias agendas), y une los resultados en el servicio (no hay *join* entre bases). | Si una de las dos bases falla, la página debe mostrar lo que sí llegó. |
| X2 | Crear agenda (M4) | `eventoId` debe existir en `eventos`. | Ninguna base lo garantiza: no hay FK entre bases. **Resuelto (hito 6):** `agendaService.create` valida el documento, busca el evento en PostgreSQL (404 si no existe) y recién entonces escribe en MongoDB. |
| X3 | Borrar evento (P15) | PostgreSQL bloquea el borrado si tiene reservas (`Restrict`), pero no sabe que existe una agenda. | **Resuelto (hito 6):** `eventoService.remove` borra primero en PostgreSQL (409 si tiene reservas, 404 si no existe) y después `deleteMany({ eventoId })` de sus agendas, así no quedan huérfanas. |

### 1.4 Resumen

| Base | Lecturas/día | Escrituras/día | Relación L:E | Lo crítico |
|---|---|---|---|---|
| PostgreSQL | ~8 100 | ~740 (400 son el `last_login_at` del login) | ~11:1 | Las escrituras de P7, P9 y P13 son pocas pero **no pueden fallar a medias**: descontar cupos y crear la reserva va en una sola `$transaction`, y el `updateMany` con `cuposDisponibles >= cantidad` evita vender el mismo cupo dos veces. |
| MongoDB | ~2 500 | ~2 (10–18 por semana) | ~1 000:1 | Casi todo es lectura de las agendas completas de un evento por `eventoId`: conviene embeber las actividades para responder en **una sola consulta** y crear el índice compuesto `{ eventoId: 1, createdAt: -1 }` (un evento puede tener varias agendas, así que no es único). |

**Conclusión:** cada base recibe el tipo de carga para el que es buena. PostgreSQL se queda con lo que necesita relaciones con FK y transacciones ACID (usuarios, reservas, cupos, reseñas). MongoDB se queda con la agenda, que tiene forma distinta según el tipo de evento, se lee completa y casi nunca cambia. La única unión entre ambas es `agendas.eventoId → eventos.id`, que la aplicación tiene que cuidar (X2 y X3).

## 2. ER híbrido

Línea continua: relación dentro de la misma base (FK en PostgreSQL o referencia en MongoDB). **Línea punteada: referencia entre bases**, que no tiene FK y la mantiene la aplicación.

```mermaid
%%{init: {"theme": "base", "themeVariables": {"background": "#ffffff", "primaryTextColor": "#1f2328", "lineColor": "#57606a", "edgeLabelBackground": "#ffffff", "clusterBkg": "#ffffff"}}}%%
flowchart TB
    subgraph FONDO[" "]
    direction LR
    subgraph PG["PostgreSQL · Prisma (relacional, ACID)"]
        users["<b>users</b><br>PK id<br>UK email<br>password (hash bcrypt)<br>name<br>role: USER / ADMIN<br>created_at · last_login_at"]
        clientes["<b>clientes</b><br>PK id<br>nombres<br>UK correo<br>telefono?<br>FK,UK user_id<br>created_at"]
        eventos["<b>eventos</b><br>PK id<br>UK nombre<br>fecha · lugar<br>capacidad<br>cupos_disponibles<br>precio Decimal(10,2)<br>created_at"]
        reservas["<b>reservas</b><br>PK id<br>FK cliente_id<br>FK evento_id<br>cantidad<br>precio_unitario · total<br>estado: PENDIENTE / CONFIRMADA / ASISTIDA / CANCELADA<br>fecha_reserva"]
        historial["<b>reserva_historial</b><br>PK id<br>FK reserva_id<br>FK cambiado_por_id<br>estado_anterior · estado_nuevo<br>nota? · created_at"]
        resenas["<b>resenas</b><br>PK id<br>FK user_id · FK evento_id<br>UK (user_id, evento_id)<br>calificacion · comentario?<br>created_at"]
        categorias["<b>categorias</b><br>PK id<br>UK nombre"]
        catev["<b>_CategoriaToEvento</b><br>FK A → categorias<br>FK B → eventos"]
    end

    subgraph MG["MongoDB · Mongoose (documental)"]
        agendas["<b>agendas</b><br>PK _id ObjectId<br>eventoId (int) → eventos.id · N:1, sin FK<br>titulo · tipo (enum)<br>edadMinima 0–21<br>contacto (correo)<br><i>actividades[] EMBEBIDO</i><br>  hora HH:MM · titulo · ponenteId<br>etiquetas[]<br>createdAt · updatedAt"]
        ponentes["<b>ponentes</b><br>PK _id ObjectId<br>nombre<br>especialidad<br>redes[]"]
    end
    end

    users ---|"1:1 · Cascade"| clientes
    clientes ---|"1:N · Restrict"| reservas
    eventos ---|"1:N · Restrict"| reservas
    reservas ---|"1:N · Cascade"| historial
    users ---|"1:N · cambia estado"| historial
    users ---|"1:N · Cascade"| resenas
    eventos ---|"1:N · Cascade"| resenas
    categorias ---|"1:N"| catev
    eventos ---|"1:N"| catev

    agendas ---|"N:M · actividades[].ponenteId"| ponentes

    agendas -.-> eventos

    classDef pg fill:#e8f0fb,stroke:#336791,color:#1b2a3a
    classDef mongo fill:#e9f6ec,stroke:#47a248,color:#1c2e1f
    class users,clientes,eventos,reservas,historial,resenas,categorias,catev pg
    class agendas,ponentes mongo
    style PG fill:#f6f9fd,stroke:#336791,stroke-width:2px
    style MG fill:#f5fbf6,stroke:#47a248,stroke-width:2px
    style FONDO fill:#ffffff,stroke:#d0d7de,stroke-width:1px
    linkStyle 10 stroke:#d9480f,stroke-width:2px,stroke-dasharray:6 4
```

| Relación | Bases | Tipo | Quién garantiza la integridad |
|---|---|---|---|
| users → clientes, reservas, reseñas, historial; eventos → reservas, reseñas; categorías ↔ eventos | PostgreSQL | FK con `onDelete` | PostgreSQL |
| agendas → actividades | MongoDB | Embebido | El propio documento |
| actividades ↔ ponentes | MongoDB | Referencia por `ObjectId` | La aplicación (`$lookup` al leer) |
| **agendas → eventos** | **MongoDB → PostgreSQL** | **Referencia por id, sin FK (punteada)** | **La aplicación** (X2 y X3, resueltos en el hito 6) |

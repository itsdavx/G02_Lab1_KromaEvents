# Taller U2 · Tarjeta B · explain del `$match`

**Grupo:** G02  **Emprendimiento:** KromaEvents  **Colección:** `agendas`  **Índice:** `{ eventoId: 1, createdAt: -1 }`

Datos: `npm run db:seed` y `npm run db:seed:mongo` (200 agendas, 50 por cada uno de los 4 eventos). El id 1 es uno de esos eventos y el rango es el día en que se cargó el seed; los dos cambian en cada base.

## 1. Resumen de un evento

El `$match` de `GET /api/eventos/:id/agendas/resumen?from&to` (`src/repositories/estadistica.repository.js`):

```js
db.agendas.explain("executionStats").aggregate([
  { $match: { eventoId: 1, createdAt: { $gte: ISODate("2026-12-15"), $lt: ISODate("2026-12-16") } } },
  // … $facet
]);
```

`winningPlan`:

```
{
  stage: 'FETCH',
  inputStage: {
    stage: 'IXSCAN',
    keyPattern: { eventoId: 1, createdAt: -1 },
    indexName: 'eventoId_1_createdAt_-1',
    direction: 'forward',
    indexBounds: {
      eventoId: [ '[1, 1]' ],
      createdAt: [ '(new Date(1797379200000), new Date(1797292800000)]' ]
    }
  }
}
```

| Plan | Etapa | Claves leídas | Documentos leídos | Devueltos |
|---|---|---|---|---|
| Con el índice | `FETCH ← IXSCAN` | 50 | 50 | 50 |
| Sin el índice (`hint({ $natural: 1 })`) | `COLLSCAN` | 0 | 200 | 50 |

Con el índice MongoDB lee solo las 50 agendas que va a resumir; sin él revisa las 200 de la colección. Primero va `eventoId` (igualdad) y después `createdAt` (rango): los dos filtros quedan en `indexBounds`, así que no se lee ninguna clave de más.

El `$match` va antes del `$facet`. El pipeline completo se ejecuta como `$cursor` (el `$match`, con `IXSCAN`) → `$facet`. Las etapas dentro de `$facet` ya no pueden usar índices.

## 2. Estadísticas por mes

- **Con `eventoId`:** es el mismo filtro (igualdad + rango) y usa el mismo índice.
- **Sin `eventoId`:** `COLLSCAN`, 200 documentos leídos. El índice empieza por `eventoId`, así que no sirve para filtrar solo por `createdAt`. Con 200 agendas no importa; si la colección crece, haría falta `agendaSchema.index({ createdAt: 1 })`. No se agrega aquí porque `models/agenda.js` es compartido y se cambia en la fase 1.

## 3. Reto `?groupBy=week`

`$isoWeek` numera las semanas de lunes a domingo, y la semana 1 es la que contiene el 4 de enero. Por eso el año ISO no coincide con el del calendario: el 1 de enero de 2027 es viernes y pertenece a la semana 53 de 2026.

Si el `$match` usara del 1 de enero al 31 de diciembre, los días de los bordes se sumarían en una semana que no es la suya. El servicio calcula el lunes de la semana 1 de cada año (`inicioAnioIso`) y filtra de lunes a lunes: 2026 va del 29/12/2025 al 03/01/2027 y tiene 53 semanas; 2025 tiene 52.

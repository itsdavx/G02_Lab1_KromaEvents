const Agenda = require("../models/agenda");

// Taller U2 · Tarjeta B · REPOSITORIO de estadísticas sobre agendas (MongoDB)
// Todo se calcula dentro de MongoDB con aggregate; aquí nunca se traen las agendas para contarlas en JavaScript.
// aggregate NO convierte tipos (find sí): eventoId debe llegar como Number y desde/hasta como Date.

// Límite inferior de cada rango de edad; el último valor cierra el rango final y no se incluye (edadMinima llega a 21)
const LIMITES_EDAD = [0, 1, 12, 16, 18, 22];

// $match común: eventoId (igualdad) + createdAt (rango) es el orden del índice { eventoId: 1, createdAt: -1 }
// hasta no se incluye. Solo se agregan los filtros recibidos: un undefined en aggregate se compararía como null
const matchAgendas = ({ eventoId, desde, hasta }) => {
  const match = {};
  if (eventoId !== undefined) match.eventoId = eventoId;
  if (desde || hasta) match.createdAt = { ...(desde && { $gte: desde }), ...(hasta && { $lt: hasta }) };
  return match;
};

// GET /api/eventos/:id/agendas/resumen · un solo viaje a la base para los 4 resúmenes
const resumenPorEvento = async (filtro) => {
  const [resumen] = await Agenda.aggregate([
    { $match: matchAgendas(filtro) }, // antes del $facet: dentro ya no se puede usar el índice
    {
      $facet: {
        general: [
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              edadMinimaPromedio: { $avg: "$edadMinima" },
              ultimaAgendaEn: { $max: "$createdAt" },
            },
          },
        ],
        // $bucket falla si un valor no cae en ningún rango: sin edadMinima cuenta como 0, el valor por defecto del modelo
        distribucionEdad: [
          { $bucket: { groupBy: { $ifNull: ["$edadMinima", 0] }, boundaries: LIMITES_EDAD, output: { total: { $sum: 1 } } } },
        ],
        porTipo: [{ $group: { _id: "$tipo", total: { $sum: 1 } } }, { $sort: { total: -1, _id: 1 } }],
        topEtiquetas: [
          { $unwind: "$etiquetas" }, // una fila por cada etiqueta de cada agenda
          { $group: { _id: "$etiquetas", total: { $sum: 1 } } },
          { $sort: { total: -1, _id: 1 } }, // _id desempata: el top 3 no cambia entre peticiones
          { $limit: 3 },
        ],
      },
    },
  ]);
  return resumen;
};

const OPERADOR_PERIODO = { month: "$month", week: "$isoWeek" };

// GET /api/agendas/estadisticas/mensual · total y promedio por mes (1–12) o por semana ISO (1–53)
const porPeriodo = ({ groupBy, ...filtro }) =>
  Agenda.aggregate([
    { $match: matchAgendas(filtro) },
    {
      $group: {
        _id: { [OPERADOR_PERIODO[groupBy]]: "$createdAt" },
        total: { $sum: 1 },
        edadMinimaPromedio: { $avg: "$edadMinima" },
      },
    },
    { $sort: { _id: 1 } },
  ]);

module.exports = { LIMITES_EDAD, resumenPorEvento, porPeriodo };

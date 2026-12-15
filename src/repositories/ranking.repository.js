const Agenda = require("../models/agenda");

// Taller U2 · Tarjeta C · REPOSITORIO del ranking y de «mis agendas» (MongoDB)

// GET /api/eventos/ranking · promedio de edadMinima por evento, calculado dentro de MongoDB
const promediosPorEvento = (minReviews) =>
  Agenda.aggregate([
    { $group: { _id: "$eventoId", average: { $avg: "$edadMinima" }, total: { $sum: 1 } } },
    { $match: { total: { $gte: minReviews } } },
    { $sort: { average: -1, total: -1, _id: 1 } }, // _id desempata: el orden no cambia entre peticiones
  ]);

// GET /api/me/agendas · la proyección deja fuera las respuestas y las marcas de «útil»
const findPageByAutor = async (userId, { skip, limit }) => {
  const agendas = await Agenda.find({ creadoPor: userId }, { respuestas: 0, utilPor: 0, contadorUtil: 0 })
    .sort({ createdAt: -1, _id: -1 })
    .skip(skip)
    .limit(limit);
  // El virtual totalUtil saldría en 0 porque utilPor no se leyó: se quita de la respuesta
  return agendas.map((agenda) => {
    const { totalUtil, ...resto } = agenda.toJSON();
    return resto;
  });
};

const countByAutor = (userId) => Agenda.countDocuments({ creadoPor: userId });

module.exports = { promediosPorEvento, findPageByAutor, countByAutor };

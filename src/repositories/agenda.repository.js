const Agenda = require("../models/agenda");

const TIPOS = Agenda.schema.path("tipo").enumValues;

const create = (data) => Agenda.create(data);

const findPage = async ({ filter, sort, skip, limit }) => {
  const agendas = await Agenda.find(filter).sort(sort).skip(skip).limit(limit);
  return agendas.map((agenda) => agenda.toJSON());
};

const count = (filter) => Agenda.countDocuments(filter);

const findById = (id) => Agenda.findById(id);

const update = (agenda, cambios) => {
  agenda.set(cambios);
  return agenda.save();
};

const remove = (agenda) => agenda.deleteOne();

const deleteManyByEventoId = (eventoId) => Agenda.deleteMany({ eventoId });

const statsByEvento = (eventoId) =>
  Agenda.aggregate([
    { $match: { eventoId } },
    {
      $group: {
        _id: "$tipo",
        agendas: { $sum: 1 },
        actividades: { $sum: { $size: "$actividades" } },
        edadMinimaPromedio: { $avg: "$edadMinima" },
      },
    },
    { $sort: { _id: 1 } },
  ]);

module.exports = {
  TIPOS,
  create,
  findPage,
  count,
  findById,
  update,
  remove,
  deleteManyByEventoId,
  statsByEvento,
};

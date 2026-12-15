const mongoose = require("mongoose");
const Agenda = require("../models/agenda");

// Taller U2 · Tarjeta A · REPOSITORIO de respuestas y marcas de «útil» sobre agendas (MongoDB)
// Cada cambio es UNA sola escritura atómica con un operador ($push, $pull, $addToSet, $inc):
// nunca se lee el arreglo para modificarlo en JavaScript y volver a guardarlo.
// Devuelve objetos planos (lean) o null; las decisiones (404, 403) las toma el servicio.

const isValidId = (id) => mongoose.isValidObjectId(id);

// POST /:id/respuestas · $push con runValidators: Mongoose valida el subdocumento (texto 3–300)
// antes de enviar la escritura. El _id se genera aquí para devolver exactamente la respuesta creada.
const pushRespuesta = async (agendaId, { userId, autor, texto }) => {
  const _id = new mongoose.Types.ObjectId();
  const agenda = await Agenda.findOneAndUpdate(
    { _id: agendaId },
    { $push: { respuestas: { _id, userId, autor, texto } } },
    { runValidators: true, returnDocument: "after", projection: { respuestas: { $elemMatch: { _id } } } }
  ).lean();
  return agenda ? agenda.respuestas[0] : null; // null → la agenda no existe
};

// Busca UNA respuesta sin traer el arreglo completo ($elemMatch en la proyección)
// null → la agenda no existe · { respuesta: null } → la agenda existe pero la respuesta no
const findRespuesta = async (agendaId, respuestaId) => {
  const agenda = await Agenda.findOne({ _id: agendaId }, { respuestas: { $elemMatch: { _id: respuestaId } } }).lean();
  if (!agenda) return null;
  return { respuesta: agenda.respuestas?.[0] ?? null };
};

// DELETE /:id/respuestas/:respuestaId · $pull quita el subdocumento en una sola escritura
const pullRespuesta = async (agendaId, respuestaId) => {
  const { modifiedCount } = await Agenda.updateOne({ _id: agendaId }, { $pull: { respuestas: { _id: respuestaId } } });
  return modifiedCount === 1;
};

const PROYECCION_UTIL = { utilPor: 1, contadorUtil: 1, creadoPor: 1 };

// PUT /:id/util · $addToSet no repite el id; el filtro exige que NO sea el autor y que aún no la haya marcado,
// así $inc del contador (reto) solo corre cuando de verdad se agregó la marca. null → no se cumplió el filtro
const addUtil = (agendaId, userId) =>
  Agenda.findOneAndUpdate(
    { _id: agendaId, creadoPor: { $ne: userId }, utilPor: { $ne: userId } },
    { $addToSet: { utilPor: userId }, $inc: { contadorUtil: 1 } },
    { returnDocument: "after", projection: PROYECCION_UTIL }
  ).lean();

// DELETE /:id/util · $pull + $inc(-1) solo si el usuario la tenía marcada. null → no la tenía marcada (o no existe)
const removeUtil = (agendaId, userId) =>
  Agenda.findOneAndUpdate(
    { _id: agendaId, utilPor: userId },
    { $pull: { utilPor: userId }, $inc: { contadorUtil: -1 } },
    { returnDocument: "after", projection: PROYECCION_UTIL }
  ).lean();

// Estado actual de las marcas (solo se usa cuando addUtil/removeUtil devolvieron null, para decidir 404/403/idempotente)
const findUtil = (agendaId) => Agenda.findById(agendaId, PROYECCION_UTIL).lean();

module.exports = { isValidId, pushRespuesta, findRespuesta, pullRespuesta, addUtil, removeUtil, findUtil };

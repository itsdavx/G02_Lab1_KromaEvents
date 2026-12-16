const Favorito = require("../models/favorito");

// Taller U2 · Tarjeta D · REPOSITORIO de favoritos (MongoDB). Es la única capa que usa el modelo Favorito

// POST /api/favoritos · una sola escritura. No se pregunta antes si ya existe:
// si el par { userId, eventoId } se repite, el índice único lo rechaza con E11000 (→ 409)
const insert = async ({ userId, eventoId, nota }) => {
  await Favorito.init(); // espera a que los índices estén creados (solo tarda la primera vez)
  const favorito = await Favorito.create({ userId, eventoId, nota });
  return favorito.toJSON();
};

// GET /api/favoritos · el filtro y el orden coinciden con el índice { userId: 1, createdAt: -1 }:
// MongoDB recorre el índice ya ordenado y solo lee los documentos de la página (sin ordenar en memoria).
// Ojo: agregar _id al sort impediría usar el índice para ordenar (se comprobó con explain).
const findPageByUser = (userId, { skip, limit }) =>
  Favorito.find({ userId }).sort({ createdAt: -1 }).skip(skip).limit(limit).lean();

const countByUser = (userId) => Favorito.countDocuments({ userId });

// DELETE /api/favoritos/:eventoId · borra solo el favorito de ESE usuario; devuelve cuántos borró (0 o 1)
const deleteOne = async (userId, eventoId) => {
  const { deletedCount } = await Favorito.deleteOne({ userId, eventoId });
  return deletedCount;
};

// Reto: al borrar un evento en PostgreSQL se borran sus favoritos (de todos los usuarios)
const deleteManyByEventoId = (eventoId) => Favorito.deleteMany({ eventoId });

module.exports = { insert, findPageByUser, countByUser, deleteOne, deleteManyByEventoId };

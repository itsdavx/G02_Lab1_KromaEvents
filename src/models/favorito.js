const mongoose = require("mongoose");

// Taller U2 · Tarjeta D · MODELO de la colección favoritos (MongoDB). Solo lo usa repositories/favorito.repository.js
// Colección REFERENCIADA: cada documento une un usuario y un evento, los dos viven en PostgreSQL.
// Aquí solo se guardan sus ids; los datos del evento se leen de PostgreSQL al consultar.
const favoritoSchema = new mongoose.Schema(
  {
    userId: {
      type: Number,
      required: [true, "userId es obligatorio"], // sale del JWT, nunca del body
      min: [1, "userId debe ser el id de un usuario"],
    },
    eventoId: {
      type: Number,
      required: [true, "eventoId es obligatorio"],
      min: [1, "eventoId debe ser mayor o igual a 1"],
    },
    nota: {
      type: String,
      trim: true,
      maxlength: [100, "La nota no puede superar los 100 caracteres"],
    },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

// Índice ÚNICO compuesto: un usuario no puede guardar dos veces el mismo evento.
// Lo garantiza la base, incluso si llegan dos peticiones a la vez → error E11000 → 409 (middlewares/errorHandler.js)
favoritoSchema.index({ userId: 1, eventoId: 1 }, { unique: true });

// «Mis favoritos»: filtra por usuario y ya viene ordenado del más reciente al más antiguo
favoritoSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model("Favorito", favoritoSchema, "favoritos");

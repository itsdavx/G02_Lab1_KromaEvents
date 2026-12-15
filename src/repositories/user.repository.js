const prisma = require("../db/prisma");

// Taller U2 · Tarjeta A · REPOSITORIO de usuarios (PostgreSQL con Prisma)
// Solo trae lo necesario para firmar una respuesta: nunca la contraseña
const findNombreById = (id) => prisma.user.findUnique({ where: { id }, select: { id: true, name: true } });

module.exports = { findNombreById };

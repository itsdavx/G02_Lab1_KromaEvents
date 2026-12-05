const prisma = require("../db/prisma");

const resumen = { id: true, nombre: true, fecha: true, lugar: true, cuposDisponibles: true };

const findById = (id) => prisma.evento.findUnique({ where: { id }, select: resumen });

const findManyByIds = (ids) => prisma.evento.findMany({ where: { id: { in: ids } }, select: resumen });

module.exports = { findById, findManyByIds };

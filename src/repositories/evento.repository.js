const prisma = require("../db/prisma");

const resumen = { id: true, nombre: true, fecha: true, lugar: true, cuposDisponibles: true };

const findById = (id) => prisma.evento.findUnique({ where: { id }, select: resumen });

const findManyByIds = (ids) => prisma.evento.findMany({ where: { id: { in: ids } }, select: resumen });

// Taller U2 · Tarjeta C · todos los eventos del ranking en UNA consulta, con filtro opcional por categoría
const findManyForRanking = (ids, categoria) =>
  prisma.evento.findMany({
    where: {
      id: { in: ids },
      ...(categoria && { categorias: { some: { nombre: { equals: categoria, mode: "insensitive" } } } }),
    },
    select: resumen,
  });

module.exports = { findById, findManyByIds, findManyForRanking };

const interaccionRepository = require("../repositories/interaccion.repository");
const userRepository = require("../repositories/user.repository");
const HttpError = require("../utils/httpError");

// Taller U2 · Tarjeta A · SERVICIO de respuestas y «útil» sobre agendas
// Reglas de negocio: quién puede hacer qué (403), qué no existe (404) y qué se responde.
// No conoce el modelo ni Prisma: todo pasa por los repositorios.

// POST /api/agendas/:id/respuestas → 1 consulta a PostgreSQL (nombre del autor) + 1 escritura en MongoDB ($push)
// El texto lo valida Mongoose con runValidators (3–300 caracteres → 400 con un mensaje por campo)
const responder = async (user, agendaId, { texto } = {}) => {
  const usuario = await userRepository.findNombreById(user.id);
  if (!usuario) throw new HttpError(404, "Usuario no encontrado");
  const respuesta = await interaccionRepository.pushRespuesta(agendaId, { userId: user.id, autor: usuario.name, texto });
  if (!respuesta) throw new HttpError(404, "Agenda no encontrada");
  return respuesta;
};

// DELETE /api/agendas/:id/respuestas/:respuestaId → 1 lectura (solo esa respuesta) + 1 escritura ($pull)
const borrarRespuesta = async (user, agendaId, respuestaId) => {
  if (!interaccionRepository.isValidId(respuestaId)) throw new HttpError(400, "respuestaId tiene un tipo inválido");
  const encontrada = await interaccionRepository.findRespuesta(agendaId, respuestaId);
  if (!encontrada) throw new HttpError(404, "Agenda no encontrada");
  if (!encontrada.respuesta) throw new HttpError(404, "Respuesta no encontrada");
  if (encontrada.respuesta.userId !== user.id && user.role !== "ADMIN")
    throw new HttpError(403, "Solo quien escribió la respuesta o un administrador puede borrarla");
  await interaccionRepository.pullRespuesta(agendaId, respuestaId);
};

const resumenUtil = (agenda, userId) => {
  const utilPor = agenda.utilPor ?? []; // las agendas anteriores al taller no tienen el campo
  return { agendaId: agenda._id, totalUtil: utilPor.length, marcadoPorMi: utilPor.includes(userId) };
};

// PUT /api/agendas/:id/util → idempotente: marcar dos veces deja una sola marca
// Camino feliz: 1 escritura ($addToSet + $inc). Solo si no se marcó, 1 lectura para decidir 404, 403 o «ya estaba»
const marcarUtil = async (user, agendaId) => {
  let agenda = await interaccionRepository.addUtil(agendaId, user.id);
  if (!agenda) {
    agenda = await interaccionRepository.findUtil(agendaId);
    if (!agenda) throw new HttpError(404, "Agenda no encontrada");
    if (agenda.creadoPor === user.id) throw new HttpError(403, "No puedes marcar como útil tu propia agenda");
    // si llega aquí ya la había marcado antes: responde igual (idempotente)
  }
  return resumenUtil(agenda, user.id);
};

// DELETE /api/agendas/:id/util → también idempotente: quitar una marca que no existe responde 200 con el estado actual
const desmarcarUtil = async (user, agendaId) => {
  let agenda = await interaccionRepository.removeUtil(agendaId, user.id);
  if (!agenda) {
    agenda = await interaccionRepository.findUtil(agendaId);
    if (!agenda) throw new HttpError(404, "Agenda no encontrada");
  }
  return resumenUtil(agenda, user.id);
};

module.exports = { responder, borrarRespuesta, marcarUtil, desmarcarUtil };

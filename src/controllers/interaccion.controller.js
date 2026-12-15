const interaccionService = require("../services/interaccion.service");

// Taller U2 · Tarjeta A · CONTROLADOR: lee la petición, llama al servicio y responde con el código HTTP
// El usuario sale siempre de req.user (JWT), nunca del body

const responder = async (req, res, next) => {
  try {
    res.status(201).json(await interaccionService.responder(req.user, req.params.id, req.body ?? {}));
  } catch (err) {
    next(err);
  }
};

const borrarRespuesta = async (req, res, next) => {
  try {
    await interaccionService.borrarRespuesta(req.user, req.params.id, req.params.respuestaId);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
};

const marcarUtil = async (req, res, next) => {
  try {
    res.json(await interaccionService.marcarUtil(req.user, req.params.id));
  } catch (err) {
    next(err);
  }
};

const desmarcarUtil = async (req, res, next) => {
  try {
    res.json(await interaccionService.desmarcarUtil(req.user, req.params.id));
  } catch (err) {
    next(err);
  }
};

module.exports = { responder, borrarRespuesta, marcarUtil, desmarcarUtil };

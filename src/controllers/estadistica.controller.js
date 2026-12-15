const estadisticaService = require("../services/estadistica.service");
const parseId = require("../utils/parseId");

// Taller U2 · Tarjeta B · CONTROLADOR: lee la ruta y la query, llama al servicio y responde 200

const resumenPorEvento = async (req, res, next) => {
  try {
    res.json(await estadisticaService.resumenPorEvento(parseId(req), req.query));
  } catch (err) {
    next(err);
  }
};

const porPeriodo = async (req, res, next) => {
  try {
    res.json(await estadisticaService.porPeriodo(req.query));
  } catch (err) {
    next(err);
  }
};

module.exports = { resumenPorEvento, porPeriodo };

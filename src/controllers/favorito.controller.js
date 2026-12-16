const favoritoService = require("../services/favorito.service");

// Taller U2 · Tarjeta D · CONTROLADOR: toma el usuario del token, llama al servicio y elige el código HTTP

const agregar = async (req, res, next) => {
  try {
    res.status(201).json(await favoritoService.agregar(req.user.id, req.body));
  } catch (err) {
    next(err);
  }
};

const listar = async (req, res, next) => {
  try {
    res.json(await favoritoService.listar(req.user.id, req.query));
  } catch (err) {
    next(err);
  }
};

const quitar = async (req, res, next) => {
  try {
    await favoritoService.quitar(req.user.id, req.params.eventoId);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
};

module.exports = { agregar, listar, quitar };

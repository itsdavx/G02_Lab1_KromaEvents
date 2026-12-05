const agendaService = require("../services/agenda.service");
const parseId = require("../utils/parseId");

const list = async (req, res, next) => {
  try {
    res.json(await agendaService.list(req.query));
  } catch (err) {
    next(err);
  }
};

const getById = async (req, res, next) => {
  try {
    res.json(await agendaService.getById(req.params.id));
  } catch (err) {
    next(err);
  }
};

const update = async (req, res, next) => {
  try {
    res.json(await agendaService.update(req.user, req.params.id, req.body ?? {}));
  } catch (err) {
    next(err);
  }
};

const remove = async (req, res, next) => {
  try {
    await agendaService.remove(req.user, req.params.id);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
};

const listByEvento = async (req, res, next) => {
  try {
    res.json(await agendaService.listByEvento(parseId(req), req.query));
  } catch (err) {
    next(err);
  }
};

const create = async (req, res, next) => {
  try {
    res.status(201).json(await agendaService.create(req.user, req.body ?? {}));
  } catch (err) {
    next(err);
  }
};

module.exports = { list, getById, update, remove, create, listByEvento };

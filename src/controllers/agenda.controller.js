const agendaService = require("../services/agenda.service");

const list = async (req, res, next) => {
  try {
    res.json(await agendaService.list(req.query));
  } catch (err) {
    next(err);
  }
};

const create = async (req, res, next) => {
  try {
    res.status(201).json(await agendaService.create(req.body ?? {}));
  } catch (err) {
    next(err);
  }
};

module.exports = { list, create };

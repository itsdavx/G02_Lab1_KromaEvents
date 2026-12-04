const agendaRepository = require("../repositories/agenda.repository");

const create = async (data) => agendaRepository.create(data);

module.exports = { create };

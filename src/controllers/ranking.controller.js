const rankingService = require("../services/ranking.service");

// Taller U2 · Tarjeta C · CONTROLADOR: lee la query y el usuario del token, llama al servicio y responde 200

const ranking = async (req, res, next) => {
  try {
    res.json(await rankingService.ranking(req.query));
  } catch (err) {
    next(err);
  }
};

const misAgendas = async (req, res, next) => {
  try {
    res.json(await rankingService.misAgendas(req.user.id, req.query));
  } catch (err) {
    next(err);
  }
};

module.exports = { ranking, misAgendas };

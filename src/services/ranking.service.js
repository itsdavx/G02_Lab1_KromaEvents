const rankingRepository = require("../repositories/ranking.repository");
const eventoRepository = require("../repositories/evento.repository");
const HttpError = require("../utils/httpError");

// Taller U2 · Tarjeta C · SERVICIO: valida la query (400) y une MongoDB con PostgreSQL sin N+1

const RANKING_LIMIT_DEFAULT = 5;
const LIMIT_DEFAULT = 10;
const LIMIT_MAX = 50;

const enteroPositivo = (valor, nombre, porDefecto) => {
  if (valor === undefined) return porDefecto;
  const n = /^\d+$/.test(String(valor)) ? Number(valor) : NaN;
  if (!Number.isSafeInteger(n) || n < 1) throw new HttpError(400, `${nombre} debe ser un número entero positivo`);
  return n;
};

// GET /api/eventos/ranking → 1 aggregate en MongoDB + 1 consulta a PostgreSQL
const ranking = async (query = {}) => {
  const minReviews = enteroPositivo(query.minReviews, "minReviews", 1);
  const limit = Math.min(enteroPositivo(query.limit, "limit", RANKING_LIMIT_DEFAULT), LIMIT_MAX);
  const category = String(query.category ?? "").trim() || null;

  const grupos = await rankingRepository.promediosPorEvento(minReviews);
  const ids = grupos.map((g) => g._id);
  const eventos = ids.length ? await eventoRepository.findManyForRanking(ids, category) : [];
  const porId = new Map(eventos.map((e) => [e.id, e]));

  // Reto: sin filtro de categoría, un evento que no vino de PostgreSQL ya no existe (agendas huérfanas)
  if (!category) {
    const huerfanos = ids.filter((id) => !porId.has(id));
    if (huerfanos.length) console.warn(`Agendas huérfanas: no existen los eventos ${huerfanos.join(", ")}`);
  }

  // Se respeta el orden de MongoDB y el límite se aplica DESPUÉS de filtrar
  const data = grupos
    .filter((g) => porId.has(g._id))
    .slice(0, limit)
    .map((g, i) => ({
      position: i + 1,
      evento: porId.get(g._id),
      average: Math.round(g.average * 10) / 10,
      total: g.total,
    }));

  return { minReviews, category, data };
};

// GET /api/me/agendas → 2 consultas a MongoDB (página y total) + 1 a PostgreSQL
const misAgendas = async (userId, query = {}) => {
  const page = enteroPositivo(query.page, "page", 1);
  const limit = enteroPositivo(query.limit, "limit", LIMIT_DEFAULT);
  if (limit > LIMIT_MAX) throw new HttpError(400, `limit debe ser menor o igual a ${LIMIT_MAX}`);

  const [agendas, total] = await Promise.all([
    rankingRepository.findPageByAutor(userId, { skip: (page - 1) * limit, limit }),
    rankingRepository.countByAutor(userId),
  ]);

  const ids = [...new Set(agendas.map((a) => a.eventoId))];
  const eventos = ids.length ? await eventoRepository.findManyByIds(ids) : [];
  const porId = new Map(eventos.map((e) => [e.id, e]));
  const data = agendas.map((a) => ({ ...a, evento: porId.get(a.eventoId) ?? null }));

  return { data, total, page, limit, pages: Math.ceil(total / limit) };
};

module.exports = { ranking, misAgendas };

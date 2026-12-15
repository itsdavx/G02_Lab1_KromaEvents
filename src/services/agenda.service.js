const agendaRepository = require("../repositories/agenda.repository");
const eventoRepository = require("../repositories/evento.repository");
const HttpError = require("../utils/httpError");

const SORT_PERMITIDOS = ["createdAt", "titulo", "edadMinima", "eventoId", "util"];
const LIMIT_DEFAULT = 10;
const LIMIT_MAX = 50;
const EDITABLES = ["titulo", "tipo", "edadMinima", "contacto", "actividades", "etiquetas"];

const entero = (valor, nombre, { min, max } = {}) => {
  if (!/^\d+$/.test(String(valor))) throw new HttpError(400, `${nombre} debe ser un número entero`);
  const n = Number(valor);
  if (min !== undefined && n < min) throw new HttpError(400, `${nombre} debe ser mayor o igual a ${min}`);
  if (max !== undefined && n > max) throw new HttpError(400, `${nombre} debe ser menor o igual a ${max}`);
  return n;
};

const escapeRegex = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const buildQuery = (query = {}) => {
  const filter = {};

  if (query.eventoId !== undefined) filter.eventoId = entero(query.eventoId, "eventoId", { min: 1 });

  if (query.tipo !== undefined) {
    const { TIPOS } = agendaRepository;
    if (!TIPOS.includes(query.tipo)) throw new HttpError(400, `tipo debe ser uno de: ${TIPOS.join(", ")}`);
    filter.tipo = query.tipo;
  }

  if (query.etiqueta !== undefined) {
    const etiqueta = String(query.etiqueta).trim().toLowerCase();
    if (!etiqueta) throw new HttpError(400, "etiqueta no puede estar vacía");
    filter.etiquetas = etiqueta;
  }

  if (query.edadMin !== undefined || query.edadMax !== undefined) {
    filter.edadMinima = {};
    if (query.edadMin !== undefined) filter.edadMinima.$gte = entero(query.edadMin, "edadMin", { min: 0, max: 21 });
    if (query.edadMax !== undefined) filter.edadMinima.$lte = entero(query.edadMax, "edadMax", { min: 0, max: 21 });
    if (filter.edadMinima.$gte > filter.edadMinima.$lte) throw new HttpError(400, "edadMin no puede ser mayor que edadMax");
  }

  if (query.q !== undefined) {
    const q = String(query.q).trim();
    if (q.length < 2) throw new HttpError(400, "q debe tener al menos 2 caracteres");
    filter.titulo = { $regex: escapeRegex(q), $options: "i" };
  }

  const sortTexto = query.sort ?? "-createdAt";
  const campo = String(sortTexto).replace(/^-/, "");
  if (!SORT_PERMITIDOS.includes(campo))
    throw new HttpError(400, `sort solo permite: ${SORT_PERMITIDOS.join(", ")} (con - para descendente)`);
  const direccion = String(sortTexto).startsWith("-") ? -1 : 1;
  // Taller U2 · Tarjeta A (reto): ?sort=-util ordena por el contador guardado; _id desempata para paginar estable
  const sort = campo === "util" ? { contadorUtil: direccion, _id: 1 } : { [campo]: direccion };

  const page = query.page === undefined ? 1 : entero(query.page, "page", { min: 1 });
  const limit = query.limit === undefined ? LIMIT_DEFAULT : entero(query.limit, "limit", { min: 1, max: LIMIT_MAX });

  return { filter, sort, page, limit };
};

const unirEventos = async (agendas) => {
  const ids = [...new Set(agendas.map((a) => a.eventoId))];
  const eventos = ids.length ? await eventoRepository.findManyByIds(ids) : [];
  const porId = new Map(eventos.map((e) => [e.id, e]));
  return agendas.map((a) => ({ ...a, evento: porId.get(a.eventoId) ?? null }));
};

const list = async (query) => {
  const { filter, sort, page, limit } = buildQuery(query);
  const [agendas, total] = await Promise.all([
    agendaRepository.findPage({ filter, sort, skip: (page - 1) * limit, limit }),
    agendaRepository.count(filter),
  ]);
  return { data: await unirEventos(agendas), total, page, limit, pages: Math.ceil(total / limit) };
};

const getById = async (id) => {
  const agenda = await agendaRepository.findById(id);
  if (!agenda) throw new HttpError(404, "Agenda no encontrada");
  return agenda;
};

const verificarAutor = (agenda, user) => {
  if (agenda.creadoPor !== user.id && user.role !== "ADMIN")
    throw new HttpError(403, "Solo quien creó la agenda o un administrador puede modificarla");
};

const update = async (user, id, data) => {
  const cambios = Object.fromEntries(EDITABLES.filter((k) => data[k] !== undefined).map((k) => [k, data[k]]));
  if (Object.keys(cambios).length === 0)
    throw new HttpError(400, `Envíe al menos un campo editable: ${EDITABLES.join(", ")}`);
  const agenda = await getById(id);
  verificarAutor(agenda, user);
  return agendaRepository.update(agenda, cambios);
};

const remove = async (user, id) => {
  const agenda = await getById(id);
  verificarAutor(agenda, user);
  await agendaRepository.remove(agenda);
};

const buscarEvento = async (eventoId) => {
  const evento = await eventoRepository.findById(eventoId);
  if (!evento) throw new HttpError(404, "Evento no encontrado");
  return evento;
};

const create = async (user, data) => {
  // Taller U2 · Tarjeta A: respuestas, utilPor y contadorUtil solo cambian con sus endpoints, nunca desde el body
  const { creadoPor, _id, createdAt, updatedAt, respuestas, utilPor, contadorUtil, ...resto } = data;
  const agenda = agendaRepository.build({ ...resto, creadoPor: user.id });
  await agendaRepository.validate(agenda);
  await buscarEvento(agenda.eventoId);
  return agendaRepository.insert(agenda);
};

const listByEvento = async (eventoId, query = {}) => {
  const evento = await buscarEvento(eventoId);
  const { filter, sort, page, limit } = buildQuery({ eventoId, page: query.page, limit: query.limit, sort: query.sort });
  const [grupos, agendas] = await Promise.all([
    agendaRepository.statsByEvento(eventoId),
    agendaRepository.findPage({ filter, sort, skip: (page - 1) * limit, limit }),
  ]);
  const porTipo = grupos.map((g) => ({
    tipo: g._id,
    agendas: g.agendas,
    actividades: g.actividades,
    edadMinimaPromedio: Math.round(g.edadMinimaPromedio * 100) / 100,
  }));
  const total = porTipo.reduce((t, g) => t + g.agendas, 0);
  const resumen = {
    totalAgendas: total,
    totalActividades: porTipo.reduce((t, g) => t + g.actividades, 0),
    porTipo,
  };
  return { evento, resumen, total, page, limit, pages: Math.ceil(total / limit), data: agendas };
};

module.exports = { buildQuery, list, getById, update, remove, create, listByEvento };

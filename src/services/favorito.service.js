const favoritoRepository = require("../repositories/favorito.repository");
const eventoRepository = require("../repositories/evento.repository");
const HttpError = require("../utils/httpError");

// Taller U2 · Tarjeta D · SERVICIO de favoritos: valida (400), une PostgreSQL con MongoDB y decide los 404.
// El userId llega siempre del JWT (req.user.id); si el body trae userId, se ignora.

const LIMIT_DEFAULT = 10;
const LIMIT_MAX = 50;
const NOTA_MAX = 100;

// Query y parámetros de ruta llegan como texto: solo se aceptan dígitos (rechaza "1.5", "-1", "abc", "1e3")
const enteroPositivoTexto = (valor, nombre, porDefecto) => {
  if (valor === undefined && porDefecto !== undefined) return porDefecto;
  const n = /^\d+$/.test(String(valor)) ? Number(valor) : NaN;
  if (!Number.isSafeInteger(n) || n < 1) throw new HttpError(400, `${nombre} debe ser un número entero positivo`);
  return n;
};

// El body es JSON: eventoId debe venir como número entero (no "5" ni 5.5)
const validarBody = (body) => {
  const { eventoId, nota } = body ?? {};
  if (eventoId === undefined || eventoId === null) throw new HttpError(400, "eventoId es obligatorio");
  if (!Number.isSafeInteger(eventoId) || eventoId < 1)
    throw new HttpError(400, "eventoId debe ser un número entero positivo");

  if (nota === undefined || nota === null) return { eventoId };
  if (typeof nota !== "string") throw new HttpError(400, "nota debe ser un texto");
  const limpia = nota.trim();
  if (limpia.length > NOTA_MAX) throw new HttpError(400, `La nota no puede superar los ${NOTA_MAX} caracteres`);
  return limpia ? { eventoId, nota: limpia } : { eventoId };
};

// POST /api/favoritos → 1 consulta a PostgreSQL + 1 escritura en MongoDB
const agregar = async (userId, body) => {
  const { eventoId, nota } = validarBody(body); // 400 sin tocar ninguna base

  // 1. PostgreSQL primero: MongoDB no tiene claves foráneas, así que nadie más impide guardar un evento inexistente
  const evento = await eventoRepository.findById(eventoId);
  if (!evento) throw new HttpError(404, "Evento no encontrado");

  // 2. Una sola escritura en MongoDB. Si ya era favorito, el índice único lanza E11000 y errorHandler responde 409
  const favorito = await favoritoRepository.insert({ userId, eventoId, nota });
  return { ...favorito, evento };
};

// GET /api/favoritos → 2 consultas a MongoDB (página y total) + 1 a PostgreSQL con `in`, sin importar cuántos favoritos haya
const listar = async (userId, query = {}) => {
  const page = enteroPositivoTexto(query.page, "page", 1);
  const limit = enteroPositivoTexto(query.limit, "limit", LIMIT_DEFAULT);
  if (limit > LIMIT_MAX) throw new HttpError(400, `limit debe ser menor o igual a ${LIMIT_MAX}`);

  const [favoritos, total] = await Promise.all([
    favoritoRepository.findPageByUser(userId, { skip: (page - 1) * limit, limit }),
    favoritoRepository.countByUser(userId),
  ]);

  // Todos los eventos de la página en UNA consulta (sin N+1)
  const ids = [...new Set(favoritos.map((f) => f.eventoId))];
  const eventos = ids.length ? await eventoRepository.findManyByIds(ids) : [];
  const porId = new Map(eventos.map((e) => [e.id, e]));
  const data = favoritos.map((f) => ({ ...f, evento: porId.get(f.eventoId) ?? null }));

  return { data, total, page, limit, pages: Math.ceil(total / limit) };
};

// DELETE /api/favoritos/:eventoId → 1 escritura en MongoDB; solo borra el favorito del usuario del token
const quitar = async (userId, eventoIdParam) => {
  const eventoId = enteroPositivoTexto(eventoIdParam, "eventoId");
  const borrados = await favoritoRepository.deleteOne(userId, eventoId);
  if (borrados === 0) throw new HttpError(404, "El evento no está en tus favoritos");
};

module.exports = { agregar, listar, quitar };

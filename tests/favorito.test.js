// Taller U2 · Tarjeta D · pruebas del servicio de favoritos (repositorios con mock, sin base de datos),
// del 409 en el manejador de errores y del índice único contra MongoDB real
// (base temporal kromaevents_test_d; esa parte se omite si Mongo no responde)
require("dotenv").config();
const { test, describe, before, after, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Favorito = require("../src/models/favorito");
const favoritoRepository = require("../src/repositories/favorito.repository");
const eventoRepository = require("../src/repositories/evento.repository");
const favoritoService = require("../src/services/favorito.service");
const errorHandler = require("../src/middlewares/errorHandler");

afterEach(() => mock.restoreAll());

const EVENTO = { id: 4, nombre: "Noche de Jazz KromaEvents" };

describe("agregar (POST /api/favoritos)", () => {
  test("valida en PostgreSQL ANTES de escribir en MongoDB y usa el usuario del token", async () => {
    const orden = [];
    mock.method(eventoRepository, "findById", async () => (orden.push("pg"), EVENTO));
    const insert = mock.method(favoritoRepository, "insert", async (f) => (orden.push("mongo"), { _id: "x", ...f }));

    const res = await favoritoService.agregar(7, { eventoId: 4, nota: "  con amigos  ", userId: 99 });

    assert.deepEqual(orden, ["pg", "mongo"]);
    assert.deepEqual(insert.mock.calls[0].arguments[0], { userId: 7, eventoId: 4, nota: "con amigos" });
    assert.equal(res.userId, 7);
    assert.deepEqual(res.evento, EVENTO);
  });

  test("404 si el evento no existe en PostgreSQL, sin escribir en MongoDB", async () => {
    mock.method(eventoRepository, "findById", async () => null);
    const insert = mock.method(favoritoRepository, "insert", async () => ({}));
    await assert.rejects(favoritoService.agregar(7, { eventoId: 999 }), { status: 404 });
    assert.equal(insert.mock.callCount(), 0);
  });

  test("400 si eventoId falta o no es entero positivo, o la nota es inválida, sin consultar ninguna base", async () => {
    const pg = mock.method(eventoRepository, "findById", async () => EVENTO);
    const cuerpos = [
      {},
      undefined,
      { eventoId: null },
      { eventoId: "4" },
      { eventoId: 4.5 },
      { eventoId: 0 },
      { eventoId: -3 },
      { eventoId: 4, nota: 123 },
      { eventoId: 4, nota: "x".repeat(101) },
    ];
    for (const body of cuerpos) await assert.rejects(favoritoService.agregar(7, body), { status: 400 });
    assert.equal(pg.mock.callCount(), 0);
  });

  test("una nota vacía o solo con espacios no se guarda", async () => {
    mock.method(eventoRepository, "findById", async () => EVENTO);
    const insert = mock.method(favoritoRepository, "insert", async (f) => f);
    await favoritoService.agregar(7, { eventoId: 4, nota: "   " });
    assert.deepEqual(insert.mock.calls[0].arguments[0], { userId: 7, eventoId: 4, nota: undefined });
  });
});

describe("listar (GET /api/favoritos)", () => {
  test("pagina con el usuario del token y trae los eventos en UNA consulta (sin N+1)", async () => {
    const pagina = mock.method(favoritoRepository, "findPageByUser", async () => [
      { eventoId: 2 },
      { eventoId: 5 },
      { eventoId: 2 },
    ]);
    mock.method(favoritoRepository, "countByUser", async () => 13);
    const eventos = mock.method(eventoRepository, "findManyByIds", async () => [{ id: 2 }]);

    const res = await favoritoService.listar(7, { page: "2", limit: "5", userId: "99" });

    assert.deepEqual(pagina.mock.calls[0].arguments, [7, { skip: 5, limit: 5 }]);
    assert.equal(eventos.mock.callCount(), 1);
    assert.deepEqual(eventos.mock.calls[0].arguments, [[2, 5]]);
    assert.deepEqual([res.total, res.page, res.limit, res.pages], [13, 2, 5, 3]);
    assert.deepEqual(res.data[0].evento, { id: 2 });
    assert.equal(res.data[1].evento, null); // evento borrado en PostgreSQL
  });

  test("sin favoritos no consulta PostgreSQL", async () => {
    mock.method(favoritoRepository, "findPageByUser", async () => []);
    mock.method(favoritoRepository, "countByUser", async () => 0);
    const eventos = mock.method(eventoRepository, "findManyByIds", async () => []);
    const res = await favoritoService.listar(7, {});
    assert.deepEqual(res, { data: [], total: 0, page: 1, limit: 10, pages: 0 });
    assert.equal(eventos.mock.callCount(), 0);
  });

  test("400 con page o limit inválidos", async () => {
    for (const query of [{ page: "0" }, { page: "x" }, { limit: "0" }, { limit: "1.5" }, { limit: "51" }])
      await assert.rejects(favoritoService.listar(7, query), { status: 400 });
  });
});

describe("quitar (DELETE /api/favoritos/:eventoId)", () => {
  test("borra solo el favorito del usuario del token", async () => {
    const borrar = mock.method(favoritoRepository, "deleteOne", async () => 1);
    await favoritoService.quitar(7, "4");
    assert.deepEqual(borrar.mock.calls[0].arguments, [7, 4]);
  });

  test("404 si no estaba en sus favoritos y 400 si eventoId no es entero positivo", async () => {
    mock.method(favoritoRepository, "deleteOne", async () => 0);
    await assert.rejects(favoritoService.quitar(7, "4"), { status: 404 });
    for (const id of ["abc", "0", "-1", "2.5"]) await assert.rejects(favoritoService.quitar(7, id), { status: 400 });
  });
});

test("errorHandler responde 409 cuando MongoDB rechaza un duplicado (E11000)", () => {
  const err = Object.assign(new Error("E11000 duplicate key"), { code: 11000, keyValue: { userId: 7, eventoId: 4 } });
  const res = { status(s) { this.statusCode = s; return this; }, json(b) { this.body = b; return this; } };
  errorHandler(err, {}, res, () => {});
  assert.equal(res.statusCode, 409);
  assert.match(res.body.error, /userId, eventoId/);
});

describe("índice único contra MongoDB real", () => {
  let sinMongo = false;

  before(async () => {
    try {
      await mongoose.connect(process.env.MONGODB_URI, { dbName: "kromaevents_test_d", serverSelectionTimeoutMS: 3000 });
    } catch {
      sinMongo = true;
      return;
    }
    await Favorito.deleteMany({});
  });

  after(async () => {
    if (sinMongo) return;
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  test("10 inserciones simultáneas del mismo par: solo 1 se guarda, las demás fallan con E11000", async (t) => {
    if (sinMongo) return t.skip("MongoDB no está disponible");
    const intentos = await Promise.allSettled(
      Array.from({ length: 10 }, () => favoritoRepository.insert({ userId: 1, eventoId: 4 }))
    );
    assert.equal(intentos.filter((r) => r.status === "fulfilled").length, 1);
    assert.ok(intentos.filter((r) => r.status === "rejected").every((r) => r.reason.code === 11000));
    assert.equal(await Favorito.countDocuments({ userId: 1, eventoId: 4 }), 1);
  });

  test("otro usuario sí puede guardar el mismo evento", async (t) => {
    if (sinMongo) return t.skip("MongoDB no está disponible");
    await favoritoRepository.insert({ userId: 2, eventoId: 4 });
    assert.equal(await Favorito.countDocuments({ eventoId: 4 }), 2);
  });

  test("«mis favoritos» usa el índice { userId, createdAt } sin ordenar en memoria", async (t) => {
    if (sinMongo) return t.skip("MongoDB no está disponible");
    const ahora = Date.now();
    await Favorito.insertMany(
      Array.from({ length: 30 }, (_, i) => ({ userId: 50, eventoId: i + 1, createdAt: new Date(ahora - i * 1000) }))
    );
    const plan = await Favorito.find({ userId: 50 }).sort({ createdAt: -1 }).limit(10).explain("queryPlanner");
    const ganador = JSON.stringify(plan.queryPlanner.winningPlan);
    assert.match(ganador, /userId_1_createdAt_-1/);
    assert.doesNotMatch(ganador, /"stage":"SORT"/);
  });

  test("borrar por evento quita los favoritos de todos los usuarios (reto)", async (t) => {
    if (sinMongo) return t.skip("MongoDB no está disponible");
    await favoritoRepository.deleteManyByEventoId(4);
    assert.equal(await Favorito.countDocuments({ eventoId: 4 }), 0);
  });
});

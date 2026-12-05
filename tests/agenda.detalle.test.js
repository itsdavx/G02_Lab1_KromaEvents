const { test, describe, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const errorHandler = require("../src/middlewares/errorHandler");
const agendaRepository = require("../src/repositories/agenda.repository");
const agendaService = require("../src/services/agenda.service");
const agendaController = require("../src/controllers/agenda.controller");

afterEach(() => mock.restoreAll());

const ID = "64b000000000000000000000";
const autor = { id: 7, role: "USER" };
const otro = { id: 8, role: "USER" };
const admin = { id: 1, role: "ADMIN" };

const agendaFalsa = () => {
  const doc = { creadoPor: 7, eventoId: 4, titulo: "Programa original" };
  return doc;
};

const actualizar = async (doc, cambios) => Object.assign(doc, cambios);

const fakeRes = () => {
  const res = { statusCode: 200 };
  res.status = (c) => ((res.statusCode = c), res);
  res.json = (b) => ((res.body = b), res);
  res.end = () => ((res.ended = true), res);
  return res;
};

describe("getById", () => {
  test("id mal formado: el CastError de Mongoose llega a errorHandler, que ya responde 400", async () => {
    const cast = new mongoose.Error.CastError("ObjectId", "abc", "_id");
    mock.method(agendaRepository, "findById", async () => {
      throw cast;
    });
    await assert.rejects(agendaService.getById("abc"), cast);
    const res = fakeRes();
    errorHandler(cast, {}, res, () => {});
    assert.equal(res.statusCode, 400);
  });

  test("404 si no existe", async () => {
    mock.method(agendaRepository, "findById", async () => null);
    await assert.rejects(agendaService.getById(ID), { status: 404 });
  });
});

describe("update · findById + save() con lista blanca", () => {
  test("solo manda al repositorio los campos de la lista blanca", async () => {
    const doc = agendaFalsa();
    mock.method(agendaRepository, "findById", async () => doc);
    const update = mock.method(agendaRepository, "update", actualizar);
    const res = await agendaService.update(autor, ID, { titulo: "Programa nuevo", eventoId: 99, creadoPor: 8 });
    assert.deepEqual(update.mock.calls[0].arguments[1], { titulo: "Programa nuevo" });
    assert.equal(res.titulo, "Programa nuevo");
    assert.equal(res.eventoId, 4);
    assert.equal(res.creadoPor, 7);
  });

  test("400 si no envía ningún campo editable", async () => {
    await assert.rejects(agendaService.update(autor, ID, { eventoId: 5 }), { status: 400 });
  });

  test("403 si no es el autor; el ADMIN sí puede", async () => {
    mock.method(agendaRepository, "findById", async () => agendaFalsa());
    mock.method(agendaRepository, "update", actualizar);
    await assert.rejects(agendaService.update(otro, ID, { titulo: "Programa nuevo" }), { status: 403 });
    assert.equal((await agendaService.update(admin, ID, { titulo: "Programa admin" })).titulo, "Programa admin");
  });
});

describe("remove", () => {
  test("404 si no existe y no borra", async () => {
    mock.method(agendaRepository, "findById", async () => null);
    const del = mock.method(agendaRepository, "remove", async () => null);
    await assert.rejects(agendaService.remove(autor, ID), { status: 404 });
    assert.equal(del.mock.callCount(), 0);
  });

  test("borra el documento ya cargado (1 búsqueda + deleteOne)", async () => {
    const doc = agendaFalsa();
    mock.method(agendaRepository, "findById", async () => doc);
    const del = mock.method(agendaRepository, "remove", async () => null);
    await agendaService.remove(autor, ID);
    assert.equal(del.mock.calls[0].arguments[0], doc);
  });

  test("el controlador responde 204 sin cuerpo", async () => {
    mock.method(agendaService, "remove", async () => undefined);
    const res = fakeRes();
    await agendaController.remove({ user: autor, params: { id: ID } }, res, () => assert.fail("no debe llamar a next"));
    assert.equal(res.statusCode, 204);
    assert.ok(res.ended);
  });
});

describe("El servicio no usa métodos de Mongoose", () => {
  test("agenda.service.js no llama a set, save, toJSON, validate ni deleteOne sobre documentos", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const codigo = fs.readFileSync(path.join(__dirname, "../src/services/agenda.service.js"), "utf8");
    assert.doesNotMatch(codigo, /(?<!Repository)\.(set|save|toJSON|toObject|validate|deleteOne|populate|lean)\(/);
  });
});

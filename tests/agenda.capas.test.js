// Pruebas unitarias de las CAPAS (hito 3): ruta → controlador → servicio → modelo y errorHandler
// Cada capa se prueba sola, reemplazando la de abajo con un mock (sin base de datos)
const { test, describe, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Agenda = require("../src/models/agenda");
const agendaRepository = require("../src/repositories/agenda.repository");
const agendaService = require("../src/services/agenda.service");
const agendaController = require("../src/controllers/agenda.controller");
const errorHandler = require("../src/middlewares/errorHandler");

// res falso de Express que guarda el código y el JSON
const fakeRes = () => {
  const res = { statusCode: 200, body: undefined };
  res.status = (code) => ((res.statusCode = code), res);
  res.json = (body) => ((res.body = body), res);
  return res;
};

afterEach(() => mock.restoreAll());

describe("Repositorio agenda.repository", () => {
  test("create usa el modelo: Agenda.create(data)", async () => {
    const creado = { _id: "abc" };
    const spy = mock.method(Agenda, "create", async () => creado);
    const data = { titulo: "Programa" };
    assert.equal(await agendaRepository.create(data), creado);
    assert.equal(spy.mock.calls[0].arguments[0], data);
  });

  test("findPage devuelve objetos planos (con el virtual), no documentos de Mongoose", async () => {
    const doc = new Agenda({ eventoId: 4, titulo: "Programa", actividades: [{ hora: "19:00", titulo: "Apertura" }] });
    const consulta = { sort: () => consulta, skip: () => consulta, limit: async () => [doc] };
    const find = mock.method(Agenda, "find", () => consulta);
    const [plano] = await agendaRepository.findPage({ filter: { eventoId: 4 }, sort: { createdAt: -1 }, skip: 0, limit: 10 });
    assert.deepEqual(find.mock.calls[0].arguments[0], { eventoId: 4 });
    assert.equal(plano instanceof Agenda, false);
    assert.equal(plano.horario, "19:00 - 19:00");
  });

  test("update aplica los cambios con set() y guarda con save()", async () => {
    const llamadas = [];
    const agenda = { set: (c) => llamadas.push(["set", c]), save: async () => (llamadas.push(["save"]), agenda) };
    assert.equal(await agendaRepository.update(agenda, { titulo: "Nuevo" }), agenda);
    assert.deepEqual(llamadas, [["set", { titulo: "Nuevo" }], ["save"]]);
  });

  test("count usa countDocuments con el filtro recibido", async () => {
    const spy = mock.method(Agenda, "countDocuments", async () => 7);
    assert.equal(await agendaRepository.count({ tipo: "taller" }), 7);
    assert.deepEqual(spy.mock.calls[0].arguments[0], { tipo: "taller" });
  });

  test("statsByEvento agrupa con aggregate por tipo", async () => {
    const spy = mock.method(Agenda, "aggregate", async () => []);
    await agendaRepository.statsByEvento(4);
    const [match, group] = spy.mock.calls[0].arguments[0];
    assert.deepEqual(match, { $match: { eventoId: 4 } });
    assert.equal(group.$group._id, "$tipo");
  });

  test("TIPOS sale del enum del esquema (no se repite la lista)", () => {
    assert.deepEqual(agendaRepository.TIPOS, ["concierto", "taller", "feria", "conferencia"]);
    assert.equal(agendaRepository.TIPOS, Agenda.schema.path("tipo").enumValues);
  });

  test("remove borra el documento ya cargado con deleteOne()", async () => {
    let llamado = false;
    await agendaRepository.remove({ deleteOne: async () => (llamado = true) });
    assert.ok(llamado);
  });

  test("el esquema declara el índice compuesto { eventoId: 1, createdAt: -1 }", () => {
    const indices = Agenda.schema.indexes().map(([campos]) => campos);
    assert.ok(indices.some((c) => c.eventoId === 1 && c.createdAt === -1));
  });
});

describe("Servicio agenda.service", () => {
  test("create usa el repositorio, no el modelo", async () => {
    const creado = { _id: "abc" };
    const spy = mock.method(agendaRepository, "create", async () => creado);
    const data = { titulo: "Programa" };
    assert.equal(await agendaService.create(data), creado);
    assert.equal(spy.mock.callCount(), 1);
    assert.equal(spy.mock.calls[0].arguments[0], data);
  });

  test("create deja pasar el ValidationError del modelo", async () => {
    mock.method(agendaRepository, "create", async () => {
      throw new mongoose.Error.ValidationError();
    });
    await assert.rejects(agendaService.create({}), { name: "ValidationError" });
  });

  test("ningún servicio hace require de ../models", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const dir = path.join(__dirname, "../src/services");
    for (const f of fs.readdirSync(dir)) assert.doesNotMatch(fs.readFileSync(path.join(dir, f), "utf8"), /require\("\.\.\/models/);
  });
});

describe("Controlador agenda.controller", () => {
  test("create responde 201 con lo que devuelve el servicio", async () => {
    const doc = { _id: "abc", horario: "19:00 - 21:30" };
    const spy = mock.method(agendaService, "create", async () => doc);
    const res = fakeRes();
    await agendaController.create({ body: { titulo: "x" } }, res, () => assert.fail("no debe llamar a next"));
    assert.equal(res.statusCode, 201);
    assert.equal(res.body, doc);
    assert.deepEqual(spy.mock.calls[0].arguments[0], { titulo: "x" });
  });

  test("create sin body envía {} al servicio", async () => {
    const spy = mock.method(agendaService, "create", async () => ({}));
    await agendaController.create({}, fakeRes(), () => {});
    assert.deepEqual(spy.mock.calls[0].arguments[0], {});
  });

  test("create pasa los errores a next(err) y no responde", async () => {
    const error = new Error("falló");
    mock.method(agendaService, "create", async () => {
      throw error;
    });
    const res = fakeRes();
    let recibido;
    await agendaController.create({ body: {} }, res, (err) => (recibido = err));
    assert.equal(recibido, error);
    assert.equal(res.body, undefined);
  });
});

describe("Middleware de Express errorHandler", () => {
  test("ValidationError de Mongoose → 400 con un mensaje por campo", async () => {
    let err;
    try {
      await new Agenda({ tipo: "fiesta", actividades: [{ hora: "25:00", titulo: "Bienvenida" }] }).validate();
    } catch (e) {
      err = e;
    }
    const res = fakeRes();
    errorHandler(err, {}, res, () => {});
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.error, "Datos inválidos");
    assert.ok(Array.isArray(res.body.errors));
    const campos = res.body.errors.map((e) => e.campo);
    assert.ok(campos.includes("tipo"));
    assert.ok(campos.includes("actividades.0.hora"));
    for (const e of res.body.errors) assert.equal(typeof e.mensaje, "string");
  });

  test("CastError de Mongoose → 400", () => {
    const res = fakeRes();
    errorHandler(new mongoose.Error.CastError("ObjectId", "xyz", "_id"), {}, res, () => {});
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.error, "_id tiene un tipo inválido");
  });

  test("los errores de la Unidad 1 siguen igual (HttpError y JSON mal formado)", () => {
    const HttpError = require("../src/utils/httpError");
    const res1 = fakeRes();
    errorHandler(new HttpError(404, "Evento no encontrado"), {}, res1, () => {});
    assert.deepEqual([res1.statusCode, res1.body], [404, { error: "Evento no encontrado" }]);

    const res2 = fakeRes();
    errorHandler(Object.assign(new SyntaxError("x"), { type: "entity.parse.failed", status: 400 }), {}, res2, () => {});
    assert.equal(res2.statusCode, 400);
  });
});

describe("Rutas", () => {
  test("agenda.routes declara POST / hacia el controlador", () => {
    const router = require("../src/routes/agenda.routes");
    const capa = router.stack.find((l) => l.route?.path === "/" && l.route.methods.post);
    assert.ok(capa);
    assert.equal(capa.route.stack.at(-1).handle, agendaController.create);
  });

  test("routes/index.js monta el recurso en /agendas", () => {
    const index = require("../src/routes");
    const montada = index.stack.some((l) => l.handle === require("../src/routes/agenda.routes"));
    assert.ok(montada);
  });
});

describe("Conexión src/db/mongo.js", () => {
  test("connectMongo usa process.env.MONGODB_URI", async () => {
    const spy = mock.method(mongoose, "connect", async () => mongoose);
    const anterior = process.env.MONGODB_URI;
    process.env.MONGODB_URI = "mongodb://usuario:clave@localhost:27017/prueba?authSource=admin";
    try {
      await require("../src/db/mongo").connectMongo();
      assert.equal(spy.mock.calls[0].arguments[0], process.env.MONGODB_URI);
      assert.equal(spy.mock.calls[0].arguments.length, 1, "Mongoose 9: sin callback ni opciones antiguas");
    } finally {
      process.env.MONGODB_URI = anterior;
    }
  });

  test("connectMongo falla si falta MONGODB_URI", async () => {
    const anterior = process.env.MONGODB_URI;
    delete process.env.MONGODB_URI;
    try {
      await assert.rejects(require("../src/db/mongo").connectMongo(), /Falta la variable MONGODB_URI/);
    } finally {
      if (anterior !== undefined) process.env.MONGODB_URI = anterior;
    }
  });
});

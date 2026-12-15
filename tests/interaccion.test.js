// Taller U2 · Tarjeta A · pruebas unitarias del servicio de respuestas y «útil» (sin base de datos)
// Los repositorios se reemplazan con mock.method: se prueban las reglas (403, 404, idempotencia) y cuántas consultas hace
const { test, describe, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const interaccionRepository = require("../src/repositories/interaccion.repository");
const userRepository = require("../src/repositories/user.repository");
const agendaRepository = require("../src/repositories/agenda.repository");
const eventoRepository = require("../src/repositories/evento.repository");
const interaccionService = require("../src/services/interaccion.service");
const agendaService = require("../src/services/agenda.service");
const Agenda = require("../src/models/agenda");

afterEach(() => mock.restoreAll());

const ana = { id: 31, role: "USER" };
const carlos = { id: 32, role: "USER" };
const admin = { id: 30, role: "ADMIN" };
const AGENDA = "64b000000000000000000001";
const RESP = "64b000000000000000000002";

describe("Modelo · campos de la tarjeta A", () => {
  test("respuestas embebidas con _id, utilPor y virtual totalUtil", async () => {
    const agenda = new Agenda({ utilPor: [1, 2], respuestas: [{ userId: 1, autor: "Ana", texto: "  Hola a todos  " }] });
    assert.ok(agenda.respuestas[0]._id);
    assert.equal(agenda.respuestas[0].texto, "Hola a todos");
    assert.equal(agenda.toJSON().totalUtil, 2);
    assert.equal(new Agenda({}).toJSON().totalUtil, 0);
  });

  test("texto de la respuesta entre 3 y 300 caracteres", async () => {
    for (const texto of ["ok", "x".repeat(301)]) {
      const err = await new Agenda({ respuestas: [{ userId: 1, autor: "Ana", texto }] }).validate().catch((e) => e);
      assert.ok(err.errors["respuestas.0.texto"]);
    }
  });
});

describe("responder · $push", () => {
  test("el autor sale de PostgreSQL y el userId del token (no del body)", async () => {
    mock.method(userRepository, "findNombreById", async () => ({ id: 31, name: "Ana Lucía Torres" }));
    const push = mock.method(interaccionRepository, "pushRespuesta", async (_id, r) => ({ _id: RESP, ...r }));
    const r = await interaccionService.responder(ana, AGENDA, { texto: "Hola", userId: 999, autor: "Impostor" });
    assert.deepEqual(push.mock.calls[0].arguments, [AGENDA, { userId: 31, autor: "Ana Lucía Torres", texto: "Hola" }]);
    assert.equal(r.autor, "Ana Lucía Torres");
  });

  test("404 si la agenda no existe", async () => {
    mock.method(userRepository, "findNombreById", async () => ({ id: 31, name: "Ana" }));
    mock.method(interaccionRepository, "pushRespuesta", async () => null);
    await assert.rejects(interaccionService.responder(ana, AGENDA, { texto: "Hola" }), { status: 404, message: "Agenda no encontrada" });
  });

  test("404 si el usuario del token ya no existe y no escribe en MongoDB", async () => {
    mock.method(userRepository, "findNombreById", async () => null);
    const push = mock.method(interaccionRepository, "pushRespuesta", async () => ({}));
    await assert.rejects(interaccionService.responder(ana, AGENDA, { texto: "Hola" }), { status: 404 });
    assert.equal(push.mock.callCount(), 0);
  });
});

describe("borrarRespuesta · $pull", () => {
  const conRespuesta = (userId) => mock.method(interaccionRepository, "findRespuesta", async () => ({ respuesta: { _id: RESP, userId } }));

  test("400 si respuestaId está mal formado (sin consultar)", async () => {
    const find = mock.method(interaccionRepository, "findRespuesta", async () => null);
    await assert.rejects(interaccionService.borrarRespuesta(ana, AGENDA, "abc"), { status: 400 });
    assert.equal(find.mock.callCount(), 0);
  });

  test("404 agenda o respuesta", async () => {
    mock.method(interaccionRepository, "findRespuesta", async () => null);
    await assert.rejects(interaccionService.borrarRespuesta(ana, AGENDA, RESP), { status: 404, message: "Agenda no encontrada" });
    mock.restoreAll();
    mock.method(interaccionRepository, "findRespuesta", async () => ({ respuesta: null }));
    await assert.rejects(interaccionService.borrarRespuesta(ana, AGENDA, RESP), { status: 404, message: "Respuesta no encontrada" });
  });

  test("403 si no es quien respondió; el autor y el ADMIN sí pueden", async () => {
    conRespuesta(31);
    const pull = mock.method(interaccionRepository, "pullRespuesta", async () => true);
    await assert.rejects(interaccionService.borrarRespuesta(carlos, AGENDA, RESP), { status: 403 });
    assert.equal(pull.mock.callCount(), 0);
    await interaccionService.borrarRespuesta(ana, AGENDA, RESP);
    await interaccionService.borrarRespuesta(admin, AGENDA, RESP);
    assert.equal(pull.mock.callCount(), 2);
  });
});

describe("marcarUtil / desmarcarUtil · $addToSet, $pull y $inc", () => {
  test("camino feliz: UNA sola escritura y responde { agendaId, totalUtil, marcadoPorMi }", async () => {
    const add = mock.method(interaccionRepository, "addUtil", async () => ({ _id: AGENDA, utilPor: [31] }));
    const find = mock.method(interaccionRepository, "findUtil", async () => null);
    assert.deepEqual(await interaccionService.marcarUtil(ana, AGENDA), { agendaId: AGENDA, totalUtil: 1, marcadoPorMi: true });
    assert.equal(add.mock.callCount(), 1);
    assert.equal(find.mock.callCount(), 0);
  });

  test("idempotente: si ya estaba marcada responde 200 con el estado actual", async () => {
    mock.method(interaccionRepository, "addUtil", async () => null);
    mock.method(interaccionRepository, "findUtil", async () => ({ _id: AGENDA, creadoPor: 30, utilPor: [31] }));
    assert.deepEqual(await interaccionService.marcarUtil(ana, AGENDA), { agendaId: AGENDA, totalUtil: 1, marcadoPorMi: true });
  });

  test("403 si es su propia agenda y 404 si no existe", async () => {
    mock.method(interaccionRepository, "addUtil", async () => null);
    const find = mock.method(interaccionRepository, "findUtil", async () => ({ _id: AGENDA, creadoPor: 30, utilPor: [] }));
    await assert.rejects(interaccionService.marcarUtil(admin, AGENDA), { status: 403 });
    find.mock.mockImplementation(async () => null);
    await assert.rejects(interaccionService.marcarUtil(ana, AGENDA), { status: 404 });
  });

  test("desmarcar: 200 aunque no estuviera marcada (agendas sin el campo utilPor) y 404 si no existe", async () => {
    mock.method(interaccionRepository, "removeUtil", async () => null);
    const find = mock.method(interaccionRepository, "findUtil", async () => ({ _id: AGENDA }));
    assert.deepEqual(await interaccionService.desmarcarUtil(ana, AGENDA), { agendaId: AGENDA, totalUtil: 0, marcadoPorMi: false });
    find.mock.mockImplementation(async () => null);
    await assert.rejects(interaccionService.desmarcarUtil(ana, AGENDA), { status: 404 });
  });
});

describe("Integración con el laboratorio", () => {
  test("POST /api/agendas descarta respuestas, utilPor y contadorUtil del body", async () => {
    const build = mock.method(agendaRepository, "build", (data) => data);
    mock.method(agendaRepository, "validate", async () => {});
    mock.method(agendaRepository, "insert", async (a) => a);
    mock.method(eventoRepository, "findById", async () => ({ id: 4 }));
    await agendaService.create(ana, { eventoId: 4, titulo: "Programa", respuestas: [{}], utilPor: [1], contadorUtil: 99 });
    const data = build.mock.calls[0].arguments[0];
    assert.equal(data.respuestas, undefined);
    assert.equal(data.utilPor, undefined);
    assert.equal(data.contadorUtil, undefined);
  });

  test("reto: ?sort=-util ordena por contadorUtil con _id de desempate", () => {
    assert.deepEqual(agendaService.buildQuery({ sort: "-util" }).sort, { contadorUtil: -1, _id: 1 });
  });

  test("capas: el servicio no usa el modelo ni Prisma", () => {
    const codigo = fs.readFileSync(path.join(__dirname, "../src/services/interaccion.service.js"), "utf8");
    assert.doesNotMatch(codigo, /require\("\.\.\/models|require\("\.\.\/db\/prisma/);
  });

  test("rutas: los 4 endpoints exigen token", () => {
    const router = require("../src/routes/agenda.routes");
    const { authenticateToken } = require("../src/middlewares/auth");
    const esperadas = ["post /:id/respuestas", "delete /:id/respuestas/:respuestaId", "put /:id/util", "delete /:id/util"];
    for (const ruta of esperadas) {
      const [metodo, url] = ruta.split(" ");
      const capa = router.stack.find((l) => l.route?.path === url && l.route.methods[metodo]);
      assert.ok(capa, `falta ${ruta}`);
      assert.equal(capa.route.stack[0].handle, authenticateToken, `${ruta} sin authenticateToken`);
    }
  });
});

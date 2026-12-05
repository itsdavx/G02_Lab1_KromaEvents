const { test, describe, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const agendaRepository = require("../src/repositories/agenda.repository");
const eventoRepository = require("../src/repositories/evento.repository");
const agendaService = require("../src/services/agenda.service");

afterEach(() => mock.restoreAll());

const doc = (eventoId) => ({ eventoId });

describe("buildQuery · filtros, orden y paginación", () => {
  test("valores por defecto: page 1, limit 10, sort -createdAt", () => {
    assert.deepEqual(agendaService.buildQuery({}), { filter: {}, sort: { createdAt: -1 }, page: 1, limit: 10 });
  });

  test("igualdad, rango y texto", () => {
    const { filter, sort } = agendaService.buildQuery({ eventoId: "4", tipo: "taller", etiqueta: " Jazz ", edadMin: "12", edadMax: "18", q: "jazz", sort: "titulo" });
    assert.deepEqual(filter, {
      eventoId: 4,
      tipo: "taller",
      etiquetas: "jazz",
      edadMinima: { $gte: 12, $lte: 18 },
      titulo: { $regex: "jazz", $options: "i" },
    });
    assert.deepEqual(sort, { titulo: 1 });
  });

  test("400 en parámetros inválidos", () => {
    for (const q of [{ page: "0" }, { page: "abc" }, { limit: "51" }, { limit: "0" }, { sort: "campoQueNoExiste" }, { tipo: "fiesta" }, { eventoId: "x" }, { edadMin: "18", edadMax: "12" }, { etiqueta: " " }])
      assert.throws(() => agendaService.buildQuery(q), { status: 400 });
  });

  test("q se escapa para no interpretar caracteres de regex", () => {
    assert.equal(agendaService.buildQuery({ q: "a.b*" }).filter.titulo.$regex, "a\\.b\\*");
  });
});

describe("list · respuesta y unión con PostgreSQL sin N+1", () => {
  test("responde { data, total, page, limit, pages } y usa el mismo filtro en find y count", async () => {
    const findPage = mock.method(agendaRepository, "findPage", async () => [doc(1), doc(2), doc(1)]);
    const count = mock.method(agendaRepository, "count", async () => 23);
    const eventos = mock.method(eventoRepository, "findManyByIds", async () => [{ id: 1, nombre: "A" }, { id: 2, nombre: "B" }]);

    const res = await agendaService.list({ tipo: "taller", page: "2", limit: "10" });

    assert.deepEqual(findPage.mock.calls[0].arguments[0].filter, count.mock.calls[0].arguments[0]);
    assert.equal(findPage.mock.calls[0].arguments[0].skip, 10);
    assert.deepEqual([res.total, res.page, res.limit, res.pages], [23, 2, 10, 3]);
    assert.equal(eventos.mock.callCount(), 1);
    assert.deepEqual(eventos.mock.calls[0].arguments[0], [1, 2]);
    assert.equal(res.data[2].evento.nombre, "A");
  });
});

describe("Ruta GET /api/agendas", () => {
  test("agenda.routes declara GET / hacia agendaController.list", () => {
    const router = require("../src/routes/agenda.routes");
    const agendaController = require("../src/controllers/agenda.controller");
    const capa = router.stack.find((l) => l.route?.path === "/" && l.route.methods.get);
    assert.equal(capa.route.stack.at(-1).handle, agendaController.list);
  });
});

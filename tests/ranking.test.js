// Taller U2 · Tarjeta C · reglas del servicio con los repositorios reemplazados (sin bases de datos)
const test = require("node:test");
const assert = require("node:assert/strict");

const rankingRepository = require("../src/repositories/ranking.repository");
const eventoRepository = require("../src/repositories/evento.repository");
const rankingService = require("../src/services/ranking.service");

test("ranking respeta el orden de MongoDB, salta los borrados y limita después de filtrar", async (t) => {
  t.mock.method(rankingRepository, "promediosPorEvento", async () => [
    { _id: 9, average: 21, total: 1 },
    { _id: 3, average: 18.66, total: 3 },
    { _id: 1, average: 12, total: 2 },
  ]);
  const consulta = t.mock.method(eventoRepository, "findManyForRanking", async () => [{ id: 1 }, { id: 3 }]);
  const aviso = t.mock.method(console, "warn", () => {});

  const res = await rankingService.ranking({ limit: "2" });

  assert.deepEqual(res.data.map((f) => [f.position, f.evento.id, f.average]), [[1, 3, 18.7], [2, 1, 12]]);
  assert.equal(res.minReviews, 1);
  assert.equal(res.category, null);
  assert.equal(consulta.mock.callCount(), 1);
  assert.equal(aviso.mock.callCount(), 1);
});

test("ranking rechaza minReviews y limit que no son enteros positivos, sin consultar", async (t) => {
  const mongo = t.mock.method(rankingRepository, "promediosPorEvento", async () => []);
  for (const query of [{ minReviews: "0" }, { minReviews: "-1" }, { limit: "abc" }, { limit: "1.5" }])
    await assert.rejects(rankingService.ranking(query), { status: 400 });
  assert.equal(mongo.mock.callCount(), 0);
});

test("misAgendas usa el usuario del token, pagina y une los eventos en una consulta", async (t) => {
  const pagina = t.mock.method(rankingRepository, "findPageByAutor", async () => [{ eventoId: 2 }, { eventoId: 2 }]);
  t.mock.method(rankingRepository, "countByAutor", async () => 12);
  const eventos = t.mock.method(eventoRepository, "findManyByIds", async () => [{ id: 2 }]);

  const res = await rankingService.misAgendas(7, { page: "2", limit: "5", userId: "99" });

  assert.deepEqual(pagina.mock.calls[0].arguments, [7, { skip: 5, limit: 5 }]);
  assert.deepEqual(eventos.mock.calls[0].arguments, [[2]]);
  assert.deepEqual([res.total, res.page, res.limit, res.pages], [12, 2, 5, 3]);
  assert.deepEqual(res.data[0].evento, { id: 2 });
});

test("misAgendas rechaza page y limit inválidos", async () => {
  for (const query of [{ page: "0" }, { page: "x" }, { limit: "0" }, { limit: "51" }])
    await assert.rejects(rankingService.misAgendas(1, query), { status: 400 });
});

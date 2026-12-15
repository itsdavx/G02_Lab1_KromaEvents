// Taller U2 · Tarjeta B · pruebas del servicio de estadísticas (repositorios con mock, sin base de datos)
// y del pipeline de agregación contra MongoDB real (base temporal kromaevents_test_b; se omite si Mongo no responde)
require("dotenv").config();
const { test, describe, before, after, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const mongoose = require("mongoose");
const Agenda = require("../src/models/agenda");
const estadisticaRepository = require("../src/repositories/estadistica.repository");
const eventoRepository = require("../src/repositories/evento.repository");
const estadisticaService = require("../src/services/estadistica.service");

afterEach(() => mock.restoreAll());

const EVENTO = { id: 4, nombre: "Noche de Jazz KromaEvents" };
const VACIO = { general: [], distribucionEdad: [], porTipo: [], topEtiquetas: [] };

describe("resumenPorEvento · reglas del servicio", () => {
  test("400 por fechas inválidas o from > to, sin consultar ninguna base", async () => {
    const pg = mock.method(eventoRepository, "findById", async () => EVENTO);
    const mongo = mock.method(estadisticaRepository, "resumenPorEvento", async () => VACIO);
    const invalidas = [
      { from: "ayer" },
      { to: "2026-13-01" },
      { from: "2026-02-30" },
      { from: "" },
      { from: ["2026-01-01", "2026-01-02"] },
      { from: "2026-12-31", to: "2026-01-01" },
    ];
    for (const query of invalidas) await assert.rejects(estadisticaService.resumenPorEvento(4, query), { status: 400 }, JSON.stringify(query));
    assert.equal(pg.mock.callCount() + mongo.mock.callCount(), 0);
  });

  test("404 si el evento no existe en PostgreSQL y no consulta MongoDB", async () => {
    mock.method(eventoRepository, "findById", async () => null);
    const mongo = mock.method(estadisticaRepository, "resumenPorEvento", async () => VACIO);
    await assert.rejects(estadisticaService.resumenPorEvento(999999), { status: 404, message: "Evento no encontrado" });
    assert.equal(mongo.mock.callCount(), 0);
  });

  test("manda eventoId como Number y fechas como Date; to incluye el día completo", async () => {
    mock.method(eventoRepository, "findById", async () => EVENTO);
    const mongo = mock.method(estadisticaRepository, "resumenPorEvento", async () => VACIO);
    await estadisticaService.resumenPorEvento(4, { from: "2026-12-01", to: "2026-12-01" });
    assert.deepEqual(mongo.mock.calls[0].arguments[0], {
      eventoId: 4,
      desde: new Date("2026-12-01T00:00:00.000Z"),
      hasta: new Date("2026-12-02T00:00:00.000Z"),
    });
  });

  test("evento sin agendas: total 0, promedio y última fecha null, y los 5 rangos en 0", async () => {
    mock.method(eventoRepository, "findById", async () => EVENTO);
    mock.method(estadisticaRepository, "resumenPorEvento", async () => VACIO);
    assert.deepEqual(await estadisticaService.resumenPorEvento(4), {
      evento: EVENTO,
      total: 0,
      edadMinimaPromedio: null,
      ultimaAgendaEn: null,
      distribucionEdad: [
        { desde: 0, hasta: 0, total: 0 },
        { desde: 1, hasta: 11, total: 0 },
        { desde: 12, hasta: 15, total: 0 },
        { desde: 16, hasta: 17, total: 0 },
        { desde: 18, hasta: 21, total: 0 },
      ],
      porTipo: [],
      topEtiquetas: [],
    });
  });
});

describe("porPeriodo · reglas del servicio", () => {
  test("400 por year, eventoId o groupBy inválidos, sin consultar MongoDB", async () => {
    const mongo = mock.method(estadisticaRepository, "porPeriodo", async () => []);
    const invalidos = [{ year: "1999" }, { year: "2101" }, { year: "dosmil" }, { year: "" }, { eventoId: "abc" }, { eventoId: "0" }, { groupBy: "day" }, { groupBy: "toString" }];
    for (const query of invalidos) await assert.rejects(estadisticaService.porPeriodo(query), { status: 400 }, JSON.stringify(query));
    assert.equal(mongo.mock.callCount(), 0);
  });

  test("sin year usa el año actual y devuelve los 12 meses, con 0 donde no hay agendas", async () => {
    mock.method(estadisticaRepository, "porPeriodo", async () => [{ _id: 3, total: 3, edadMinimaPromedio: 12.6666 }]);
    const r = await estadisticaService.porPeriodo();
    assert.equal(r.year, new Date().getUTCFullYear());
    assert.deepEqual(r.months.map((m) => m.month), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    assert.deepEqual(r.months[2], { month: 3, total: 3, edadMinimaPromedio: 12.67 });
    assert.deepEqual(r.months[0], { month: 1, total: 0, edadMinimaPromedio: null });
  });

  test("reto groupBy=week: el año ISO empieza en lunes y tiene 52 o 53 semanas", async () => {
    const mongo = mock.method(estadisticaRepository, "porPeriodo", async () => []);
    const r2026 = await estadisticaService.porPeriodo({ year: "2026", groupBy: "week" });
    const { desde, hasta } = mongo.mock.calls[0].arguments[0];
    assert.equal(desde.toISOString(), "2025-12-29T00:00:00.000Z");
    assert.equal(hasta.toISOString(), "2027-01-04T00:00:00.000Z");
    assert.equal(r2026.weeks.length, 53);
    assert.equal((await estadisticaService.porPeriodo({ year: "2025", groupBy: "week" })).weeks.length, 52);
  });
});

describe("Capas y rutas", () => {
  test("el servicio no usa el modelo ni Prisma", () => {
    const codigo = fs.readFileSync(path.join(__dirname, "../src/services/estadistica.service.js"), "utf8");
    assert.doesNotMatch(codigo, /require\("\.\.\/models|require\("\.\.\/db\/prisma/);
  });

  test("/estadisticas/mensual está declarada antes de /:id", () => {
    const rutas = require("../src/routes/agenda.routes").stack.map((l) => l.route?.path);
    assert.ok(rutas.includes("/estadisticas/mensual"));
    assert.ok(rutas.indexOf("/estadisticas/mensual") < rutas.indexOf("/:id"));
  });
});

describe("Pipeline contra MongoDB real", () => {
  let sinMongo = false;

  const agenda = (eventoId, createdAt, edadMinima, tipo, etiquetas) => ({
    eventoId,
    createdAt: new Date(createdAt),
    edadMinima,
    tipo,
    etiquetas,
    titulo: "Agenda de prueba",
    contacto: "prueba@kromaevents.com",
    actividades: [{ hora: "18:00", titulo: "Apertura" }],
  });

  before(async () => {
    try {
      await mongoose.connect(process.env.MONGODB_URI, { dbName: "kromaevents_test_b", serverSelectionTimeoutMS: 3000 });
    } catch {
      sinMongo = true;
      return;
    }
    await Agenda.deleteMany({});
    await Agenda.insertMany([
      agenda(4, "2026-01-01T00:00:00Z", 0, "concierto", ["jazz", "cultura"]),
      agenda(4, "2026-03-10T10:00:00Z", 18, "concierto", ["jazz", "familia"]),
      agenda(4, "2026-03-10T23:59:59Z", 21, "taller", ["jazz", "cultura", "vino"]),
      agenda(4, "2026-12-31T23:59:59Z", 11, "feria", []),
      agenda(4, "2027-01-01T00:00:00Z", 12, "taller", ["familia"]),
      agenda(5, "2026-03-15T00:00:00Z", 16, "feria", ["otro evento"]),
    ]);
    // Documento sin edadMinima: $bucket no debe fallar
    await Agenda.collection.insertOne({ eventoId: 6, tipo: "feria", createdAt: new Date("2026-05-01T00:00:00Z") });
    await Agenda.init(); // espera a que el índice exista
  });

  after(async () => {
    if (sinMongo) return;
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  const conEvento = () => mock.method(eventoRepository, "findById", async (id) => ({ id }));

  test("resumen con las 4 partes del $facet", async (t) => {
    if (sinMongo) return t.skip("MongoDB no está disponible");
    conEvento();
    const r = await estadisticaService.resumenPorEvento(4);
    assert.equal(r.total, 5);
    assert.equal(r.edadMinimaPromedio, 12.4);
    assert.equal(r.ultimaAgendaEn.toISOString(), "2027-01-01T00:00:00.000Z");
    assert.deepEqual(r.distribucionEdad.map((d) => d.total), [1, 1, 1, 0, 2]);
    assert.deepEqual(r.porTipo, [{ tipo: "concierto", total: 2 }, { tipo: "taller", total: 2 }, { tipo: "feria", total: 1 }]);
    assert.deepEqual(r.topEtiquetas, [{ etiqueta: "jazz", total: 3 }, { etiqueta: "cultura", total: 2 }, { etiqueta: "familia", total: 2 }]);
  });

  test("from y to son inclusivos y pueden ir solos", async (t) => {
    if (sinMongo) return t.skip("MongoDB no está disponible");
    conEvento();
    const total = async (query) => (await estadisticaService.resumenPorEvento(4, query)).total;
    assert.equal(await total({ from: "2026-03-10", to: "2026-03-10" }), 2);
    assert.equal(await total({ from: "2026-03-11" }), 2);
    assert.equal(await total({ to: "2026-03-09" }), 1);
    assert.equal(await total({ from: "2030-01-01" }), 0);
  });

  test("una agenda sin edadMinima ni etiquetas cuenta en el rango 0 y no rompe el $bucket", async (t) => {
    if (sinMongo) return t.skip("MongoDB no está disponible");
    conEvento();
    const r = await estadisticaService.resumenPorEvento(6);
    assert.equal(r.total, 1);
    assert.equal(r.distribucionEdad[0].total, 1);
    assert.equal(r.edadMinimaPromedio, null);
  });

  test("mensual: respeta los bordes del año y filtra por evento", async (t) => {
    if (sinMongo) return t.skip("MongoDB no está disponible");
    const totales = (r) => r.months.map((m) => m.total);
    assert.deepEqual(totales(await estadisticaService.porPeriodo({ year: "2026", eventoId: "4" })), [1, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
    const todos = await estadisticaService.porPeriodo({ year: "2026" });
    assert.deepEqual(totales(todos), [1, 0, 3, 0, 1, 0, 0, 0, 0, 0, 0, 1]);
    assert.equal(todos.months[2].edadMinimaPromedio, 18.33);
  });

  test("reto: el 1 de enero de 2027 pertenece a la semana 53 de 2026", async (t) => {
    if (sinMongo) return t.skip("MongoDB no está disponible");
    const semanas = async (year) => (await estadisticaService.porPeriodo({ year, eventoId: "4", groupBy: "week" })).weeks;
    const en2026 = await semanas("2026");
    assert.equal(en2026[52].total, 2);
    assert.equal(en2026[0].total, 1);
    assert.equal((await semanas("2027")).reduce((t, s) => t + s.total, 0), 0);
  });

  test("el $match usa el índice eventoId_1_createdAt_-1 (IXSCAN)", async (t) => {
    if (sinMongo) return t.skip("MongoDB no está disponible");
    const aggregate = mock.method(Agenda, "aggregate", async () => [VACIO]);
    await estadisticaRepository.resumenPorEvento({ eventoId: 4, desde: new Date("2026-03-01"), hasta: new Date("2026-04-01") });
    const [pipeline] = aggregate.mock.calls[0].arguments;
    mock.restoreAll();
    const plan = JSON.stringify(await Agenda.aggregate(pipeline).explain("executionStats"));
    assert.match(plan, /"stage":"IXSCAN"/);
    assert.match(plan, /eventoId_1_createdAt_-1/);
    assert.doesNotMatch(plan, /COLLSCAN/);
  });
});

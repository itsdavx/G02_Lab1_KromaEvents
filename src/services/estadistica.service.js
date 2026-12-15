const estadisticaRepository = require("../repositories/estadistica.repository");
const eventoRepository = require("../repositories/evento.repository");
const HttpError = require("../utils/httpError");

// Taller U2 · Tarjeta B · SERVICIO de estadísticas sobre agendas
// Valida los parámetros (400), busca el evento (404) y da forma a la respuesta.
// No conoce el modelo ni Prisma: los cálculos los hace MongoDB en el repositorio.

const DIA_MS = 24 * 60 * 60 * 1000;

const entero = (valor, mensaje, min, max = Number.MAX_SAFE_INTEGER) => {
  const n = /^\d+$/.test(String(valor)) ? Number(valor) : NaN;
  if (!(n >= min && n <= max)) throw new HttpError(400, mensaje);
  return n;
};

// Comparar con toISOString descarta días que no existen: new Date("2026-02-30") no falla, devuelve el 2 de marzo
const fecha = (valor, nombre) => {
  if (valor === undefined) return undefined;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(valor)) ? `${valor}T00:00:00.000Z` : NaN);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== valor)
    throw new HttpError(400, `${nombre} debe ser una fecha válida con el formato AAAA-MM-DD`);
  return d;
};

const redondear = (n) => (typeof n === "number" ? Math.round(n * 100) / 100 : null);

// MongoDB solo devuelve los rangos que tienen agendas: aquí se completan los demás con 0
const completarRangos = (grupos) => {
  const limites = estadisticaRepository.LIMITES_EDAD;
  const totales = new Map(grupos.map((g) => [g._id, g.total]));
  return limites.slice(0, -1).map((desde, i) => ({ desde, hasta: limites[i + 1] - 1, total: totales.get(desde) ?? 0 }));
};

// GET /api/eventos/:id/agendas/resumen → 1 consulta a PostgreSQL (evento) + 1 aggregate en MongoDB
const resumenPorEvento = async (eventoId, { from, to } = {}) => {
  const desde = fecha(from, "from");
  const dia = fecha(to, "to");
  if (desde && dia && desde > dia) throw new HttpError(400, "from no puede ser mayor que to");
  const hasta = dia && new Date(dia.getTime() + DIA_MS); // to incluye el día completo

  const evento = await eventoRepository.findById(eventoId);
  if (!evento) throw new HttpError(404, "Evento no encontrado");

  const { general, distribucionEdad, porTipo, topEtiquetas } = await estadisticaRepository.resumenPorEvento({ eventoId, desde, hasta });
  const [g] = general; // sin agendas, $group no devuelve ninguna fila
  return {
    evento,
    total: g?.total ?? 0,
    edadMinimaPromedio: redondear(g?.edadMinimaPromedio),
    ultimaAgendaEn: g?.ultimaAgendaEn ?? null,
    distribucionEdad: completarRangos(distribucionEdad),
    porTipo: porTipo.map((t) => ({ tipo: t._id, total: t.total })),
    topEtiquetas: topEtiquetas.map((e) => ({ etiqueta: e._id, total: e.total })),
  };
};

// La semana ISO 1 es la que contiene el 4 de enero y empieza en lunes, así que el año ISO puede empezar en diciembre
const inicioAnioIso = (year) => {
  const cuatroEnero = new Date(Date.UTC(year, 0, 4));
  const diasDesdeLunes = (cuatroEnero.getUTCDay() + 6) % 7;
  return new Date(cuatroEnero.getTime() - diasDesdeLunes * DIA_MS);
};

const PERIODOS = {
  month: {
    lista: "months",
    rango: (year) => ({ desde: new Date(Date.UTC(year, 0, 1)), hasta: new Date(Date.UTC(year + 1, 0, 1)) }),
    cantidad: () => 12,
  },
  week: {
    lista: "weeks",
    rango: (year) => ({ desde: inicioAnioIso(year), hasta: inicioAnioIso(year + 1) }),
    cantidad: ({ desde, hasta }) => (hasta - desde) / (7 * DIA_MS), // 52 o 53 según el año
  },
};

// GET /api/agendas/estadisticas/mensual → 1 aggregate en MongoDB
const porPeriodo = async ({ year, eventoId, groupBy = "month" } = {}) => {
  if (!Object.keys(PERIODOS).includes(groupBy)) throw new HttpError(400, "groupBy debe ser uno de: month, week");
  const anio = year === undefined ? new Date().getUTCFullYear() : entero(year, "year debe ser un número entero entre 2000 y 2100", 2000, 2100);
  const evento = eventoId === undefined ? undefined : entero(eventoId, "eventoId debe ser un número entero mayor o igual a 1", 1);

  const { lista, rango, cantidad } = PERIODOS[groupBy];
  const fechas = rango(anio);
  const grupos = await estadisticaRepository.porPeriodo({ groupBy, eventoId: evento, ...fechas });

  const porNumero = new Map(grupos.map((g) => [g._id, g]));
  const filas = Array.from({ length: cantidad(fechas) }, (_, i) => {
    const g = porNumero.get(i + 1);
    return { [groupBy]: i + 1, total: g?.total ?? 0, edadMinimaPromedio: redondear(g?.edadMinimaPromedio) };
  });
  return { year: anio, [lista]: filas };
};

module.exports = { resumenPorEvento, porPeriodo };

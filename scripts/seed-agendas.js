require("dotenv").config();
const mongoose = require("mongoose");
const { connectMongo } = require("../src/db/mongo");
const prisma = require("../src/db/prisma");
const Agenda = require("../src/models/agenda");
const eventoService = require("../src/services/evento.service");

const TIPOS = Agenda.schema.path("tipo").enumValues;
const ETIQUETAS = ["jazz", "música en vivo", "fotografía", "gastronomía", "cultura", "familia", "networking"];
const POR_EVENTO = 50;

const agenda = (evento, i) => {
  const tipo = TIPOS[(evento.id + i) % TIPOS.length];
  return {
    eventoId: evento.id,
    titulo: `Bloque ${String(i + 1).padStart(2, "0")} · ${evento.nombre}`,
    tipo,
    edadMinima: [0, 12, 16, 18][i % 4],
    contacto: `agenda${evento.id}@kromaevents.com`,
    actividades: [
      { hora: `${String(17 + (i % 3)).padStart(2, "0")}:00`, titulo: "Apertura de puertas" },
      { hora: `${String(18 + (i % 3)).padStart(2, "0")}:30`, titulo: "Actividad principal" },
      { hora: `${String(20 + (i % 3)).padStart(2, "0")}:45`, titulo: "Cierre del bloque" },
    ],
    etiquetas: [ETIQUETAS[i % ETIQUETAS.length], ETIQUETAS[(evento.id + i) % ETIQUETAS.length]],
    creadoPor: 1,
  };
};

const main = async () => {
  await connectMongo();
  const eventos = await eventoService.list();
  if (eventos.length === 0) throw new Error("No hay eventos en PostgreSQL: ejecute npm run db:seed primero");
  await Agenda.deleteMany({});
  const docs = eventos.flatMap((evento) => Array.from({ length: POR_EVENTO }, (_, i) => agenda(evento, i)));
  await Agenda.insertMany(docs);
  console.log(`Seed MongoDB: ${docs.length} agendas para ${eventos.length} eventos`);
};

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
    await prisma.$disconnect();
  });

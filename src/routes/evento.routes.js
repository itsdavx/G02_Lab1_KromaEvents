const { Router } = require("express");
const eventoController = require("../controllers/evento.controller");
const resenaController = require("../controllers/resena.controller");
const categoriaController = require("../controllers/categoria.controller");
const agendaController = require("../controllers/agenda.controller");
const estadisticaController = require("../controllers/estadistica.controller");
const rankingController = require("../controllers/ranking.controller");
const { authenticateToken, requireRole } = require("../middlewares/auth");

// Rutas CRUD de /api/eventos
const router = Router();
const onlyAdmin = [authenticateToken, requireRole("ADMIN")];

router.get("/", eventoController.list);
router.get("/buscar", categoriaController.buscarEventos);
router.get("/ranking", rankingController.ranking); // Taller U2 · Tarjeta C · antes de /:id
router.get("/:id", eventoController.getById);
router.post("/", onlyAdmin, eventoController.create);
router.post("/lote", onlyAdmin, eventoController.createMany);
router.put("/:id", onlyAdmin, eventoController.update);
router.delete("/:id", onlyAdmin, eventoController.remove);
router.get("/:id/resenas", resenaController.listByEvento);
router.post("/:id/resenas", authenticateToken, resenaController.create);
router.get("/:id/agendas", agendaController.listByEvento);
router.get("/:id/agendas/resumen", estadisticaController.resumenPorEvento); // Taller U2 · Tarjeta B
router.put("/:id/categorias", onlyAdmin, categoriaController.setEventoCategorias);

module.exports = router;

const { Router } = require("express");
const agendaController = require("../controllers/agenda.controller");
const interaccionController = require("../controllers/interaccion.controller");
const estadisticaController = require("../controllers/estadistica.controller");
const { authenticateToken } = require("../middlewares/auth");

const router = Router();

router.get("/", agendaController.list);
router.get("/estadisticas/mensual", estadisticaController.porPeriodo); // Taller U2 · Tarjeta B · antes de /:id
router.get("/:id", agendaController.getById);
router.post("/", authenticateToken, agendaController.create);
router.patch("/:id", authenticateToken, agendaController.update);
router.delete("/:id", authenticateToken, agendaController.remove);

// Taller U2 · Tarjeta A · respuestas embebidas y marcas de «útil» (todas requieren token)
router.post("/:id/respuestas", authenticateToken, interaccionController.responder);
router.delete("/:id/respuestas/:respuestaId", authenticateToken, interaccionController.borrarRespuesta);
router.put("/:id/util", authenticateToken, interaccionController.marcarUtil);
router.delete("/:id/util", authenticateToken, interaccionController.desmarcarUtil);

module.exports = router;

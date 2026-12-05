const { Router } = require("express");
const agendaController = require("../controllers/agenda.controller");
const { authenticateToken } = require("../middlewares/auth");

const router = Router();

router.get("/", agendaController.list);
router.get("/:id", agendaController.getById);
router.post("/", authenticateToken, agendaController.create);
router.patch("/:id", authenticateToken, agendaController.update);
router.delete("/:id", authenticateToken, agendaController.remove);

module.exports = router;

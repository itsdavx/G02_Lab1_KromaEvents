const { Router } = require("express");
const meController = require("../controllers/me.controller");
const rankingController = require("../controllers/ranking.controller");
const { authenticateToken } = require("../middlewares/auth");

const router = Router();
router.use(authenticateToken);

router.get("/", meController.getMe);
router.patch("/", meController.updateMe);
router.patch("/password", meController.changePassword);
router.get("/agendas", rankingController.misAgendas); // Taller U2 · Tarjeta C

module.exports = router;

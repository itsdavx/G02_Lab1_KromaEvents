const { Router } = require("express");
const favoritoController = require("../controllers/favorito.controller");
const { authenticateToken } = require("../middlewares/auth");

// Taller U2 · Tarjeta D · /api/favoritos · todas las rutas son del usuario autenticado (401 sin token)
const router = Router();
router.use(authenticateToken);

router.post("/", favoritoController.agregar);
router.get("/", favoritoController.listar);
router.delete("/:eventoId", favoritoController.quitar);

module.exports = router;

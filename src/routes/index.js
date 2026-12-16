const { Router } = require("express");
const authRoutes = require("./auth.routes");
const eventoRoutes = require("./evento.routes");
const reservaRoutes = require("./reserva.routes");
const adminRoutes = require("./admin.routes");
const resenaRoutes = require("./resena.routes");
const categoriaRoutes = require("./categoria.routes");
const meRoutes = require("./me.routes");
const agendaRoutes = require("./agenda.routes");
const favoritoRoutes = require("./favorito.routes");

// Monta cada recurso bajo su prefijo dentro de /api
const router = Router();

router.use("/auth", authRoutes);
router.use("/eventos", eventoRoutes);
router.use("/reservas", reservaRoutes);
router.use("/admin", adminRoutes);
router.use("/resenas", resenaRoutes);
router.use("/categorias", categoriaRoutes);
router.use("/me", meRoutes);
router.use("/agendas", agendaRoutes); // Unidad 2 · MongoDB
router.use("/favoritos", favoritoRoutes); // Taller U2 · Tarjeta D

module.exports = router;

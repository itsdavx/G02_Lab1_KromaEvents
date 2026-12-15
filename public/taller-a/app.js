// Taller U2 · Tarjeta A · Frontend básico (JS sin dependencias)
// Usa los endpoints de la tarjeta: POST/DELETE respuestas y PUT/DELETE util,
// más login, lista y detalle de agendas para poder probarlos.
// Todo texto que viene de la API se pinta con textContent (nunca innerHTML): una respuesta con <script> no se ejecuta.

const $ = (id) => document.getElementById(id);
const LIMIT = 8;

const state = {
  token: sessionStorage.getItem("kroma.token"),
  user: null, // { id, role } leído del JWT
  page: 1,
  pages: 1,
  sort: "-createdAt",
  selectedId: null,
  agenda: null,
};

// ---------- Utilidades ----------

const decodeJwt = (token) => {
  try {
    const base64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(base64));
  } catch {
    return null;
  }
};

const el = (tag, { className, text, attrs } = {}, children = []) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  if (attrs) Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
  children.forEach((c) => node.append(c));
  return node;
};

const formatDate = (iso) =>
  iso ? new Date(iso).toLocaleString("es-EC", { dateStyle: "medium", timeStyle: "short" }) : "";

// ---------- Cliente HTTP: toda petición pasa por aquí y se muestra en el panel ----------

const api = async (method, path, body) => {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (state.token) headers.Authorization = `Bearer ${state.token}`;

  let status = 0;
  let data = null;
  try {
    const res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    status = res.status;
    const text = await res.text();
    data = text ? JSON.parse(text) : null;
  } catch (err) {
    data = { error: "No se pudo conectar con la API", detalle: err.message };
  }
  showHttp(method, path, status, data);
  return { ok: status >= 200 && status < 300, status, data };
};

const showHttp = (method, path, status, data) => {
  const line = $("http-line");
  line.replaceChildren(
    `${method} ${path} → `,
    el("span", { className: `status status-${String(status)[0]}`, text: status || "sin respuesta" })
  );
  $("http-body").textContent = status === 204 ? "(204 sin cuerpo)" : JSON.stringify(data, null, 2);
  const log = $("http-log");
  log.prepend(el("li", { text: `${status} ${method} ${path}` }));
  while (log.children.length > 10) log.lastChild.remove();
};

const errorText = (data) =>
  data?.errors?.map((e) => e.mensaje).join(" · ") ?? data?.error ?? "Ocurrió un error";

// ---------- Sesión ----------

const renderSession = () => {
  state.user = state.token ? decodeJwt(state.token) : null;
  const logged = Boolean(state.user);
  $("session-text").textContent = logged ? `Usuario #${state.user.id} · ${state.user.role}` : "Sin sesión";
  $("logout").hidden = !logged;
  $("login-panel").hidden = logged;
};

$("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const { ok, data } = await api("POST", "/api/auth/login", {
    email: $("email").value,
    password: $("password").value,
  });
  if (!ok) return;
  state.token = data.token;
  sessionStorage.setItem("kroma.token", data.token);
  $("password").value = "";
  renderSession();
  if (state.selectedId) loadDetail(state.selectedId);
});

$("logout").addEventListener("click", () => {
  state.token = null;
  sessionStorage.removeItem("kroma.token");
  renderSession();
  if (state.selectedId) loadDetail(state.selectedId);
});

// ---------- Lista de agendas (GET /api/agendas) ----------

const loadList = async () => {
  const qs = new URLSearchParams({ page: state.page, limit: LIMIT, sort: state.sort });
  const { ok, data } = await api("GET", `/api/agendas?${qs}`);
  const list = $("agenda-list");
  if (!ok) {
    list.replaceChildren(el("li", { className: "empty", text: errorText(data) }));
    return;
  }
  state.pages = Math.max(1, data.pages);
  $("page-info").textContent = `Página ${data.page} de ${state.pages} · ${data.total} agendas`;
  $("prev").disabled = state.page <= 1;
  $("next").disabled = state.page >= state.pages;

  if (data.data.length === 0) {
    list.replaceChildren(el("li", { className: "empty", text: "No hay agendas." }));
    return;
  }
  list.replaceChildren(
    ...data.data.map((a) => {
      const btn = el("button", { attrs: { type: "button", "aria-current": String(a._id === state.selectedId) } }, [
        el("span", { className: "item-title", text: a.titulo }),
        el("span", {
          className: "item-meta",
          text: `${a.evento?.nombre ?? "Evento eliminado"} · ${a.tipo} · ★ ${a.totalUtil ?? 0} útil · ${a.respuestas?.length ?? 0} respuestas`,
        }),
      ]);
      btn.addEventListener("click", () => {
        state.selectedId = a._id;
        list.querySelectorAll("button").forEach((b) => b.setAttribute("aria-current", "false"));
        btn.setAttribute("aria-current", "true");
        loadDetail(a._id);
      });
      return el("li", {}, [btn]);
    })
  );
};

$("sort").addEventListener("change", (e) => {
  state.sort = e.target.value;
  state.page = 1;
  loadList();
});
$("prev").addEventListener("click", () => { state.page -= 1; loadList(); });
$("next").addEventListener("click", () => { state.page += 1; loadList(); });

// ---------- Detalle (GET /api/agendas/:id) ----------

const loadDetail = async (id) => {
  const { ok, data } = await api("GET", `/api/agendas/${id}`);
  if (!ok) return;
  state.agenda = data;
  renderDetail();
};

const renderDetail = () => {
  const a = state.agenda;
  $("detail-empty").hidden = Boolean(a);
  $("detail").hidden = !a;
  if (!a) return;

  const me = state.user;
  const esMia = me && a.creadoPor === me.id;
  const marcada = me && (a.utilPor ?? []).includes(me.id);

  $("d-titulo").textContent = a.titulo;
  $("d-meta").textContent = `${a.tipo} · horario ${a.horario ?? "—"} · evento #${a.eventoId} · creada por usuario #${a.creadoPor ?? "—"}`;
  $("d-util").textContent = a.totalUtil ?? (a.utilPor ?? []).length;

  const toggle = $("util-toggle");
  toggle.textContent = marcada ? "Quitar «útil»" : "Marcar como útil";
  toggle.disabled = !me;
  $("util-hint").textContent = !me
    ? "Inicia sesión para marcarla."
    : esMia
      ? "Es tu agenda: la API responde 403 si intentas marcarla."
      : "";

  const respuestas = a.respuestas ?? [];
  $("d-count").textContent = respuestas.length;
  $("reply-list").replaceChildren(
    ...(respuestas.length
      ? respuestas.map((r) => {
          const head = el("div", { className: "reply-head" }, [
            el("span", { text: `${r.autor} · ${formatDate(r.createdAt)}` }),
          ]);
          if (me) {
            const puede = r.userId === me.id || me.role === "ADMIN";
            const del = el("button", {
              className: "btn btn-danger",
              text: "Borrar",
              attrs: { type: "button", title: puede ? "Borrar respuesta" : "No es tuya: la API responderá 403" },
            });
            del.addEventListener("click", () => borrarRespuesta(r._id));
            head.append(del);
          }
          return el("li", { className: "reply" }, [head, el("p", { className: "reply-text", text: r.texto })]);
        })
      : [el("li", { className: "empty", text: "Aún no hay respuestas." })])
  );
  $("reply-form").hidden = !me;
};

// ---------- Endpoints de la tarjeta A ----------

// POST /api/agendas/:id/respuestas
$("reply-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const texto = $("reply-text").value;
  const { ok } = await api("POST", `/api/agendas/${state.selectedId}/respuestas`, { texto });
  if (!ok) return;
  $("reply-text").value = "";
  updateCounter();
  await loadDetail(state.selectedId);
  loadList();
});

// DELETE /api/agendas/:id/respuestas/:respuestaId
const borrarRespuesta = async (respuestaId) => {
  const { ok } = await api("DELETE", `/api/agendas/${state.selectedId}/respuestas/${respuestaId}`);
  if (!ok) return;
  await loadDetail(state.selectedId);
  loadList();
};

// PUT /api/agendas/:id/util  ·  DELETE /api/agendas/:id/util
$("util-toggle").addEventListener("click", async () => {
  const marcada = (state.agenda.utilPor ?? []).includes(state.user?.id);
  const { ok } = await api(marcada ? "DELETE" : "PUT", `/api/agendas/${state.selectedId}/util`);
  if (!ok) return;
  await loadDetail(state.selectedId);
  loadList();
});

const updateCounter = () => {
  const n = $("reply-text").value.trim().length;
  const counter = $("reply-counter");
  counter.textContent = `${n} / 300`;
  counter.style.color = n > 0 && (n < 3 || n > 300) ? "var(--error)" : "";
};
$("reply-text").addEventListener("input", updateCounter);

// ---------- Inicio ----------
renderSession();
loadList();

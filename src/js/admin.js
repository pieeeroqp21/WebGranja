import { escapeHtml } from "./config.js";
import {
  getHealthApi,
  getProductosApi,
  crearProductoApi,
  actualizarProductoApi,
  eliminarProductoApi,
  getPromocionesApi,
  crearPromoApi,
  actualizarPromoApi,
  eliminarPromoApi,
  getResenasApi,
  eliminarResenaApi,
  getPedidosApi,
  actualizarEstadoPedidoApi,
  getReservasApi,
  actualizarEstadoReservaApi,
  eliminarReservaApi,
} from "./apiClient.js";
import { obtenerSesionLocal, cerrarSesionLocal } from "./auth.js";
import { parsearItemsPedido } from "./pedidos.js";

// ==========================================
// GUARD DE ACCESO ADMINISTRADOR
// ==========================================
const sesion = obtenerSesionLocal();
if (!sesion) {
  alert("Debes iniciar sesión con tu cuenta de Administrador.");
  window.location.href = "/login.html";
} else if (sesion.rol !== "admin") {
  alert("Acceso denegado: Esta vista es exclusiva para el Administrador.");
  window.location.href = "/index.html";
}

const btnLogoutAdmin = document.querySelector("#btn-logout-admin");
if (btnLogoutAdmin) {
  btnLogoutAdmin.onclick = () => {
    cerrarSesionLocal();
    window.location.href = "/index.html";
  };
}

// Salud de la infraestructura
async function cargarSalud() {
  const badge = document.querySelector("#admin-health-badge");
  if (!badge) return;
  try {
    const h = await getHealthApi();
    const nube =
      typeof h?.baseDeDatosNube === "string" &&
      h.baseDeDatosNube.includes("Conectado");
    badge.textContent = nube
      ? "🟢 API .NET + SQLite + Firebase"
      : "🟢 API .NET + SQLite Activa";
  } catch {
    badge.textContent = "🔴 API Desconectada";
  }
}
cargarSalud();

// ==========================================
// 1. GESTIÓN DE PLATOS (CRUD COMPLETO)
// ==========================================
const formProducto = document.querySelector("#form-producto");
const listaAdmin = document.querySelector("#lista-admin");
const inputBuscarPlato = document.querySelector("#admin-buscar-plato");
const btnGuardarPlato = document.querySelector("#btn-guardar-plato");
const btnCancelarEdicion = document.querySelector("#btn-cancelar-edicion");

let productosCache = [];
let idEdicion = null;

function sugerirCodigo(lista) {
  const siguiente = (lista?.length || 0) + 1;
  return `GRJ-${String(siguiente).padStart(3, "0")}`;
}

function cancelarEdicion() {
  idEdicion = null;
  if (formProducto) formProducto.reset();
  const stockInput = document.querySelector("#stock");
  const descInput = document.querySelector("#descuento");
  const codInput = document.querySelector("#codigo");
  if (stockInput) stockInput.value = 25;
  if (descInput) descInput.value = 0;
  if (codInput) codInput.value = sugerirCodigo(productosCache);
  if (btnGuardarPlato) btnGuardarPlato.textContent = "Guardar en la Carta";
  if (btnCancelarEdicion) btnCancelarEdicion.style.display = "none";
}

if (btnCancelarEdicion) {
  btnCancelarEdicion.onclick = cancelarEdicion;
}

function renderizarListaPlatos() {
  if (!listaAdmin) return;
  const filtro = (inputBuscarPlato?.value || "").trim().toLowerCase();
  const lista = filtro
    ? productosCache.filter(
        (p) =>
          (p.nombre || "").toLowerCase().includes(filtro) ||
          (p.codigo || "").toLowerCase().includes(filtro) ||
          (p.categoria || "").toLowerCase().includes(filtro)
      )
    : productosCache;

  listaAdmin.innerHTML = "";
  if (lista.length === 0) {
    listaAdmin.innerHTML = "<p style='color:#777;'>No hay platos que coincidan.</p>";
    return;
  }

  lista.forEach((item) => {
    const div = document.createElement("div");
    div.style.cssText =
      "display:flex; gap:10px; align-items:center; border-bottom:1px solid #eee; padding:10px 0;";
    div.innerHTML = `
      <img src="${escapeHtml(item.imagen || "")}" style="width:55px; height:55px; object-fit:cover; border-radius:6px;" onerror="this.src='https://placehold.co/60x60?text=Plato'" />
      <div style="flex:1;">
        <strong>${escapeHtml(item.nombre)}</strong> <small style="color:#64748b;">(${escapeHtml(item.codigo)} · ${escapeHtml(item.categoria)})</small><br>
        <span style="color:#d90429; font-weight:bold;">S/ ${Number(item.precio).toFixed(2)}</span>
        <small style="color:#475569; margin-left:6px;">Stock: ${item.stock ?? 0}${item.descuento > 0 ? ` · -${item.descuento}%` : ""}</small>
      </div>
      <div style="display:flex; gap:5px;">
        <button class="btn-mini btn-editar" data-id="${item.id}">Editar</button>
        <button class="btn-mini btn-borrar" data-id="${item.id}">Eliminar</button>
      </div>
    `;
    listaAdmin.appendChild(div);
  });

  listaAdmin.querySelectorAll(".btn-editar").forEach((btn) => {
    btn.onclick = () => {
      const prod = productosCache.find((p) => p.id === Number(btn.dataset.id));
      if (!prod) return;
      idEdicion = prod.id;
      document.querySelector("#codigo").value = prod.codigo || "";
      document.querySelector("#nombre").value = prod.nombre || "";
      document.querySelector("#categoria").value = prod.categoria || "Broaster";
      document.querySelector("#porcion").value = prod.porcion || "";
      document.querySelector("#precio").value = prod.precio ?? 0;
      document.querySelector("#stock").value = prod.stock ?? 25;
      document.querySelector("#descuento").value = prod.descuento ?? 0;
      document.querySelector("#imagen").value = prod.imagen || "";
      document.querySelector("#descripcion").value = prod.descripcion || "";

      if (btnGuardarPlato) btnGuardarPlato.textContent = "Actualizar Plato";
      if (btnCancelarEdicion) btnCancelarEdicion.style.display = "inline-block";
      formProducto?.scrollIntoView({ behavior: "smooth", block: "center" });
    };
  });

  listaAdmin.querySelectorAll(".btn-borrar").forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm("¿Eliminar este plato de la carta?")) return;
      try {
        await eliminarProductoApi(btn.dataset.id);
        await cargarPlatos();
      } catch (err) {
        alert("Error al eliminar: " + err.message);
      }
    };
  });
}

async function cargarPlatos() {
  try {
    const data = await getProductosApi();
    productosCache = Array.isArray(data) ? data : [];
    const kpiPlatos = document.querySelector("#kpi-platos");
    if (kpiPlatos) kpiPlatos.textContent = productosCache.length;
    const codInput = document.querySelector("#codigo");
    if (codInput && !idEdicion && !codInput.value) {
      codInput.value = sugerirCodigo(productosCache);
    }
    renderizarListaPlatos();
  } catch (err) {
    if (listaAdmin) {
      listaAdmin.innerHTML = `<p style="color:#d90429;">Error cargando platos: ${escapeHtml(err.message)}</p>`;
    }
  }
}

if (inputBuscarPlato) {
  inputBuscarPlato.addEventListener("input", renderizarListaPlatos);
}

if (formProducto) {
  formProducto.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      codigo: document.querySelector("#codigo").value.trim().toUpperCase(),
      nombre: document.querySelector("#nombre").value.trim(),
      categoria: document.querySelector("#categoria").value,
      porcion: document.querySelector("#porcion").value.trim(),
      precio: parseFloat(document.querySelector("#precio").value),
      stock: parseInt(document.querySelector("#stock").value, 10) || 0,
      descuento: parseInt(document.querySelector("#descuento").value, 10) || 0,
      imagen: document.querySelector("#imagen").value.trim(),
      descripcion: document.querySelector("#descripcion").value.trim(),
      disponible: (parseInt(document.querySelector("#stock").value, 10) || 0) > 0,
    };

    try {
      if (idEdicion) {
        await actualizarProductoApi(idEdicion, payload);
        alert("¡Plato actualizado con éxito!");
      } else {
        await crearProductoApi(payload);
        alert("¡Plato guardado con éxito!");
      }
      cancelarEdicion();
      await cargarPlatos();
    } catch (error) {
      alert("Error al guardar: " + error.message);
    }
  });
}

// ==========================================
// 2. GESTIÓN DE PROMOCIONES Y CUPONES
// ==========================================
const formPromo = document.querySelector("#form-promo");
const listaPromos = document.querySelector("#lista-promos");

async function cargarPromociones() {
  if (!listaPromos) return;
  try {
    const promos = await getPromocionesApi();
    listaPromos.innerHTML = "";
    if (!promos || promos.length === 0) {
      listaPromos.innerHTML = "<p style='color:#777;'>No hay promociones registradas.</p>";
      return;
    }

    promos.forEach((promo) => {
      const div = document.createElement("div");
      div.style.cssText =
        "display:flex; justify-content:space-between; align-items:center; gap:10px; border-bottom:1px solid #eee; padding:8px 0;";
      div.innerHTML = `
        <div style="flex:1;">
          <strong style="color:#e65100;">${escapeHtml(promo.titulo)}</strong>
          ${promo.codigoCupon ? `<span style="background:#fff3cd; color:#856404; padding:2px 6px; border-radius:4px; font-size:0.75rem; font-weight:700; margin-left:6px;">${escapeHtml(promo.codigoCupon)} (-${promo.porcentajeDescuento}%)</span>` : ""}
          <span style="font-size:0.75rem; font-weight:700; margin-left:6px; color:${promo.activa ? "#2b9348" : "#64748b"};">${promo.activa ? "● Activa" : "○ Pausada"}</span>
          <p style="margin:2px 0 0; color:#555; font-size:0.82rem;">${escapeHtml(promo.detalle)}</p>
        </div>
        <div style="display:flex; gap:5px;">
          <button class="btn-mini btn-toggle">${promo.activa ? "Pausar" : "Activar"}</button>
          <button class="btn-mini btn-borrar">Eliminar</button>
        </div>
      `;
      div.querySelector(".btn-toggle").onclick = async () => {
        await actualizarPromoApi(promo.id, { ...promo, activa: !promo.activa });
        await cargarPromociones();
      };
      div.querySelector(".btn-borrar").onclick = async () => {
        if (confirm("¿Eliminar esta promoción?")) {
          await eliminarPromoApi(promo.id);
          await cargarPromociones();
        }
      };
      listaPromos.appendChild(div);
    });
  } catch (err) {
    listaPromos.innerHTML = `<p style="color:#d90429;">Error: ${escapeHtml(err.message)}</p>`;
  }
}

if (formPromo) {
  formPromo.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await crearPromoApi({
        titulo: document.querySelector("#promo-titulo").value.trim(),
        detalle: document.querySelector("#promo-detalle").value.trim(),
        codigoCupon: document.querySelector("#promo-cupon").value.trim().toUpperCase(),
        porcentajeDescuento:
          parseInt(document.querySelector("#promo-descuento").value, 10) || 0,
        vigencia: document.querySelector("#promo-vigencia").value.trim(),
        activa: true,
      });
      formPromo.reset();
      document.querySelector("#promo-descuento").value = 10;
      alert("¡Promoción publicada!");
      await cargarPromociones();
    } catch (error) {
      alert("Error: " + error.message);
    }
  });
}

// ==========================================
// 3. GESTIÓN DE RESEÑAS
// ==========================================
const listaResenas = document.querySelector("#lista-resenas");

async function cargarResenas() {
  if (!listaResenas) return;
  try {
    const resenas = await getResenasApi();
    listaResenas.innerHTML = "";
    if (!resenas || resenas.length === 0) {
      listaResenas.innerHTML = "<p style='color:#777;'>No hay opiniones registradas.</p>";
      return;
    }

    resenas.forEach((r) => {
      const div = document.createElement("div");
      div.style.cssText =
        "display:flex; justify-content:space-between; align-items:center; gap:10px; border-bottom:1px solid #eee; padding:8px 0;";
      div.innerHTML = `
        <div>
          <strong>${escapeHtml(r.nombre)}</strong> - <span>${"⭐".repeat(r.estrellas || 5)}</span>
          <p style="margin:2px 0 0; color:#555; font-size:0.85rem;">${escapeHtml(r.comentario)}</p>
        </div>
        <button class="btn-mini btn-borrar">Eliminar</button>
      `;
      div.querySelector(".btn-borrar").onclick = async () => {
        if (confirm("¿Eliminar esta opinión?")) {
          await eliminarResenaApi(r.id);
          await cargarResenas();
        }
      };
      listaResenas.appendChild(div);
    });
  } catch (err) {
    listaResenas.innerHTML = `<p style="color:#d90429;">Error: ${escapeHtml(err.message)}</p>`;
  }
}

// ==========================================
// 4. BANDEJA GENERAL DE PEDIDOS Y VENTAS
// ==========================================
const listaPedidosAdmin = document.querySelector("#lista-pedidos-admin");
const ESTADOS_PEDIDO = [
  "Pendiente",
  "En Preparación",
  "En Camino",
  "Entregado",
  "Cancelado",
];

async function cargarPedidos() {
  if (!listaPedidosAdmin) return;
  try {
    const pedidos = await getPedidosApi();
    const kpiPedidos = document.querySelector("#kpi-pedidos");
    const kpiIngresos = document.querySelector("#kpi-ingresos");
    if (kpiPedidos) kpiPedidos.textContent = pedidos.length;
    if (kpiIngresos) {
      const suma = pedidos
        .filter((p) => p.estado !== "Cancelado")
        .reduce((acc, p) => acc + Number(p.total || 0), 0);
      kpiIngresos.textContent = `S/ ${suma.toFixed(2)}`;
    }

    listaPedidosAdmin.innerHTML = "";
    if (!pedidos || pedidos.length === 0) {
      listaPedidosAdmin.innerHTML = "<p style='color:#777;'>No hay ventas ni pedidos registrados aún.</p>";
      return;
    }

    pedidos.forEach((p) => {
      const fecha = p.fecha ? new Date(p.fecha).toLocaleString("es-PE") : "";
      const items = parsearItemsPedido(p);
      const detalleItems = items
        .map((i) => `${Number(i.cantidad)}x ${escapeHtml(i.nombre)}`)
        .join(", ");

      const div = document.createElement("div");
      div.style.cssText =
        "border-bottom:1px solid #eee; padding:12px 0; font-size:0.9rem;";
      div.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; font-weight:bold;">
          <span style="color:#d90429;">📄 ${escapeHtml(p.nroBoleta || "S/N")}</span>
          <div style="display:flex; align-items:center; gap:8px;">
            <select class="select-estado-pedido" style="width:auto; padding:4px 8px; font-size:0.82rem;">
              ${ESTADOS_PEDIDO.map(
                (est) =>
                  `<option value="${est}" ${p.estado === est ? "selected" : ""}>${est}</option>`
              ).join("")}
            </select>
          </div>
        </div>
        <div><strong>Cliente:</strong> ${escapeHtml(p.clienteNombre || "Anónimo")} (${escapeHtml(p.clienteEmail || "")}) · <strong>Tel:</strong> ${escapeHtml(p.telefono || "-")}</div>
        <div><small style="color:#475569;"><strong>Entrega:</strong> ${escapeHtml(p.tipoEntrega || "Delivery")} (${escapeHtml(p.direccion || "-")}) · <strong>Pago:</strong> ${escapeHtml(p.metodoPago || "-")}</small></div>
        <div><small style="color:#555;"><strong>Detalle:</strong> ${detalleItems || "Sin ítems"}</small></div>
        <div style="display:flex; justify-content:space-between; margin-top:4px;">
          <small style="color:#888;">${escapeHtml(fecha)}</small>
          <strong>Total: S/ ${Number(p.total || 0).toFixed(2)}</strong>
        </div>
      `;

      const selectEstado = div.querySelector(".select-estado-pedido");
      selectEstado.onchange = async () => {
        try {
          await actualizarEstadoPedidoApi(p.nroBoleta, selectEstado.value);
          await cargarPedidos();
        } catch (err) {
          alert("Error cambiando estado: " + err.message);
        }
      };

      listaPedidosAdmin.appendChild(div);
    });
  } catch (err) {
    listaPedidosAdmin.innerHTML = `<p style="color:#d90429;">Error: ${escapeHtml(err.message)}</p>`;
  }
}

// ==========================================
// 5. GESTIÓN DE RESERVAS DE MESAS
// ==========================================
const listaReservasAdmin = document.querySelector("#lista-reservas-admin");
const ESTADOS_RESERVA = ["Confirmada", "Atendida", "Cancelada"];

async function cargarReservas() {
  if (!listaReservasAdmin) return;
  try {
    const reservas = await getReservasApi();
    const kpiReservas = document.querySelector("#kpi-reservas");
    if (kpiReservas) kpiReservas.textContent = reservas.length;

    listaReservasAdmin.innerHTML = "";
    if (!reservas || reservas.length === 0) {
      listaReservasAdmin.innerHTML = "<p style='color:#777;'>No hay reservas registradas aún.</p>";
      return;
    }

    reservas.forEach((r) => {
      const div = document.createElement("div");
      div.style.cssText =
        "border-bottom:1px solid #eee; padding:10px 0; font-size:0.9rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;";
      div.innerHTML = `
        <div>
          <strong style="color:#0f766e;">🍽️ ${escapeHtml(r.codigo)}</strong> · <strong>${escapeHtml(r.nombreCliente)}</strong> (${escapeHtml(r.telefono)})<br>
          <small style="color:#475569;">📅 ${escapeHtml(r.fecha)} · 🕒 ${escapeHtml(r.hora)} · 👥 ${Number(r.personas)} personas · 📍 ${escapeHtml(r.zona)}</small>
          ${r.notas ? `<br><small style="color:#64748b;">Notas: ${escapeHtml(r.notas)}</small>` : ""}
        </div>
        <div style="display:flex; align-items:center; gap:6px;">
          <select class="select-estado-reserva" style="width:auto; padding:4px 8px; font-size:0.82rem;">
            ${ESTADOS_RESERVA.map(
              (est) =>
                `<option value="${est}" ${r.estado === est ? "selected" : ""}>${est}</option>`
            ).join("")}
          </select>
          <button class="btn-mini btn-borrar">Eliminar</button>
        </div>
      `;

      const sel = div.querySelector(".select-estado-reserva");
      sel.onchange = async () => {
        await actualizarEstadoReservaApi(r.codigo, sel.value);
        await cargarReservas();
      };
      div.querySelector(".btn-borrar").onclick = async () => {
        if (confirm("¿Eliminar esta reserva?")) {
          await eliminarReservaApi(r.codigo);
          await cargarReservas();
        }
      };

      listaReservasAdmin.appendChild(div);
    });
  } catch (err) {
    listaReservasAdmin.innerHTML = `<p style="color:#d90429;">Error: ${escapeHtml(err.message)}</p>`;
  }
}

// Carga inicial del panel
cargarPlatos();
cargarPromociones();
cargarResenas();
cargarPedidos();
cargarReservas();
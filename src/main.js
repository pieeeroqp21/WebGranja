import { db, auth } from "./js/firebase.js";
import { collection, getDocs } from "firebase/firestore";
import { onAuthStateChanged, signOut } from "firebase/auth";
import {
  CATEGORIAS_MENU,
  NEGOCIO_CONFIG,
  escapeHtml,
} from "./js/config.js";
import {
  getHealthApi,
  getProductosApi,
  getPromocionesApi,
  validarCuponApi,
  getResenasApi,
  crearResenaApi,
  crearReservaApi,
} from "./js/apiClient.js";
import { cacheGuardar, cacheObtener, openLocalDb } from "./js/dbLocal.js";
import {
  obtenerSesionLocal,
  cerrarSesionLocal,
  guardarSesionLocal,
} from "./js/auth.js";
import {
  registrarPedido,
  imprimirBoleta,
  cargarHistorialCliente,
} from "./js/pedidos.js";

// Inicializar IndexedDB en el navegador
openLocalDb().catch(() => {});

// ==========================================
// 1. ESTADO DE SESIÓN, SALUD API Y NAVEGACIÓN
// ==========================================
const navLogin = document.querySelector("#nav-login");
const navUser = document.querySelector("#nav-user");
const navLogout = document.querySelector("#nav-logout");
const navAdmin = document.querySelector("#nav-admin");
const seccionHistorial = document.querySelector("#seccion-historial");
const contenedorHistorial = document.querySelector("#contenedor-historial");
const apiStatusBadge = document.querySelector("#api-status-badge");

let usuarioSesion = obtenerSesionLocal();

function aplicarEstadoSesion(sesion) {
  usuarioSesion = sesion;

  if (sesion) {
    if (navLogin) navLogin.style.display = "none";
    if (navLogout) navLogout.style.display = "inline-block";
    if (navUser) {
      navUser.textContent = `Hola, ${sesion.nombre || sesion.email}`;
      navUser.style.display = "inline-block";
    }
    if (navAdmin) {
      navAdmin.style.display = sesion.rol === "admin" ? "inline-block" : "none";
    }
    if (seccionHistorial) seccionHistorial.style.display = "block";
    if (contenedorHistorial) {
      cargarHistorialCliente(contenedorHistorial, sesion);
    }

    // Autocompletar campos útiles para el cliente
    const telEl = document.querySelector("#checkout-telefono");
    const dirEl = document.querySelector("#checkout-direccion");
    const resenaNombre = document.querySelector("#resena-nombre");
    const resNombre = document.querySelector("#res-nombre");
    const resTel = document.querySelector("#res-telefono");

    if (telEl && !telEl.value && sesion.telefono) telEl.value = sesion.telefono;
    if (dirEl && !dirEl.value && sesion.direccion) dirEl.value = sesion.direccion;
    if (resenaNombre && !resenaNombre.value && sesion.nombre)
      resenaNombre.value = sesion.nombre;
    if (resNombre && !resNombre.value && sesion.nombre)
      resNombre.value = sesion.nombre;
    if (resTel && !resTel.value && sesion.telefono)
      resTel.value = sesion.telefono;
  } else {
    if (navLogin) navLogin.style.display = "inline-block";
    if (navUser) navUser.style.display = "none";
    if (navLogout) navLogout.style.display = "none";
    if (navAdmin) navAdmin.style.display = "none";
    if (seccionHistorial) seccionHistorial.style.display = "none";
  }
}

aplicarEstadoSesion(usuarioSesion);

// Compatibilidad si existe sesión activa previa en Firebase Auth
onAuthStateChanged(auth, (fbUser) => {
  if (fbUser && !obtenerSesionLocal()) {
    const sesionFb = {
      id: fbUser.uid,
      nombre: fbUser.displayName || fbUser.email,
      email: fbUser.email,
      rol: "cliente",
      source: "firebase",
    };
    guardarSesionLocal(sesionFb);
    aplicarEstadoSesion(sesionFb);
  }
});

if (navLogout) {
  navLogout.addEventListener("click", async () => {
    cerrarSesionLocal();
    try {
      await signOut(auth);
    } catch {
      // Ignorar si no había sesión Firebase
    }
    window.location.reload();
  });
}

async function verificarSaludApi() {
  if (!apiStatusBadge) return;
  try {
    const health = await getHealthApi();
    const nubeActiva =
      typeof health?.baseDeDatosNube === "string" &&
      health.baseDeDatosNube.includes("Conectado");
    apiStatusBadge.textContent = nubeActiva
      ? "🟢 API .NET + Firebase"
      : "🟢 API .NET + SQLite";
  } catch {
    apiStatusBadge.textContent = "🟡 Modo Local Resiliente";
  }
}
verificarSaludApi();

// ==========================================
// 2. CARRITO DE COMPRAS, CUPONES Y DRAWER
// ==========================================
let carrito = [];
let cuponAplicado = null; // { codigoCupon, porcentajeDescuento }

try {
  const guardado = localStorage.getItem("carrito_granja");
  if (guardado) carrito = JSON.parse(guardado);
} catch {
  carrito = [];
}

const drawer = document.querySelector("#drawer-carrito");
const btnVerCarrito = document.querySelector("#btn-ver-carrito");
const btnCerrarCarrito = document.querySelector("#btn-cerrar-carrito");
const selectEntrega = document.querySelector("#checkout-entrega");
const wrapDireccion = document.querySelector("#wrap-direccion");

if (btnVerCarrito && drawer)
  btnVerCarrito.onclick = () => drawer.classList.add("abierto");
if (btnCerrarCarrito && drawer)
  btnCerrarCarrito.onclick = () => drawer.classList.remove("abierto");

if (selectEntrega && wrapDireccion) {
  selectEntrega.addEventListener("change", () => {
    wrapDireccion.style.display =
      selectEntrega.value === "Delivery" ? "block" : "none";
  });
}

function calcularTotalesCarrito() {
  const subtotalBruto = carrito.reduce(
    (acc, item) => acc + Number(item.precio) * Number(item.cantidad),
    0
  );
  const porcentaje = cuponAplicado ? Number(cuponAplicado.porcentajeDescuento || 0) : 0;
  const descuento = Number(((subtotalBruto * porcentaje) / 100).toFixed(2));
  const totalPagar = Math.max(0, Number((subtotalBruto - descuento).toFixed(2)));
  return { subtotalBruto, descuento, totalPagar };
}

function actualizarVistaCarrito() {
  const cartItems = document.querySelector("#cart-items");
  const cartTotal = document.querySelector("#cart-total");
  const cartCount = document.querySelector("#cart-count");
  const cartDescRow = document.querySelector("#cart-descuento-row");
  const cartDesc = document.querySelector("#cart-descuento");

  const totalUnidades = carrito.reduce((acc, item) => acc + item.cantidad, 0);
  const { descuento, totalPagar } = calcularTotalesCarrito();

  if (cartCount) cartCount.textContent = totalUnidades;
  if (cartTotal) cartTotal.textContent = `S/ ${totalPagar.toFixed(2)}`;

  if (cartDescRow && cartDesc) {
    if (descuento > 0) {
      cartDescRow.style.display = "flex";
      cartDesc.textContent = `- S/ ${descuento.toFixed(2)}`;
    } else {
      cartDescRow.style.display = "none";
    }
  }

  localStorage.setItem("carrito_granja", JSON.stringify(carrito));

  if (!cartItems) return;

  if (carrito.length === 0) {
    cartItems.innerHTML =
      '<p style="text-align:center; color:#888;">Tu carrito está vacío.</p>';
    return;
  }

  cartItems.innerHTML = "";
  carrito.forEach((item, index) => {
    const row = document.createElement("div");
    row.style.cssText =
      "display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; border-bottom:1px solid #eee; padding-bottom:8px;";
    row.innerHTML = `
      <div>
        <strong style="font-size:0.93rem;">${escapeHtml(item.nombre)}</strong><br>
        <small style="color:#666;">S/ ${Number(item.precio).toFixed(2)} x ${item.cantidad}</small>
      </div>
      <div style="display:flex; gap:6px; align-items:center;">
        <button class="btn-mod" data-action="restar" data-idx="${index}" style="padding:2px 8px; cursor:pointer;">-</button>
        <span>${item.cantidad}</span>
        <button class="btn-mod" data-action="sumar" data-idx="${index}" style="padding:2px 8px; cursor:pointer;">+</button>
      </div>
    `;
    cartItems.appendChild(row);
  });

  cartItems.querySelectorAll(".btn-mod").forEach((btn) => {
    btn.onclick = () => {
      const idx = parseInt(btn.dataset.idx, 10);
      if (btn.dataset.action === "sumar") {
        carrito[idx].cantidad++;
      } else {
        carrito[idx].cantidad--;
        if (carrito[idx].cantidad <= 0) carrito.splice(idx, 1);
      }
      actualizarVistaCarrito();
    };
  });
}

function agregarPlatoAlCarrito(plato) {
  if (plato.stock !== undefined && plato.stock <= 0) {
    alert("Lo sentimos, este plato se encuentra temporalmente agotado.");
    return;
  }
  const precioFinal = calcularPrecioEfectivo(plato);
  const existe = carrito.find((item) => item.nombre === plato.nombre);
  if (existe) {
    existe.cantidad++;
  } else {
    carrito.push({
      productoId: plato.id || null,
      nombre: plato.nombre,
      precio: precioFinal,
      cantidad: 1,
    });
  }
  actualizarVistaCarrito();
  if (drawer) drawer.classList.add("abierto");
}

actualizarVistaCarrito();

// Cupones de descuento
const btnAplicarCupon = document.querySelector("#btn-aplicar-cupon");
const inputCupon = document.querySelector("#input-cupon");
const cuponFeedback = document.querySelector("#cupon-feedback");
let listaPromosCache = [];

async function aplicarCodigoCupon(codigo) {
  const norm = (codigo || "").trim().toUpperCase();
  if (!norm) {
    cuponAplicado = null;
    if (cuponFeedback) cuponFeedback.style.display = "none";
    actualizarVistaCarrito();
    return;
  }

  try {
    const res = await validarCuponApi(norm);
    cuponAplicado = res.promocion;
    if (cuponFeedback) {
      cuponFeedback.style.display = "block";
      cuponFeedback.style.color = "#166534";
      cuponFeedback.textContent = `✓ ${res.mensaje}`;
    }
    actualizarVistaCarrito();
  } catch (err) {
    // Fallback local si existe en las promociones cargadas
    const localMatch = listaPromosCache.find(
      (p) =>
        p.activa !== false &&
        (p.codigoCupon || "").toUpperCase() === norm
    );
    if (localMatch) {
      cuponAplicado = localMatch;
      if (cuponFeedback) {
        cuponFeedback.style.display = "block";
        cuponFeedback.style.color = "#166534";
        cuponFeedback.textContent = `✓ Cupón ${localMatch.codigoCupon} aplicado (${localMatch.porcentajeDescuento}% OFF).`;
      }
      actualizarVistaCarrito();
      return;
    }

    cuponAplicado = null;
    if (cuponFeedback) {
      cuponFeedback.style.display = "block";
      cuponFeedback.style.color = "#991b1b";
      cuponFeedback.textContent = err?.message || "Cupón no válido.";
    }
    actualizarVistaCarrito();
  }
}

if (btnAplicarCupon && inputCupon) {
  btnAplicarCupon.onclick = () => aplicarCodigoCupon(inputCupon.value);
}

// ==========================================
// 3. CARTA DE PLATOS CON FILTROS, BÚSQUEDA Y MODAL DETALLE
// ==========================================
let limiteProductos = 10;
let listaCompletaProductos = [];
let categoriaActiva = "Todos";
let terminoBusqueda = "";
let ordenActivo = "destacados";

const carta = document.querySelector("#carta-clientes");
const btnCargarMas = document.querySelector("#btn-cargar-mas");
const pillsContainer = document.querySelector("#pills-categoria");
const contadorMenu = document.querySelector("#contador-menu");
const inputBuscar = document.querySelector("#buscar-plato");
const selectOrden = document.querySelector("#ordenar-plato");

const modalDetalle = document.querySelector("#modal-detalle");
const btnCerrarDetalle = document.querySelector("#btn-cerrar-detalle");
let platoEnModal = null;

function calcularPrecioEfectivo(plato) {
  const base = Number(plato.precio || 0);
  const desc = Number(plato.descuento || 0);
  if (desc > 0) {
    return Number((base * (1 - desc / 100)).toFixed(2));
  }
  return Number(base.toFixed(2));
}

function renderizarPillsCategoria() {
  if (!pillsContainer) return;
  pillsContainer.innerHTML = "";
  CATEGORIAS_MENU.forEach((cat) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `pill-cat ${categoriaActiva === cat ? "activa" : ""}`;
    btn.textContent = cat;
    btn.onclick = () => {
      categoriaActiva = cat;
      limiteProductos = 10;
      renderizarPillsCategoria();
      renderizarCarta();
    };
    pillsContainer.appendChild(btn);
  });
}

function abrirModalDetalle(plato) {
  if (!modalDetalle) return;
  platoEnModal = plato;
  const precioFinal = calcularPrecioEfectivo(plato);
  const sinStock = plato.stock !== undefined && plato.stock <= 0;

  document.querySelector("#detalle-img").src =
    plato.imagen || "https://placehold.co/600x360?text=Brosteria+La+Granja";
  document.querySelector("#detalle-img").onerror = function () {
    this.src = "https://placehold.co/600x360?text=Brosteria+La+Granja";
  };
  document.querySelector("#detalle-categoria").textContent =
    plato.categoria || "Especialidad";
  document.querySelector("#detalle-codigo").textContent = plato.codigo || "";
  document.querySelector("#detalle-nombre").textContent = plato.nombre;
  document.querySelector("#detalle-porcion").textContent =
    plato.porcion || "Porción tradicional de la casa";
  document.querySelector("#detalle-descripcion").textContent =
    plato.descripcion || "Preparado al momento con ingredientes frescos.";
  document.querySelector("#detalle-precio").textContent = `S/ ${precioFinal.toFixed(2)}`;

  const stockEl = document.querySelector("#detalle-stock");
  if (stockEl) {
    stockEl.textContent = sinStock
      ? "Agotado temporalmente"
      : `Disponible (${plato.stock ?? 20} unidades)`;
    stockEl.style.color = sinStock ? "#991b1b" : "#166534";
  }

  const btnAdd = document.querySelector("#btn-agregar-desde-detalle");
  if (btnAdd) {
    btnAdd.disabled = sinStock;
    btnAdd.textContent = sinStock ? "Agotado" : "+ Agregar al Carrito";
    btnAdd.onclick = () => {
      agregarPlatoAlCarrito(plato);
      modalDetalle.classList.remove("abierto");
    };
  }

  modalDetalle.classList.add("abierto");
}

if (btnCerrarDetalle && modalDetalle) {
  btnCerrarDetalle.onclick = () => modalDetalle.classList.remove("abierto");
  modalDetalle.addEventListener("click", (e) => {
    if (e.target === modalDetalle) modalDetalle.classList.remove("abierto");
  });
}

function obtenerProductosFiltrados() {
  let filtrados = [...listaCompletaProductos];

  if (categoriaActiva !== "Todos") {
    filtrados = filtrados.filter(
      (p) => (p.categoria || "").toLowerCase() === categoriaActiva.toLowerCase()
    );
  }

  if (terminoBusqueda.trim() !== "") {
    const q = terminoBusqueda.trim().toLowerCase();
    filtrados = filtrados.filter(
      (p) =>
        (p.nombre || "").toLowerCase().includes(q) ||
        (p.descripcion || "").toLowerCase().includes(q) ||
        (p.porcion || "").toLowerCase().includes(q) ||
        (p.categoria || "").toLowerCase().includes(q)
    );
  }

  if (ordenActivo === "precio-asc") {
    filtrados.sort(
      (a, b) => calcularPrecioEfectivo(a) - calcularPrecioEfectivo(b)
    );
  } else if (ordenActivo === "precio-desc") {
    filtrados.sort(
      (a, b) => calcularPrecioEfectivo(b) - calcularPrecioEfectivo(a)
    );
  }

  return filtrados;
}

function renderizarCarta() {
  if (!carta) return;
  carta.innerHTML = "";

  const filtrados = obtenerProductosFiltrados();

  if (contadorMenu) {
    contadorMenu.textContent = `Mostrando ${Math.min(filtrados.length, limiteProductos)} de ${filtrados.length} platos`;
  }

  if (filtrados.length === 0) {
    carta.innerHTML =
      "<p style='grid-column: 1/-1; text-align: center; color: #777;'>No encontramos platos con ese filtro.</p>";
    if (btnCargarMas) btnCargarMas.style.display = "none";
    return;
  }

  const productosVisibles = filtrados.slice(0, limiteProductos);

  productosVisibles.forEach((plato, idx) => {
    const precioOriginal = Number(plato.precio || 0);
    const precioFinal = calcularPrecioEfectivo(plato);
    const tieneDesc = Number(plato.descuento || 0) > 0;
    const sinStock = plato.stock !== undefined && plato.stock <= 0;

    const card = document.createElement("div");
    card.className = "card-plato";
    card.innerHTML = `
      <div>
        <div class="card-img-wrap" data-idx="${idx}">
          <img src="${escapeHtml(plato.imagen || "")}" alt="${escapeHtml(plato.nombre)}" onerror="this.src='https://placehold.co/300x180?text=La+Granja'" />
          ${tieneDesc ? `<span class="badge-descuento">-${plato.descuento}%</span>` : ""}
          ${
            plato.stock !== undefined
              ? `<span class="badge-stock ${sinStock ? "agotado" : ""}">${sinStock ? "Agotado" : `Stock: ${plato.stock}`}</span>`
              : ""
          }
        </div>
        <div class="card-body">
          <small style="color:var(--primary, #d90429); font-weight:bold; text-transform:uppercase;">${escapeHtml(plato.categoria || "Especialidad")}</small>
          <h3 style="margin:5px 0;">${escapeHtml(plato.nombre)}</h3>
          ${plato.porcion ? `<p style="color:#334155; font-size:0.8rem; font-weight:600; margin:0 0 4px;">${escapeHtml(plato.porcion)}</p>` : ""}
          <p style="color:var(--text-muted, #666); font-size:0.85rem; margin:0;">${escapeHtml(plato.descripcion || "")}</p>
        </div>
      </div>
      <div class="card-footer">
        <div>
          ${tieneDesc ? `<small style="text-decoration:line-through; color:#94a3b8; display:block; font-size:0.78rem;">S/ ${precioOriginal.toFixed(2)}</small>` : ""}
          <strong style="color:var(--primary, #d90429); font-size:1.15rem;">S/ ${precioFinal.toFixed(2)}</strong>
        </div>
        <div class="card-actions">
          <button class="btn-detalle" data-idx="${idx}" title="Ver ficha completa">Detalle</button>
          <button class="btn-pedir" data-idx="${idx}" ${sinStock ? "disabled" : ""}>${sinStock ? "Agotado" : "+ Agregar"}</button>
        </div>
      </div>
    `;
    carta.appendChild(card);
  });

  if (btnCargarMas) {
    btnCargarMas.style.display =
      filtrados.length > limiteProductos ? "inline-block" : "none";
  }

  carta.querySelectorAll(".btn-pedir").forEach((btn) => {
    btn.onclick = () => {
      const plato = productosVisibles[parseInt(btn.dataset.idx, 10)];
      if (plato) agregarPlatoAlCarrito(plato);
    };
  });

  carta.querySelectorAll(".btn-detalle, .card-img-wrap").forEach((el) => {
    el.onclick = () => {
      const plato = productosVisibles[parseInt(el.dataset.idx, 10)];
      if (plato) abrirModalDetalle(plato);
    };
  });
}

async function cargarProductos() {
  renderizarPillsCategoria();
  try {
    const data = await getProductosApi();
    listaCompletaProductos = Array.isArray(data) ? data : [];
    await cacheGuardar("productos", listaCompletaProductos);
  } catch (err) {
    console.warn("Cargando productos desde caché/respaldo:", err);
    const cached = await cacheObtener("productos");
    if (Array.isArray(cached) && cached.length > 0) {
      listaCompletaProductos = cached;
    } else {
      try {
        const snap = await getDocs(collection(db, "productos"));
        listaCompletaProductos = snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        }));
      } catch {
        listaCompletaProductos = [];
      }
    }
  }
  renderizarCarta();
}

if (inputBuscar) {
  inputBuscar.addEventListener("input", () => {
    terminoBusqueda = inputBuscar.value;
    limiteProductos = 10;
    renderizarCarta();
  });
}

if (selectOrden) {
  selectOrden.addEventListener("change", () => {
    ordenActivo = selectOrden.value;
    renderizarCarta();
  });
}

if (btnCargarMas) {
  btnCargarMas.onclick = () => {
    limiteProductos += 10;
    renderizarCarta();
  };
}

cargarProductos();

// ==========================================
// 4. CARGA DE PROMOCIONES EN VIVO
// ==========================================
const seccionPromos = document.querySelector("#contenedor-promos");

async function cargarPromociones() {
  if (!seccionPromos) return;
  let promos = [];
  try {
    promos = await getPromocionesApi(true);
    await cacheGuardar("promociones", promos);
  } catch {
    promos = (await cacheObtener("promociones")) || [];
    if (promos.length === 0) {
      try {
        const snap = await getDocs(collection(db, "promociones"));
        promos = snap.docs.map((d) => d.data());
      } catch {
        promos = [];
      }
    }
  }

  listaPromosCache = Array.isArray(promos) ? promos : [];
  seccionPromos.innerHTML = "";

  listaPromosCache.forEach((promo) => {
    const div = document.createElement("div");
    div.className = "card-promo-viva";
    const cuponHtml = promo.codigoCupon
      ? `<button type="button" class="btn-cupon-promo" data-cupon="${escapeHtml(promo.codigoCupon)}">🎟️ Cupón: ${escapeHtml(promo.codigoCupon)} (Usar)</button>`
      : "";
    div.innerHTML = `
      <div style="display:flex; align-items:center; gap:15px;">
        <div class="promo-badge">🔥</div>
        <div>
          <h3 style="margin:0; font-size:1.12rem; font-weight:800; text-transform:uppercase; letter-spacing:0.5px;">
            ${escapeHtml(promo.titulo)}
          </h3>
          <p style="margin:4px 0 0; font-size:0.93rem; opacity:0.95; font-weight:500;">
            ${escapeHtml(promo.detalle)}
          </p>
        </div>
      </div>
      ${cuponHtml}
    `;
    seccionPromos.appendChild(div);
  });

  seccionPromos.querySelectorAll(".btn-cupon-promo").forEach((btn) => {
    btn.onclick = () => {
      const code = btn.dataset.cupon;
      if (inputCupon) inputCupon.value = code;
      aplicarCodigoCupon(code);
      if (drawer) drawer.classList.add("abierto");
    };
  });
}
cargarPromociones();

// ==========================================
// 5. CHECKOUT, EMISIÓN DE BOLETA Y REGISTRO
// ==========================================
const btnFinalizar = document.querySelector("#btn-finalizar-pedido");

if (btnFinalizar) {
  btnFinalizar.onclick = async () => {
    if (carrito.length === 0) {
      alert("El carrito está vacío.");
      return;
    }

    if (!usuarioSesion) {
      alert(
        "Debes iniciar sesión con tu cuenta para procesar tu pedido y emitir la boleta."
      );
      window.location.href = "login.html";
      return;
    }

    const tipoEntrega =
      document.querySelector("#checkout-entrega")?.value || "Delivery";
    const direccion =
      tipoEntrega === "Delivery"
        ? document.querySelector("#checkout-direccion")?.value.trim() ||
          NEGOCIO_CONFIG.direccion
        : NEGOCIO_CONFIG.direccion;
    const telefono =
      document.querySelector("#checkout-telefono")?.value.trim() || "";
    const dni = document.querySelector("#checkout-dni")?.value.trim() || "";
    const metodoPago =
      document.querySelector("#checkout-pago")?.value || "Yape / Plin";

    if (tipoEntrega === "Delivery" && !direccion) {
      alert("Por favor ingresa tu dirección para el delivery.");
      return;
    }

    const { descuento, totalPagar } = calcularTotalesCarrito();
    const subtotal = Number((totalPagar / 1.18).toFixed(2));
    const igv = Number((totalPagar - subtotal).toFixed(2));
    const nroBoleta = "B001-" + Math.floor(100000 + Math.random() * 900000);

    btnFinalizar.disabled = true;
    btnFinalizar.textContent = "Procesando boleta...";

    try {
      const resultado = await registrarPedido({
        nroBoleta,
        userId: String(usuarioSesion.id || usuarioSesion.email || ""),
        clienteNombre: usuarioSesion.nombre || usuarioSesion.email,
        clienteEmail: usuarioSesion.email,
        dni,
        telefono,
        tipoEntrega,
        direccion,
        metodoPago,
        cuponAplicado: cuponAplicado?.codigoCupon || "",
        descuento,
        subtotal,
        igv,
        total: totalPagar,
        estado: "Pendiente",
        items: carrito,
      });

      imprimirBoleta(resultado.pedido);

      carrito = [];
      cuponAplicado = null;
      if (inputCupon) inputCupon.value = "";
      if (cuponFeedback) cuponFeedback.style.display = "none";
      localStorage.removeItem("carrito_granja");
      actualizarVistaCarrito();
      if (drawer) drawer.classList.remove("abierto");

      // Actualizar stock e historial
      await cargarProductos();
      if (contenedorHistorial) {
        await cargarHistorialCliente(contenedorHistorial, usuarioSesion);
      }
    } finally {
      btnFinalizar.disabled = false;
      btnFinalizar.textContent = "Emitir Boleta y Pagar";
    }
  };
}

// ==========================================
// 6. RESERVA DE MESAS
// ==========================================
const formReserva = document.querySelector("#form-reserva");
const inputResFecha = document.querySelector("#res-fecha");
const boxReservaOk = document.querySelector("#reserva-confirmacion");

if (inputResFecha && !inputResFecha.value) {
  const manana = new Date(Date.now() + 86400000);
  inputResFecha.value = manana.toISOString().split("T")[0];
}

if (formReserva) {
  formReserva.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      nombreCliente: document.querySelector("#res-nombre").value.trim(),
      telefono: document.querySelector("#res-telefono").value.trim(),
      email: usuarioSesion?.email || "",
      fecha: document.querySelector("#res-fecha").value,
      hora: document.querySelector("#res-hora").value,
      personas: parseInt(document.querySelector("#res-personas").value, 10) || 2,
      zona: document.querySelector("#res-zona").value,
      notas: document.querySelector("#res-notas").value.trim(),
    };

    try {
      const res = await crearReservaApi(payload);
      const codigo = res?.reserva?.codigo || "RES-CONFIRMADA";
      if (boxReservaOk) {
        boxReservaOk.style.display = "block";
        boxReservaOk.textContent = `✓ ¡Mesa reservada! Código de reserva: ${codigo} (${payload.fecha} a las ${payload.hora}, ${payload.personas} personas en ${payload.zona}).`;
      }
      formReserva.reset();
      if (inputResFecha) {
        inputResFecha.value = new Date(Date.now() + 86400000)
          .toISOString()
          .split("T")[0];
      }
    } catch (err) {
      alert(err?.message || "No se pudo registrar la reserva.");
    }
  });
}

// ==========================================
// 7. RESEÑAS EN TIEMPO REAL
// ==========================================
const formResena = document.querySelector("#form-resena");
const contenedorResenas = document.querySelector("#contenedor-resenas");

async function cargarResenas() {
  if (!contenedorResenas) return;
  let resenas = [];
  try {
    resenas = await getResenasApi();
    await cacheGuardar("resenas", resenas);
  } catch {
    resenas = (await cacheObtener("resenas")) || [];
    if (resenas.length === 0) {
      try {
        const snap = await getDocs(collection(db, "resenas"));
        resenas = snap.docs.map((d) => d.data());
      } catch {
        resenas = [];
      }
    }
  }

  contenedorResenas.innerHTML = "";
  if (!resenas || resenas.length === 0) {
    contenedorResenas.innerHTML =
      "<p style='color: #777;'>Sé el primero en opinar.</p>";
    return;
  }

  resenas.forEach((res) => {
    const item = document.createElement("div");
    item.style.cssText =
      "background:#fcfcfc; border:1px solid #eee; padding:10px; border-radius:8px; margin-bottom:8px;";
    const estrellas = Math.max(1, Math.min(5, Number(res.estrellas || 5)));
    item.innerHTML = `
      <strong>${escapeHtml(res.nombre)}</strong> <span style="color:#f59e0b;">${"★".repeat(estrellas)}</span>
      <p style="margin:4px 0 0; color:#555; font-size:0.85rem;">"${escapeHtml(res.comentario)}"</p>
    `;
    contenedorResenas.appendChild(item);
  });
}

if (formResena) {
  formResena.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await crearResenaApi({
        nombre: document.querySelector("#resena-nombre").value.trim(),
        estrellas: parseInt(document.querySelector("#resena-estrellas").value, 10),
        comentario: document.querySelector("#resena-comentario").value.trim(),
      });
      formResena.reset();
      await cargarResenas();
      alert("¡Gracias por tu opinión!");
    } catch (err) {
      alert("Error al registrar reseña: " + (err?.message || err));
    }
  });
}

cargarResenas();
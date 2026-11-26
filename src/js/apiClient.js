import { getApiBaseUrl } from "./config.js";

const BASE_URL = getApiBaseUrl();

/**
 * Cliente HTTP estándar para comunicarse con la API REST .NET 8 de Brostería La Granja.
 */
export async function solicitar(endpoint, opciones = {}) {
  const url = endpoint.startsWith("http") ? endpoint : `${BASE_URL}${endpoint}`;
  let respuesta;

  try {
    respuesta = await fetch(url, {
      ...opciones,
      headers: {
        ...(opciones.body ? { "Content-Type": "application/json" } : {}),
        ...opciones.headers,
      },
    });
  } catch {
    throw new Error(
      "No se pudo conectar con el servidor API. Verifica que el backend esté activo."
    );
  }

  if (!respuesta.ok) {
    let detalle;
    try {
      const datos = await respuesta.json();
      detalle = datos.mensaje || datos.title || JSON.stringify(datos);
    } catch {
      detalle = await respuesta.text().catch(() => "");
    }
    throw new Error(
      detalle || `Error HTTP ${respuesta.status} al procesar la solicitud`
    );
  }

  if (respuesta.status === 204) return null;
  const texto = await respuesta.text();
  return texto ? JSON.parse(texto) : null;
}

// Salud e infraestructura
export const getHealthApi = () => solicitar("/health");

// Autenticación
export const loginApi = (email, password) =>
  solicitar("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });

export const registerApi = (datos) =>
  solicitar("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(datos),
  });

export const getUsuariosApi = () => solicitar("/api/auth/usuarios");

// Categorías y Platos
export const getCategoriasApi = () => solicitar("/api/categorias");

export const getProductosApi = (categoria = "", q = "") => {
  const params = new URLSearchParams();
  if (categoria && categoria !== "Todos") params.set("categoria", categoria);
  if (q) params.set("q", q);
  const qs = params.toString();
  return solicitar(`/api/productos${qs ? `?${qs}` : ""}`);
};

export const crearProductoApi = (datos) =>
  solicitar("/api/productos", {
    method: "POST",
    body: JSON.stringify(datos),
  });

export const actualizarProductoApi = (id, datos) =>
  solicitar(`/api/productos/${id}`, {
    method: "PUT",
    body: JSON.stringify(datos),
  });

export const eliminarProductoApi = (id) =>
  solicitar(`/api/productos/${id}`, {
    method: "DELETE",
  });

// Promociones y Cupones
export const getPromocionesApi = (soloActivas = false) =>
  solicitar(`/api/promociones${soloActivas ? "?soloActivas=true" : ""}`);

export const validarCuponApi = (codigo) =>
  solicitar(`/api/promociones/validar/${encodeURIComponent(codigo)}`);

export const crearPromoApi = (datos) =>
  solicitar("/api/promociones", {
    method: "POST",
    body: JSON.stringify(datos),
  });

export const actualizarPromoApi = (id, datos) =>
  solicitar(`/api/promociones/${id}`, {
    method: "PUT",
    body: JSON.stringify(datos),
  });

export const eliminarPromoApi = (id) =>
  solicitar(`/api/promociones/${id}`, {
    method: "DELETE",
  });

// Pedidos y Boletas
export const getPedidosApi = (email = "") =>
  solicitar(
    email ? `/api/pedidos?email=${encodeURIComponent(email)}` : "/api/pedidos"
  );

export const crearPedidoApi = (datos) =>
  solicitar("/api/pedidos", {
    method: "POST",
    body: JSON.stringify(datos),
  });

export const actualizarEstadoPedidoApi = (nroBoleta, nuevoEstado) =>
  solicitar(`/api/pedidos/${encodeURIComponent(nroBoleta)}/estado`, {
    method: "PUT",
    body: JSON.stringify({ nuevoEstado }),
  });

// Reseñas
export const getResenasApi = () => solicitar("/api/resenas");

export const crearResenaApi = (datos) =>
  solicitar("/api/resenas", {
    method: "POST",
    body: JSON.stringify(datos),
  });

export const eliminarResenaApi = (id) =>
  solicitar(`/api/resenas/${id}`, {
    method: "DELETE",
  });

// Reservas de Mesas
export const getReservasApi = () => solicitar("/api/reservas");

export const crearReservaApi = (datos) =>
  solicitar("/api/reservas", {
    method: "POST",
    body: JSON.stringify(datos),
  });

export const actualizarEstadoReservaApi = (codigo, nuevoEstado) =>
  solicitar(`/api/reservas/${encodeURIComponent(codigo)}/estado`, {
    method: "PUT",
    body: JSON.stringify({ nuevoEstado }),
  });

export const eliminarReservaApi = (codigo) =>
  solicitar(`/api/reservas/${encodeURIComponent(codigo)}`, {
    method: "DELETE",
  });

import { crearPedidoApi, getPedidosApi } from "./apiClient.js";
import { guardarPedidoLocal, obtenerPedidosLocales } from "./dbLocal.js";
import { NEGOCIO_CONFIG, escapeHtml } from "./config.js";

/**
 * Registra el pedido en la API .NET 8 y guarda respaldo en IndexedDB/localStorage.
 */
export async function registrarPedido(pedidoPayload) {
  try {
    const creado = await crearPedidoApi(pedidoPayload);
    await guardarPedidoLocal(creado);
    return { ok: true, offline: false, pedido: creado };
  } catch (err) {
    console.warn("API no disponible, guardando boleta localmente:", err);
    const localPedido = {
      ...pedidoPayload,
      nroBoleta:
        pedidoPayload.nroBoleta ||
        `B001-${Math.floor(100000 + Math.random() * 900000)}`,
      estado: "Pendiente (Local)",
      fecha: new Date().toISOString(),
      itemsJson: JSON.stringify(pedidoPayload.items || []),
    };
    await guardarPedidoLocal(localPedido);
    return { ok: true, offline: true, pedido: localPedido };
  }
}

export function parsearItemsPedido(pedido) {
  if (Array.isArray(pedido.items)) return pedido.items;
  if (typeof pedido.itemsJson === "string") {
    try {
      const parsed = JSON.parse(pedido.itemsJson);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Abre una ventana emergente con la Boleta Electrónica formateada e imprimible.
 */
export function imprimirBoleta(pedido) {
  const items = parsearItemsPedido(pedido);
  const total = Number(pedido.total || 0);
  const subtotal = Number(pedido.subtotal || total / 1.18);
  const igv = Number(pedido.igv || total - subtotal);
  const descuento = Number(pedido.descuento || 0);
  const fecha = pedido.fecha
    ? new Date(pedido.fecha).toLocaleString("es-PE")
    : new Date().toLocaleString("es-PE");

  const win = window.open("", "_blank");
  if (!win) {
    alert(
      `Boleta ${pedido.nroBoleta} registrada por S/ ${total.toFixed(2)}. Permite ventanas emergentes para imprimirla.`
    );
    return;
  }

  win.document.write(`
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="UTF-8" />
      <title>Boleta de Venta - ${escapeHtml(pedido.nroBoleta)}</title>
      <style>
        body { font-family: monospace; padding: 20px; max-width: 340px; margin: auto; color: #111; }
        .center { text-align: center; }
        .line { border-bottom: 1px dashed #000; margin: 10px 0; }
        .row { display: flex; justify-content: space-between; gap: 8px; font-size: 13px; margin: 4px 0; }
      </style>
    </head>
    <body>
      <div class="center">
        <h3 style="margin:0;">🍗 ${escapeHtml(NEGOCIO_CONFIG.nombre.toUpperCase())}</h3>
        <p style="margin:4px 0;">RUC: ${escapeHtml(NEGOCIO_CONFIG.ruc)}<br>${escapeHtml(NEGOCIO_CONFIG.direccion)}<br>Tel: ${escapeHtml(NEGOCIO_CONFIG.telefono)}</p>
        <div class="line"></div>
        <strong>BOLETA DE VENTA ELECTRÓNICA</strong><br>
        <small>${escapeHtml(pedido.nroBoleta)}</small>
      </div>
      <div class="line"></div>
      <div class="row"><span>Cliente:</span><span>${escapeHtml(pedido.clienteNombre)}</span></div>
      ${pedido.dni ? `<div class="row"><span>DNI/RUC:</span><span>${escapeHtml(pedido.dni)}</span></div>` : ""}
      <div class="row"><span>Correo:</span><span>${escapeHtml(pedido.clienteEmail)}</span></div>
      ${pedido.telefono ? `<div class="row"><span>Teléfono:</span><span>${escapeHtml(pedido.telefono)}</span></div>` : ""}
      <div class="row"><span>Entrega:</span><span>${escapeHtml(pedido.tipoEntrega || "Delivery")}</span></div>
      ${pedido.direccion ? `<div class="row"><span>Dirección:</span><span>${escapeHtml(pedido.direccion)}</span></div>` : ""}
      <div class="row"><span>Pago:</span><span>${escapeHtml(pedido.metodoPago || "Yape / Plin")}</span></div>
      <div class="row"><span>Fecha:</span><span>${escapeHtml(fecha)}</span></div>
      <div class="line"></div>
      ${items
        .map(
          (i) =>
            `<div class="row"><span>${Number(i.cantidad)}x ${escapeHtml(i.nombre)}</span><span>S/ ${(Number(i.precio) * Number(i.cantidad)).toFixed(2)}</span></div>`
        )
        .join("")}
      <div class="line"></div>
      ${
        descuento > 0
          ? `<div class="row"><span>Descuento (${escapeHtml(pedido.cuponAplicado || "Cupón")}):</span><span>- S/ ${descuento.toFixed(2)}</span></div>`
          : ""
      }
      <div class="row"><span>Op. Gravada:</span><span>S/ ${subtotal.toFixed(2)}</span></div>
      <div class="row"><span>I.G.V. (18%):</span><span>S/ ${igv.toFixed(2)}</span></div>
      <div class="row" style="font-weight:bold; font-size:15px;"><span>TOTAL:</span><span>S/ ${total.toFixed(2)}</span></div>
      <div class="line"></div>
      <p class="center" style="font-size:12px;">¡Gracias por su compra!<br>${escapeHtml(NEGOCIO_CONFIG.lema)}.</p>
      <script>window.print();</script>
    </body>
    </html>
  `);
  win.document.close();
}

function getBadgeStyle(estado) {
  const e = (estado || "").toLowerCase();
  if (e.includes("entregado") || e.includes("completado"))
    return "background:#dcfce7; color:#166534;";
  if (e.includes("camino")) return "background:#dbeafe; color:#1e40af;";
  if (e.includes("prepar")) return "background:#fef3c7; color:#92400e;";
  if (e.includes("cancel")) return "background:#fee2e2; color:#991b1b;";
  return "background:#f3f4f6; color:#374151;";
}

/**
 * Carga y renderiza el historial de pedidos del cliente autenticado.
 */
export async function cargarHistorialCliente(contenedor, usuarioSesion) {
  if (!usuarioSesion || !contenedor) return;

  let pedidos = [];
  try {
    pedidos = await getPedidosApi(usuarioSesion.email);
  } catch {
    const locales = await obtenerPedidosLocales();
    pedidos = locales.filter(
      (p) =>
        (p.clienteEmail || "").toLowerCase() ===
        (usuarioSesion.email || "").toLowerCase()
    );
  }

  contenedor.innerHTML = "";
  if (!pedidos || pedidos.length === 0) {
    contenedor.innerHTML =
      "<p style='color: #777;'>Aún no tienes pedidos registrados en tu historial.</p>";
    return;
  }

  pedidos.forEach((p) => {
    const fecha = p.fecha ? new Date(p.fecha).toLocaleString("es-PE") : "";
    const items = parsearItemsPedido(p);
    const detalleItems = items
      .map(
        (i) =>
          `${Number(i.cantidad)}x ${escapeHtml(i.nombre)} (S/ ${(Number(i.precio) * Number(i.cantidad)).toFixed(2)})`
      )
      .join(", ");

    const card = document.createElement("div");
    card.style.cssText =
      "background:#fff; border:1px solid #e0e0e0; border-radius:8px; padding:14px; margin-bottom:12px; box-shadow:0 2px 5px rgba(0,0,0,0.03);";

    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; border-bottom:1px solid #f0f0f0; padding-bottom:6px; margin-bottom:8px;">
        <strong style="color:#d90429;">📄 ${escapeHtml(p.nroBoleta)}</strong>
        <span style="padding:3px 10px; border-radius:20px; font-size:0.78rem; font-weight:700; ${getBadgeStyle(p.estado)}">${escapeHtml(p.estado || "Pendiente")}</span>
      </div>
      <div style="font-size:0.88rem; color:#444; margin-bottom:6px;">
        <strong>Detalle:</strong> ${detalleItems || "Orden registrada"}
      </div>
      <div style="font-size:0.8rem; color:#666; margin-bottom:8px;">
        <span>🚚 ${escapeHtml(p.tipoEntrega || "Delivery")}</span> ·
        <span>💳 ${escapeHtml(p.metodoPago || "Yape / Plin")}</span> ·
        <span>🕒 ${escapeHtml(fecha)}</span>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; font-weight:bold; font-size:0.95rem;">
        <button class="btn-reimprimir" style="background:#1f2029; color:#fff; border:none; padding:5px 12px; border-radius:6px; cursor:pointer; font-size:0.8rem; font-weight:700;">🖨️ Ver Boleta</button>
        <span style="color:#d90429;">Total: S/ ${Number(p.total || 0).toFixed(2)}</span>
      </div>
    `;

    card.querySelector(".btn-reimprimir").onclick = () => imprimirBoleta(p);
    contenedor.appendChild(card);
  });
}
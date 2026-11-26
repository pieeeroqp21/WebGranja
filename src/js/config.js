/**
 * Configuración centralizada de Brostería La Granja (única fuente de verdad).
 */
export const NEGOCIO_CONFIG = {
  nombre: "Brostería La Granja",
  ruc: "20485918231",
  direccion: "Jr. Real 742, Huancayo",
  horario: "4:30 PM - 11:00 PM",
  telefono: "(064) 234-567",
  whatsapp: "+51 999 999 999",
  lema: "El broaster más crujiente de Huancayo",
};

export const CATEGORIAS_MENU = [
  "Todos",
  "Broaster",
  "Alitas",
  "Salchipapas",
  "Combos",
  "Bebidas",
];

/**
 * Resuelve la URL base de la API .NET 8:
 * 1. Variable de entorno VITE_API_URL (para despliegues en Firebase/Vercel/Netlify)
 * 2. http://localhost:10000 en desarrollo local
 * 3. URL del servicio web en Render en producción
 */
export function getApiBaseUrl() {
  if (import.meta.env.VITE_API_URL) {
    return import.meta.env.VITE_API_URL.replace(/\/+$/, "");
  }
  if (
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1")
  ) {
    return "http://localhost:10000";
  }
  return "https://brosteria-la-granja-api.onrender.com";
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

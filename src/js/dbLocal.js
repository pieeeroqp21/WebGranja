/**
 * Persistencia local en el navegador (IndexedDB + respaldo en localStorage)
 * para caché de catálogo y cola de respaldo ante interrupciones de red.
 */
const DB_NAME = "la_granja_local_db";
const DB_VERSION = 1;

export function openLocalDb() {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      return resolve(null);
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("api_cache")) {
        db.createObjectStore("api_cache", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("pedidos_local")) {
        db.createObjectStore("pedidos_local", { keyPath: "nroBoleta" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

export async function cacheGuardar(key, data) {
  try {
    localStorage.setItem(`lagranja_cache_${key}`, JSON.stringify(data));
  } catch {
    // Ignorar límites de cuota
  }

  const db = await openLocalDb();
  if (!db) return;
  try {
    const tx = db.transaction("api_cache", "readwrite");
    tx.objectStore("api_cache").put({ key, data, updatedAt: Date.now() });
  } catch {
    // Fallback silencioso a localStorage
  }
}

export async function cacheObtener(key) {
  const db = await openLocalDb();
  if (db) {
    try {
      const result = await new Promise((resolve) => {
        const tx = db.transaction("api_cache", "readonly");
        const req = tx.objectStore("api_cache").get(key);
        req.onsuccess = () => resolve(req.result?.data ?? null);
        req.onerror = () => resolve(null);
      });
      if (result !== null) return result;
    } catch {
      // Continuar hacia localStorage
    }
  }

  try {
    const raw = localStorage.getItem(`lagranja_cache_${key}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function guardarPedidoLocal(pedido) {
  const db = await openLocalDb();
  if (db && pedido?.nroBoleta) {
    try {
      const tx = db.transaction("pedidos_local", "readwrite");
      tx.objectStore("pedidos_local").put(pedido);
    } catch {
      // Ignorar errores de IndexedDB
    }
  }
  try {
    const actuales = JSON.parse(localStorage.getItem("lagranja_pedidos_local") || "[]");
    const filtrados = actuales.filter((p) => p.nroBoleta !== pedido.nroBoleta);
    filtrados.unshift(pedido);
    localStorage.setItem("lagranja_pedidos_local", JSON.stringify(filtrados.slice(0, 30)));
  } catch {
    // Ignorar
  }
}

export async function obtenerPedidosLocales() {
  const db = await openLocalDb();
  if (db) {
    try {
      const rows = await new Promise((resolve) => {
        const tx = db.transaction("pedidos_local", "readonly");
        const req = tx.objectStore("pedidos_local").getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      });
      if (rows.length > 0) return rows;
    } catch {
      // Fallback
    }
  }
  try {
    return JSON.parse(localStorage.getItem("lagranja_pedidos_local") || "[]");
  } catch {
    return [];
  }
}

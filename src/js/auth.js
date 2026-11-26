import { auth, db } from "./firebase.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
} from "firebase/auth";
import { doc, setDoc, getDoc } from "firebase/firestore";
import { loginApi, registerApi } from "./apiClient.js";

export const SESSION_STORAGE_KEY = "lagranja_session";

export function guardarSesionLocal(session) {
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function obtenerSesionLocal() {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function cerrarSesionLocal() {
  localStorage.removeItem(SESSION_STORAGE_KEY);
}

// ==========================================
// LÓGICA DE INICIO DE SESIÓN (login.html)
// ==========================================
const formLogin = document.querySelector("#form-login");
if (formLogin) {
  // Autocompletado de cuentas demo si existen botones rápidos
  document.querySelectorAll("[data-demo-email]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const emailInput = document.querySelector("#login-email");
      const passInput = document.querySelector("#login-password");
      if (emailInput) emailInput.value = btn.dataset.demoEmail;
      if (passInput) passInput.value = btn.dataset.demoPassword;
    });
  });

  formLogin.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.querySelector("#login-email").value.trim();
    const password = document.querySelector("#login-password").value;
    const btn = document.querySelector("#btn-login");
    const msgBox = document.querySelector("#auth-feedback");

    if (btn) {
      btn.disabled = true;
      btn.textContent = "Ingresando...";
    }
    if (msgBox) msgBox.textContent = "";

    try {
      // 1. Intentar autenticación contra la API .NET 8 (SQLite)
      const res = await loginApi(email, password);
      const sesion = {
        id: res.id,
        nombre: res.nombre,
        email: res.email,
        rol: res.rol,
        telefono: res.telefono || "",
        direccion: res.direccion || "",
        token: res.token,
        source: "api",
      };
      guardarSesionLocal(sesion);
      window.location.href = res.rol === "admin" ? "admin.html" : "index.html";
      return;
    } catch (apiError) {
      // 2. Respaldo compatible con Firebase Auth (si el usuario existía previamente en Firebase)
      try {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        const userDoc = await getDoc(doc(db, "usuarios", cred.user.uid));
        const profile = userDoc.exists() ? userDoc.data() : {};
        const rol = profile.rol === "admin" ? "admin" : "cliente";

        guardarSesionLocal({
          id: cred.user.uid,
          nombre: profile.nombre || cred.user.email,
          email: cred.user.email,
          rol,
          telefono: profile.telefono || "",
          direccion: profile.direccion || "",
          token: await cred.user.getIdToken(),
          source: "firebase",
        });

        window.location.href = rol === "admin" ? "admin.html" : "index.html";
        return;
      } catch {
        const errorText = apiError?.message || "Correo o contraseña incorrectos.";
        if (msgBox) {
          msgBox.textContent = errorText;
          msgBox.style.display = "block";
        } else {
          alert(errorText);
        }
      }
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Ingresar";
      }
    }
  });
}

// ==========================================
// LÓGICA DE REGISTRO DE CUENTA (registro.html)
// ==========================================
const formRegistro = document.querySelector("#form-registro");
if (formRegistro) {
  formRegistro.addEventListener("submit", async (e) => {
    e.preventDefault();
    const nombre = document.querySelector("#reg-nombre").value.trim();
    const email = document.querySelector("#reg-email").value.trim();
    const password = document.querySelector("#reg-password").value;
    const telefono = document.querySelector("#reg-telefono")?.value.trim() || "";
    const direccion = document.querySelector("#reg-direccion")?.value.trim() || "";
    const btn = document.querySelector("#btn-registro");
    const msgBox = document.querySelector("#auth-feedback");

    if (btn) {
      btn.disabled = true;
      btn.textContent = "Registrando...";
    }
    if (msgBox) msgBox.textContent = "";

    try {
      // 1. Registrar en Backend .NET 8
      const res = await registerApi({ nombre, email, password, telefono, direccion });
      guardarSesionLocal({
        id: res.id,
        nombre: res.nombre,
        email: res.email,
        rol: res.rol,
        telefono: res.telefono || telefono,
        direccion: res.direccion || direccion,
        token: res.token,
        source: "api",
      });

      // 2. Sincronización silenciosa opcional con Firebase Auth si aplica
      createUserWithEmailAndPassword(auth, email, password)
        .then((cred) =>
          setDoc(doc(db, "usuarios", cred.user.uid), {
            nombre,
            email,
            telefono,
            direccion,
            rol: "cliente",
            fecha: new Date().toISOString(),
          })
        )
        .catch(() => {});

      alert("¡Cuenta creada exitosamente!");
      window.location.href = "index.html";
    } catch (error) {
      const errorText = error?.message || "No se pudo completar el registro.";
      if (msgBox) {
        msgBox.textContent = errorText;
        msgBox.style.display = "block";
      } else {
        alert(errorText);
      }
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Registrarme";
      }
    }
  });
}
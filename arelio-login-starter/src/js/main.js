import { onAuthStateChanged } from "firebase/auth";
import { auth } from "./firebase.js";
import { signInWithGoogle, signInWithEmail, registerWithEmail, resetPassword, logOut } from "./auth.js";

const $ = (selector) => document.querySelector(selector);
const googleButton = $("#googleSignIn");
const emailForm = $("#emailForm");
const statusMessage = $("#statusMessage");
const emailInput = $("#email");
const passwordInput = $("#password");
const submitButton = $("#emailSignIn");
let isRegisterMode = false;

function showMessage(message, type = "error") {
  statusMessage.textContent = message;
  statusMessage.className = `status-message ${type === "success" ? "success" : ""}`;
}
function setBusy(button, busy, label) {
  button.disabled = busy;
  button.style.opacity = busy ? ".65" : "1";
  button.style.cursor = busy ? "wait" : "pointer";
  if (label) button.textContent = busy ? "Memproses..." : label;
}
function friendlyError(error) {
  const messages = {
    "auth/popup-closed-by-user": "Jendela login ditutup sebelum proses selesai.",
    "auth/popup-blocked": "Popup diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.",
    "auth/unauthorized-domain": "Domain website belum didaftarkan di Firebase Authentication.",
    "auth/invalid-credential": "Email atau password tidak sesuai.",
    "auth/user-not-found": "Akun belum ditemukan. Coba daftar terlebih dahulu.",
    "auth/email-already-in-use": "Email ini sudah terdaftar. Silakan masuk.",
    "auth/weak-password": "Password minimal 6 karakter.",
    "auth/invalid-email": "Format email belum benar.",
    "auth/network-request-failed": "Koneksi internet bermasalah. Coba lagi."
  };
  return messages[error.code] || `Terjadi kendala: ${error.message}`;
}

googleButton.addEventListener("click", async () => {
  setBusy(googleButton, true);
  showMessage("");
  try {
    const user = await signInWithGoogle();
    showSignedIn(user);
  } catch (error) {
    console.error(error);
    showMessage(friendlyError(error));
  } finally {
    setBusy(googleButton, false);
  }
});

emailForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = emailInput.value.trim();
  const password = passwordInput.value;
  setBusy(submitButton, true, isRegisterMode ? "Daftar" : "Masuk ke Arelio →");
  showMessage("");
  try {
    const user = isRegisterMode
      ? await registerWithEmail(email, password)
      : await signInWithEmail(email, password);
    showSignedIn(user);
  } catch (error) {
    console.error(error);
    showMessage(friendlyError(error));
  } finally {
    setBusy(submitButton, false, isRegisterMode ? "Buat akun →" : "Masuk ke Arelio →");
  }
});

$("#createAccount").addEventListener("click", () => {
  isRegisterMode = !isRegisterMode;
  $("#createAccount").textContent = isRegisterMode ? "Kembali masuk" : "Daftar sekarang";
  submitButton.textContent = isRegisterMode ? "Buat akun →" : "Masuk ke Arelio →";
  $(".card-heading h2").innerHTML = isRegisterMode ? "Mulai perjalananmu! ✨" : "Halo, Learner! 👋";
  $(".card-heading .muted").textContent = isRegisterMode
    ? "Buat akun Arelio dan mulai atur perjalanan belajarmu."
    : "Masuk untuk melanjutkan perjalanan belajarmu.";
  passwordInput.autocomplete = isRegisterMode ? "new-password" : "current-password";
  showMessage("");
});

$("#forgotPassword").addEventListener("click", async () => {
  const email = emailInput.value.trim();
  if (!email) {
    showMessage("Isi alamat email terlebih dahulu, lalu klik Lupa password.");
    emailInput.focus();
    return;
  }
  try {
    await resetPassword(email);
    showMessage("Link reset password sudah dikirim ke email kamu.", "success");
  } catch (error) {
    showMessage(friendlyError(error));
  }
});

$("#togglePassword").addEventListener("click", () => {
  const isHidden = passwordInput.type === "password";
  passwordInput.type = isHidden ? "text" : "password";
  $("#togglePassword").textContent = isHidden ? "Sembunyi" : "Lihat";
});

// Mengarahkan pengguna ke dashboard
function showSignedIn(user) {
  if (!user) return;

  const dashboardUrl = import.meta.env.DEV
    ? "/dashboard.html"
    : "/dashboard";

  if (window.location.pathname !== dashboardUrl) {
    window.location.replace(dashboardUrl);
  }
}

onAuthStateChanged(auth, (user) => {
  if (user) showSignedIn(user);
});

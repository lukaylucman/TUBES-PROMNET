
// ==================================================
// ARELIO WELCOME BANNER
// ==================================================

import { onAuthStateChanged } from "firebase/auth";
import { auth } from "./firebase.js";

const welcomeName = document.getElementById("welcomeName");
const welcomeGreeting = document.getElementById("welcomeGreeting");
const welcomeEmoji = document.getElementById("welcomeEmoji");

let currentUser = null;

// ==================================================
// 1. MENENTUKAN NAMA PANGGILAN
// ==================================================

function getNickname(user) {

  // Prioritas nama panggilan pilihan pengguna
  const savedNickname = localStorage.getItem(
    `arelio-nickname-${user.uid}`
  );

  if (savedNickname && savedNickname.trim()) {
    return savedNickname.trim();
  }

  // Mengambil nama asli pengguna
  const fullName = user.displayName?.trim() || "";

  if (!fullName) {
    return user.email?.split("@")[0] || "Learner";
  }

  const names = fullName.split(/\s+/);

  const specialNames = [
    "muhammad",
    "muhamad",
    "mohammad",
    "mohamad",
    "mohammed",
    "muhammed",
    "muh",
    "moh",
    "m"
  ];

  const firstName = names[0]
    .toLowerCase()
    .replace(/\./g, "");

  // Jika nama pertama Muhammad atau variasinya
  if (
    specialNames.includes(firstName) &&
    names.length > 1
  ) {
    return names[1];
  }

  // Menggunakan nama pertama
  return names[0];
}

// ==================================================
// 2. SAPAAN BERDASARKAN WAKTU
// ==================================================

function getGreeting() {

  const hour = new Date().getHours();

  if (hour >= 4 && hour < 11) {
    return {
      text: "Selamat pagi,",
      emoji: "☀️"
    };
  }

  if (hour >= 11 && hour < 15) {
    return {
      text: "Selamat siang,",
      emoji: "🌤️"
    };
  }

  if (hour >= 15 && hour < 18) {
    return {
      text: "Selamat sore,",
      emoji: "🍃"
    };
  }

  return {
    text: "Selamat malam,",
    emoji: "🌙"
  };
}

// ==================================================
// 3. MEMPERBARUI WELCOME BANNER
// ==================================================

function updateWelcome() {

  if (!currentUser) return;

  const nickname = getNickname(currentUser);
  const greeting = getGreeting();

  welcomeName.textContent = nickname;
  welcomeGreeting.textContent = greeting.text;
  welcomeEmoji.textContent = greeting.emoji;
}

// Mengambil akun pengguna dari Firebase
onAuthStateChanged(auth, (user) => {

  currentUser = user;

  if (user) {
    updateWelcome();
  }
});

// Memperbarui sapaan secara otomatis setiap menit
setInterval(() => {

  if (!currentUser) return;

  const greeting = getGreeting();

  if (welcomeEmoji.textContent !== greeting.emoji) {
    updateWelcome();
  }

}, 60000);

// Memperbarui nama panggilan ketika profil diubah
window.addEventListener("nicknameUpdated", updateWelcome);

// ==================================================
// 4. TOMBOL MULAI BELAJAR
// ==================================================

document
  .getElementById("startLearning")
  .addEventListener("click", () => {

    document
      .querySelector('.nav-item[data-page="My Materials"]')
      ?.click();

  });

// Menampilkan ikon Lucide
window.lucide?.createIcons();

// ==================================================
// 5. NAVIGASI STATISTICS CARDS
// ==================================================

document
  .querySelectorAll("[data-stat-page]")
  .forEach((card) => {

    card.addEventListener("click", () => {

      const page = card.dataset.statPage;

      document
        .querySelector(`.nav-item[data-page="${page}"]`)
        ?.click();

    });

  });

// ==================================================
// NAVIGASI MATERI TERBARU & AKSES CEPAT
// ==================================================

document
  .querySelectorAll("[data-quick-page]")
  .forEach((button) => {

    button.addEventListener("click", () => {

      const page = button.dataset.quickPage;

      document
        .querySelector(`.nav-item[data-page="${page}"]`)
        ?.click();

      window.scrollTo({
        top: 0,
        behavior: "instant"
      });

    });

  });
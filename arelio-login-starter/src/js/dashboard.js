
// ==================================================
// NAVIGASI DASHBOARD ARELIO
// ==================================================

import { onAuthStateChanged } from "firebase/auth";
import { auth } from "./firebase.js";
import { logOut } from "./auth.js";


// Menampilkan ikon Lucide
window.lucide?.createIcons();

// Mengambil elemen navigasi
const navigationItems = document.querySelectorAll("[data-page]");
const pageTitle = document.getElementById("pageTitle");
const contentTitle = document.getElementById("contentTitle");

const sidebar = document.getElementById("sidebar");
const sidebarOverlay = document.getElementById("sidebarOverlay");
const openMobileMenu = document.getElementById("openMobileMenu");

// Mengatur menu yang sedang aktif
function changePage(page) {

  navigationItems.forEach((item) => {
    const isActive = item.dataset.page === page;

    item.classList.toggle("active", isActive);

    if (isActive) {
      item.setAttribute("aria-current", "page");
    } else {
      item.removeAttribute("aria-current");
    }
  });

  pageTitle.textContent =
    page === "My Materials" ? "Materi Saya" : page === "Quiz" ? "Quiz Studio" : page;

  // Deskripsi khusus halaman Materi Saya
  document.getElementById("materialsSubtitle").hidden =
    page !== "My Materials";

    // Menampilkan banner hanya pada Dashboard
    document.getElementById("welcomeBanner").hidden =
    page !== "Dashboard";

    // Menampilkan statistik hanya pada halaman Dashboard
    document.getElementById("learningOverview").hidden =
    page !== "Dashboard";

    // Menampilkan grafik aktivitas belajar
    document.getElementById("learningActivity").hidden =
    page !== "Dashboard";

    // Menampilkan Jadwal Belajar
    document.getElementById("studySchedule").hidden =
      page !== "Dashboard";

    // Menampilkan Materi Terbaru dan Akses Cepat
    document.getElementById("dashboardResources").hidden =
      page !== "Dashboard";

    // Menampilkan halaman My Materials
    document.getElementById("materialsPage").hidden =
      page !== "My Materials";

    // Placeholder hanya untuk halaman lain
    document.querySelector(".dashboard-placeholder").hidden =
      page === "Dashboard" || page === "My Materials" || page === "Settings" || page === "Quiz" || page === "Study Planner" || page === "My Progress" || page === "Achievements" || page === "My Profile";
    document.getElementById("profilePage").hidden = page !== "My Profile";
    document.getElementById("progressPage").hidden = page !== "My Progress";
    document.getElementById("achievementsPage").hidden = page !== "Achievements";
    document.getElementById("plannerPage").hidden = page !== "Study Planner";
    document.getElementById("quizPage").hidden = page !== "Quiz";

    document.getElementById("settingsPage").hidden = page !== "Settings";

  contentTitle.textContent =
    page === "Dashboard" ? "Welcome to Arelio!" : page;

  closeSidebar();
  // Reset posisi scroll setiap navigasi halaman
  window.scrollTo({
    top: 0,
    left: 0,
    behavior: "instant"
  });
}

// Event klik setiap menu
navigationItems.forEach((item) => {
  item.addEventListener("click", () => {
    changePage(item.dataset.page);
  });
});

// Membuka sidebar pada HP
// Elemen menu More yang baru
const mobileMoreMenu =
  document.getElementById("mobileMoreMenu");

// Membuka floating menu
function openSidebar() {

  // Mengambil nama pengguna
  const userName = document.getElementById(
    "sidebarUserName"
  ).textContent;

  document.getElementById("moreUserName").textContent =
    userName;

  // Memastikan sidebar lama tidak terbuka
  sidebar.classList.remove("is-open");

  // Membuka menu baru
  mobileMoreMenu.inert = false;
  mobileMoreMenu.classList.add("is-open");

  sidebarOverlay.classList.add("is-open");

  openMobileMenu.setAttribute(
    "aria-expanded", "true"
  );
}

// Menutup floating menu
function closeSidebar() {

  if (mobileMoreMenu.contains(document.activeElement)) {
    openMobileMenu.focus({ preventScroll: true });
  }

  mobileMoreMenu.classList.remove("is-open");
  mobileMoreMenu.inert = true;

  sidebar.classList.remove("is-open");
  sidebarOverlay.classList.remove("is-open");

  openMobileMenu.setAttribute(
    "aria-expanded", "false"
  );
}

openMobileMenu.setAttribute(
  "aria-expanded", "false"
);
openMobileMenu.setAttribute(
  "aria-controls", "mobileMoreMenu"
);

openMobileMenu.addEventListener("click", () => {

  if (mobileMoreMenu.classList.contains("is-open")) {
    closeSidebar();
  } else {
    openSidebar();
  }

});
sidebarOverlay.addEventListener("click", closeSidebar);

// Menutup menu dengan tombol Escape
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeSidebar();
  }
});

// Menetapkan halaman awal
changePage("Dashboard");

// Memeriksa status login pengguna
onAuthStateChanged(auth, (user) => {
  if (!user) {
    window.location.replace("/");
    return;
  }

  // Membersihkan URL dashboard
  window.history.replaceState(null, "", "/");

  // Menampilkan nama pengguna pada sidebar
  document.getElementById("sidebarUserName").textContent =
    user.displayName || user.email || "Learner";
});

// Fungsi logout
document.getElementById("dashboardLogout")
  .addEventListener("click", async () => {
    await logOut();
    window.location.replace("/");
  });

  // Logout melalui menu More mobile
document
  .getElementById("mobileMoreLogout")
  .addEventListener("click", () => {

    closeSidebar();

    document
      .getElementById("dashboardLogout")
      .click();

  });

// Menutup menu ketika beralih ke desktop
window.matchMedia("(min-width: 801px)")
  .addEventListener("change", (event) => {

    if (event.matches) {
      closeSidebar();
    }

  });


// Pengaturan Google Drive: buka/tutup detail dengan ikon pencil.
const driveEditToggle = document.getElementById("driveEditToggle");
const driveEditPanel = document.getElementById("driveEditPanel");
function setDriveEditExpanded(expanded) {
  driveEditPanel.hidden = !expanded;
  driveEditToggle.setAttribute("aria-expanded", String(expanded));
  driveEditToggle.setAttribute("aria-label", expanded ? "Tutup pengaturan Google Drive" : "Buka pengaturan Google Drive");
}
driveEditToggle.addEventListener("click", () => {
  setDriveEditExpanded(driveEditPanel.hidden);
});
navigationItems.forEach(item => item.addEventListener("click", () => {
  setDriveEditExpanded(false);
}));

import { testAI } from "./ai.js";

if (import.meta.env.DEV) {
  window.testArelioAI = async () => {
    try {
      const result = await testAI();
      console.log("ARELIO AI:", result);
    } catch (error) {
      console.error("AI ERROR:", error);
    }
  };
}
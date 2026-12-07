import {dateKey,dayAgendas,plannerReady,agendaRow,openPlanner} from "./planner.js";

// ==================================================
// ARELIO - KALENDER JADWAL BELAJAR
// ==================================================

const scheduleDays =
  document.getElementById("scheduleDays");

const scheduleMonth =
  document.getElementById("scheduleMonth");

const selectedScheduleDate =
  document.getElementById("selectedScheduleDate");

const scheduleCount =
  document.getElementById("scheduleCount");

const today = new Date();
today.setHours(0, 0, 0, 0);

let selectedDate = new Date(today);

const dayNames = [
  "Sen",
  "Sel",
  "Rab",
  "Kam",
  "Jum",
  "Sab",
  "Min"
];

// ==================================================
// MENENTUKAN AWAL MINGGU
// ==================================================

function getMonday(date) {

  const monday = new Date(date);

  const day = (monday.getDay() + 6) % 7;

  monday.setDate(monday.getDate() - day);
  monday.setHours(0, 0, 0, 0);

  return monday;
}

let currentMonday = getMonday(today);

// Membandingkan tanggal
function isSameDate(first, second) {

  return (
    first.getFullYear() === second.getFullYear() &&
    first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate()
  );
}

// ==================================================
// MENAMPILKAN KALENDER
// ==================================================

function renderSchedule() {

  scheduleDays.innerHTML = "";

  scheduleMonth.textContent =
    selectedDate.toLocaleDateString("id-ID", {
      month: "long",
      year: "numeric"
    });

  for (let i = 0; i < 7; i++) {

    const date = new Date(currentMonday);

    date.setDate(date.getDate() + i);

    const button = document.createElement("button");

    button.type = "button";
    button.className = "schedule-day";

    const isToday = isSameDate(date, today);

    const isSelected =
      isSameDate(date, selectedDate);

    button.classList.toggle("today", isToday);

    button.classList.toggle("selected", isSelected);

    button.setAttribute(
      "aria-pressed",
      String(isSelected)
    );

    button.setAttribute(
      "aria-label",
      date.toLocaleDateString("id-ID", {
        dateStyle: "full"
      })
    );

    button.innerHTML = `
      <span class="schedule-day-name">
        ${dayNames[i]}
      </span>

      <strong class="schedule-day-number">
        ${date.getDate()}
      </strong>

      <span class="schedule-day-dot"></span>
    `;

    button.addEventListener("click", () => {

      selectedDate = new Date(date);

      renderSchedule();

      scheduleDays.children[i]?.focus({
        preventScroll: true
      });

    });

    button.classList.toggle("has-agenda",dayAgendas(dateKey(date)).length>0);
    scheduleDays.appendChild(button);
  }

  // Informasi tanggal yang dipilih
  selectedScheduleDate.textContent =
    selectedDate.toLocaleDateString("id-ID", {

      weekday: "long",
      day: "numeric",
      month: "long"

    });

  // Data awal sebelum Firestore terhubung
  const items=dayAgendas(dateKey(selectedDate));
  scheduleCount.textContent=plannerReady()?`${items.length} agenda`:"Memuat…";
  const list=document.getElementById("dashboardAgendaList");list.replaceChildren();items.forEach(a=>agendaRow(list,a,true));
  document.querySelector("#studySchedule .schedule-empty").hidden=!plannerReady()||items.length>0;
}

// ==================================================
// BERPINDAH MINGGU
// ==================================================

function changeWeek(direction) {

  currentMonday.setDate(
    currentMonday.getDate() + direction * 7
  );

  selectedDate = new Date(currentMonday);

  renderSchedule();
}

document
  .getElementById("previousWeek")
  .addEventListener("click", () => {

    changeWeek(-1);

  });

document
  .getElementById("nextWeek")
  .addEventListener("click", () => {

    changeWeek(1);

  });

// ==================================================
// NAVIGASI STUDY PLANNER
// ==================================================

function openStudyPlanner() {

  document
    .querySelector('.nav-item[data-page="Study Planner"]')
    ?.click();

}

document
  .getElementById("addSchedule")
  .addEventListener("click", () => openPlanner(dateKey(selectedDate),true));

document
  .getElementById("viewAllSchedules")
  .addEventListener("click", () => openPlanner(dateKey(selectedDate)));

// Menampilkan kalender pertama kali
renderSchedule();
window.addEventListener("arelioSchedulesChanged",renderSchedule);

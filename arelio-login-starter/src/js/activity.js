import { studyActivityRows, studyStatsReady, studyStatsError, dateKey } from "./planner.js";

// ==================================================
// ARELIO - AKTIVITAS BELAJAR
// ==================================================

const activityBars = document.getElementById("activityBars");
const activityAxis = document.getElementById("activityAxis");
const activityPeriod = document.getElementById("activityPeriod");
const weeklyStudyTime = document.getElementById("weeklyStudyTime");
const activityMessage = document.getElementById("activityMessage");

const days = [
  "Sen",
  "Sel",
  "Rab",
  "Kam",
  "Jum",
  "Sab",
  "Min"
];

// Minggu lokal: Senin sampai Minggu, bukan tujuh hari terakhir.
function weeklySeconds(period, now = new Date()) {
  const monday = new Date(now);
  monday.setHours(0,0,0,0);
  monday.setDate(monday.getDate() - (monday.getDay()+6)%7 - (period==="previous"?7:0));
  const keys = Array.from({length:7},(_,i)=>{
    const d=new Date(monday);
    d.setDate(d.getDate()+i);
    return dateKey(d);
  });
  const data=Array(7).fill(0);
  for(const row of studyActivityRows()){
    const i=keys.indexOf(row.date);
    if(i>=0)data[i]+=Math.max(0,Number(row.seconds)||0);
  }
  return data;
}

// ==================================================
// MENAMPILKAN GRAFIK
// ==================================================

function renderActivity(period = "current") {

  const seconds = weeklySeconds(period);
  const data = seconds.map(s=>s/60);
  const todayIndex = (new Date().getDay()+6)%7;

  const maxMinutes = Math.max(
    60,
    Math.ceil(Math.max(...data) / 60) * 60
  );

  const totalMinutes = data.reduce(
    (total, minutes) => total + minutes,
    0
  );

  weeklyStudyTime.textContent = studyStatsReady() ? `${Math.floor(seconds.reduce((n,s)=>n+s,0)/60)} menit` : "…";

  // Menampilkan angka sumbu vertikal
  activityAxis.innerHTML = "";

  for (let i = 4; i >= 0; i--) {

    const label = document.createElement("span");

    label.textContent = `${(maxMinutes / 4) * i}m`;

    activityAxis.appendChild(label);
  }

  // Menampilkan batang grafik
  activityBars.innerHTML = "";

  data.forEach((minutes, index) => {

    const column = document.createElement("div");
    column.className = "chart-column";

    if (period === "current" && index === todayIndex) {
      column.classList.add("today");
    }

    const track = document.createElement("div");
    track.className = "chart-track";

    const duration = minutes<1 && seconds[index]>0 ? `${seconds[index]} detik` : `${Math.floor(minutes)} menit`;
    track.title = `${days[index]}: ${duration}`;

    track.setAttribute("role", "img");
    track.setAttribute(
      "aria-label",
      `${days[index]}: ${duration} belajar`
    );

    const fill = document.createElement("div");
    fill.className = "chart-fill";

    const percentage = (minutes / maxMinutes) * 100;

    fill.style.height = studyStatsReady() ? `${percentage}%` : "0%";

    const dayLabel = document.createElement("span");
    dayLabel.className = "chart-day";
    dayLabel.textContent = days[index];

    track.appendChild(fill);
    column.append(track, dayLabel);
    activityBars.appendChild(column);

  });

  // Pesan berdasarkan aktivitas pengguna
  if (!studyStatsReady()) {
    activityMessage.textContent = studyStatsError() ? "Riwayat belajar belum dapat dibaca. Periksa Firestore Rules." : "Memuat aktivitas belajar...";
  } else if (totalMinutes === 0) {

    activityMessage.textContent =
      "Perjalanan hebat dimulai dari langkah kecil. Yuk, mulai belajar hari ini!";

  } else {

    activityMessage.textContent =
      "Kerja bagus! Terus pertahankan konsistensi belajarmu.";

  }
}

// Mengganti periode grafik
activityPeriod.addEventListener("change", () => {
  renderActivity(activityPeriod.value);
});

// Perbarui saat snapshot agenda/riwayat sesi berubah.
window.addEventListener("arelioSchedulesChanged",()=>renderActivity(activityPeriod.value));
window.addEventListener("focus",()=>renderActivity(activityPeriod.value));
document.addEventListener("visibilitychange",()=>{if(!document.hidden)renderActivity(activityPeriod.value);});
setInterval(()=>renderActivity(activityPeriod.value),60000);
renderActivity(activityPeriod.value);

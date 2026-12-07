/* ==================================================
   ARELIO - MY MATERIALS
   ================================================== */

import { upcomingMaterialAgenda, scheduleMaterial } from './planner.js';
import { onAuthStateChanged } from "firebase/auth";
import { openMaterialViewer, closeMaterialViewer, syncMaterialViewer } from "./material-viewer.js";
import { auth, db } from "./firebase.js";
import { refreshDriveUI, connectGoogleDrive, getDriveAccount, clearDriveConnection } from "./drive.js";
import {
  collection, doc, onSnapshot, setDoc, updateDoc,
  deleteDoc, runTransaction, arrayUnion, serverTimestamp
} from "firebase/firestore";

const $ = (id) => document.getElementById(id);

const allowedColors = [
  "green",
  "blue",
  "pink",
  "yellow",
  "purple"
];

let folders = [];
let currentUserId = null;
let selectedColor = "green";
let editingFolderId = null;
let openedFolderId = null;
let unsubscribeFolders = null;
let accountVersion = 0;
let databaseReady = false;
let busy = false;
let materials = [], unsubscribeMaterials = null, materialsReady = false, materialBusy = false;
let materialType = "pdf", materialFolderId = null;

const dialog = $("folderDialog");
const folderForm = $("folderForm");

/* ==================================================
   PENYIMPANAN DATA PER AKUN
   ================================================== */

function folderCollection(uid) {
  return collection(db, "users", uid, "folders");
}

function folderRef(uid, id) {
  return doc(folderCollection(uid), id);
}

// Migrasi hanya folder lama yang valid. ID lama dipertahankan.
// Penanda di dokumen pengguna mencegah folder lama muncul kembali
// setelah folder tersebut dihapus dari Firestore.
async function migrateLocalFolders(uid, version) {
  const key = `arelio_folders_${uid}`;
  const raw = localStorage.getItem(key);
  if (!raw) return;

  const saved = JSON.parse(raw);
  if (!Array.isArray(saved)) throw new Error("Format folder lama tidak valid.");

  const valid = saved.filter(folder => folder &&
    typeof folder.id === "string" && folder.id.length > 0 &&
    !folder.id.includes("/") && ![".", ".."].includes(folder.id) &&
    typeof folder.name === "string" && folder.name.trim() &&
    allowedColors.includes(folder.color));

  const userRef = doc(db, "users", uid);
  for (const folder of valid) {
    if (version !== accountVersion) return;
    const ref = folderRef(uid, folder.id);
    await runTransaction(db, async transaction => {
      const profile = await transaction.get(userRef);
      const existing = await transaction.get(ref);
      const migrated = profile.data()?.legacyFolderMigrations;
      if (Array.isArray(migrated) && migrated.includes(folder.id)) return;
      if (!existing.exists()) {
        transaction.set(ref, {
          name: folder.name.trim(), color: folder.color,
          createdAt: Number.isFinite(folder.createdAt) ? folder.createdAt : Date.now(),
          updatedAt: serverTimestamp()
        });
      }
      transaction.set(userRef, {
        legacyFolderMigrations: arrayUnion(folder.id)
      }, { merge: true });
    });
  }
  // Simpan data lokal asli sebagai cadangan sampai migrasi berhasil.
  if (version === accountVersion && valid.length === saved.length &&
      localStorage.getItem(key) === raw) {
    localStorage.removeItem(key);
  }
}

function startFolderListener(uid, version) {
  unsubscribeFolders = onSnapshot(folderCollection(uid),
    { includeMetadataChanges: true }, snapshot => {
      if (version !== accountVersion) return;
      folders = snapshot.docs.map(item => ({ ...item.data(), id: item.id }))
        .filter(folder => typeof folder.name === "string" && allowedColors.includes(folder.color))
        .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
      databaseReady = !snapshot.metadata.fromCache;
      if (openedFolderId) {
        const folder = folders.find(item => item.id === openedFolderId);
        if (!folder) openedFolderId = null;
        else {
          $("openedFolderName").textContent = folder.name;
          $("openedFolderIcon").className = `opened-folder-icon folder-${folder.color}`;
        }
      }
      if (!databaseReady && !busy) $("materialsStatus").textContent = "Menunggu koneksi Firestore...";
      else if ($("materialsStatus").textContent === "Menunggu koneksi Firestore...") $("materialsStatus").textContent = "";
      renderFolders();
    }, error => {
      if (version !== accountVersion) return;
      databaseReady = false;
      console.error(error);
      $("materialsStatus").textContent = `Gagal membaca folder (${error.code || "error"}). Muat ulang halaman.`;
      renderFolders();
    });
}

function setFolderBusy(value) {
  busy = value;
  $("saveFolder").disabled = value;
  $("closeFolderDialog").disabled = value;
  $("cancelFolderDialog").disabled = value;
  $("createFolderTop").disabled = value || !databaseReady;
  $("createFirstFolder").disabled = value || !databaseReady;
}

/* ==================================================
   IKON
   ================================================== */

function makeIcon(name) {

  const icon = document.createElement("i");
  icon.setAttribute("data-lucide", name);

  return icon;
}

function refreshIcons() {
  window.lucide?.createIcons();
}

/* ==================================================
   MEMBUAT KARTU FOLDER
   ================================================== */

function createFolderCard(folder) {

  const card = document.createElement("article");

  card.className =
    `materials-folder-card folder-${folder.color}`;

  const top = document.createElement("div");
  top.className = "folder-card-top";

  const icon = document.createElement("div");
  icon.className = "folder-card-icon";
  icon.appendChild(makeIcon("folder"));

  const actions = document.createElement("div");
  actions.className = "folder-card-actions";


// ==================================================
// DROPDOWN MENU FOLDER
// ==================================================

const menuButton = document.createElement("button");

menuButton.type = "button";
menuButton.className = "folder-menu-trigger";

menuButton.setAttribute("aria-label", "Opsi folder");
menuButton.setAttribute("aria-expanded", "false");

menuButton.appendChild(
  makeIcon("ellipsis-vertical")
);

// Wadah dropdown

const dropdown = document.createElement("div");

dropdown.className = "folder-dropdown";
dropdown.hidden = true;

// Pilihan ubah nama

const edit = document.createElement("button");

edit.type = "button";
edit.className = "folder-dropdown-item";

edit.appendChild(makeIcon("pencil"));

const editText = document.createElement("span");
editText.textContent = "Ubah nama";

edit.appendChild(editText);

edit.addEventListener("click", () => {

  closeFolderMenus();

  openFolderDialog(folder);

});

// Pilihan hapus folder

const remove = document.createElement("button");

remove.type = "button";
remove.className = "folder-dropdown-item folder-delete";

remove.appendChild(makeIcon("trash-2"));

const removeText = document.createElement("span");
removeText.textContent = "Hapus folder";

remove.appendChild(removeText);

remove.addEventListener("click", () => {

  closeFolderMenus();

  deleteFolder(folder.id);

});

// Membuka dan menutup dropdown

menuButton.addEventListener("click", (event) => {

  event.stopPropagation();

  const wasOpen = !dropdown.hidden;

  closeFolderMenus();

  if (!wasOpen) {

    dropdown.hidden = false;

    card.classList.add("menu-open");

    menuButton.setAttribute(
      "aria-expanded", "true"
    );

  }

});

dropdown.append(edit, remove);

actions.append(menuButton, dropdown);


  top.append(icon, actions);

  // Tombol membuka folder

  const open = document.createElement("button");

  open.type = "button";
  open.className = "folder-card-open";

  const title = document.createElement("strong");

  title.textContent = folder.name;
  title.className = "notranslate";
  title.setAttribute("translate", "no");

  const count = document.createElement("span");
  count.textContent = `${materials.filter(m => m.folderId === folder.id).length} materi`;

  open.append(title, count);

  open.addEventListener("click", () => {
    openFolder(folder.id);
  });

  card.append(top, open);

  // Ikon untuk membuka folder
  const openArrow = document.createElement("span");

  openArrow.className = "folder-open-arrow";
  openArrow.setAttribute("aria-hidden", "true");
  openArrow.appendChild(makeIcon("arrow-up-right"));

  open.appendChild(openArrow);

  // Seluruh kartu dapat diklik
  card.addEventListener("click", (event) => {
    if (event.target.closest(".folder-card-actions, button")) {
      return;
    }

    openFolder(folder.id);
  });

  return card;
}

/* ==================================================
   MENAMPILKAN DAFTAR FOLDER
   ================================================== */

function renderFolders() {

  $("materialsFolderCount").textContent = folders.length;

  $("folderListCount").textContent =
    `${folders.length} folder`;

  $("materialsFileCount").textContent = materialsReady ? String(materials.length) : "…";
  $("totalMaterials").textContent = materialsReady ? String(materials.length) : "…";
  const progress = $("totalProgress");
  if(progress)progress.textContent = materialsReady
    ? `${materials.length ? Math.round(materials.filter(m=>m.learned===true).length/materials.length*100) : 0}%`
    : "…";

  const hasFolders = folders.length > 0;

  $("materialsOnboarding").hidden =
    hasFolders || openedFolderId !== null;

  $("materialsWorkspace").hidden =
    !hasFolders || openedFolderId !== null;

  $("folderView").hidden =
    openedFolderId === null;

  $("createFolderTop").disabled = !currentUserId || !databaseReady || busy;
  $("createFirstFolder").disabled = !currentUserId || !databaseReady || busy;

  const grid = $("folderGrid");
  grid.replaceChildren();

  const search =
    $("folderSearch").value.trim().toLowerCase();

  const filtered = folders.filter((folder) =>
    folder.name.toLowerCase().includes(search)
  );

  filtered.forEach((folder) => {
    grid.appendChild(createFolderCard(folder));
  });

  // Tombol buat folder tambahan

  if (!search && hasFolders) {

    const add = document.createElement("button");

    add.type = "button";
    add.className = "folder-create-card";

    add.appendChild(makeIcon("folder-plus"));

    const text = document.createElement("span");
    text.textContent = "Folder baru";

    add.appendChild(text);

    add.addEventListener("click", () => {
      openFolderDialog();
    });

    grid.appendChild(add);
  }

  $("folderNoResults").hidden =
    !search || filtered.length > 0;

  refreshDriveUI();
  renderMaterialList();
  refreshIcons();
}

/* ==================================================
   PEMILIHAN WARNA
   ================================================== */

function chooseColor(color) {

  if (!allowedColors.includes(color)) return;

  selectedColor = color;

  document
    .querySelectorAll("[data-folder-color]")
    .forEach((button) => {

      button.setAttribute(
        "aria-pressed",
        String(button.dataset.folderColor === color)
      );

    });
}

document
  .querySelectorAll("[data-folder-color]")
  .forEach((button) => {

    button.addEventListener("click", () => {
      chooseColor(button.dataset.folderColor);
    });

  });

/* ==================================================
   MODAL BUAT & EDIT FOLDER
   ================================================== */

function openFolderDialog(folder = null) {

  if (!currentUserId || !databaseReady || busy) return;

  editingFolderId = folder?.id || null;

  $("folderDialogTitle").textContent =
    folder ? "Edit folder" : "Buat folder baru";

  $("saveFolder").textContent =
    folder ? "Simpan perubahan" : "Buat folder";

  $("folderName").value = folder?.name || "";

  $("folderFormError").textContent = "";

  chooseColor(folder?.color || "green");

  if (!dialog.open) {
    dialog.showModal();
  }

  $("folderName").focus({ preventScroll: true });
}

function closeFolderDialog() {

  if (dialog.open) {
    dialog.close();
  }

  editingFolderId = null;
}

$("createFolderTop").addEventListener("click", () => {
  openFolderDialog();
});

$("createFirstFolder").addEventListener("click", () => {
  openFolderDialog();
});

$("closeFolderDialog").addEventListener(
  "click", closeFolderDialog
);

$("cancelFolderDialog").addEventListener(
  "click", closeFolderDialog
);

dialog.addEventListener("cancel", event => {
  if (busy) event.preventDefault();
});

dialog.addEventListener("close", () => {
  editingFolderId = null;
});

/* ==================================================
   MENYIMPAN FOLDER
   ================================================== */

folderForm.addEventListener("submit", async (event) => {

  event.preventDefault();
  if (!currentUserId || !databaseReady || busy) return;

  const name = $("folderName").value.trim();

  $("folderFormError").textContent = "";

  if (!name) {

    $("folderFormError").textContent =
      "Nama folder tidak boleh kosong.";

    return;
  }

  const duplicate = folders.some((folder) =>
    folder.name.toLowerCase() === name.toLowerCase() &&
    folder.id !== editingFolderId
  );

  if (duplicate) {

    $("folderFormError").textContent =
      "Folder dengan nama tersebut sudah ada.";

    return;
  }

  const uid = currentUserId;
  const version = accountVersion;
  const editId = editingFolderId;
  const color = selectedColor;
  setFolderBusy(true);
  try {
    if (editId) {
      await updateDoc(folderRef(uid, editId), {
        name, color, updatedAt: serverTimestamp()
      });
    } else {
      await setDoc(doc(folderCollection(uid)), {
        name, color, createdAt: Date.now(), updatedAt: serverTimestamp()
      });
    }
    if (version !== accountVersion) return;
    closeFolderDialog();
    openedFolderId = null;
    $("folderSearch").value = "";
    $("materialsStatus").textContent = "Folder berhasil disimpan.";
    renderFolders();
  } catch (error) {
    if (version !== accountVersion) return;
    console.error(error);
    $("folderFormError").textContent = `Folder tidak dapat disimpan (${error.code || "error"}).`;
  } finally {
    if (version === accountVersion) setFolderBusy(false);
  }

});

/* ==================================================
   MEMBUKA FOLDER
   ================================================== */

function openFolder(id) {

  const folder = folders.find((item) => item.id === id);

  if (!folder) return;

  openedFolderId = id;

  $("openedFolderName").textContent = folder.name;

  $("openedFolderIcon").className =
    `opened-folder-icon folder-${folder.color}`;

  renderFolders();

  window.scrollTo(0, 0);
}

function backToFolders() {

  openedFolderId = null;

  renderFolders();
}

$("backToFolders").addEventListener(
  "click", backToFolders
);

/* ==================================================
   MENGHAPUS FOLDER
   ================================================== */

async function deleteFolder(id) {

  if (!currentUserId || !databaseReady || busy) return;

  const folder = folders.find((item) => item.id === id);

  if (!folder) return;

  const confirmed = window.confirm(
    `Hapus folder "${folder.name}"?`
  );

  if (!confirmed) return;

  const uid = currentUserId;
  const version = accountVersion;
  setFolderBusy(true);
  try {
    await runTransaction(db, async tx => {
      const ref = folderRef(uid, id);
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      if ((snap.data().materialCount || 0) > 0) throw new Error("folder-not-empty");
      tx.delete(ref);
    });
    if (version !== accountVersion) return;
    openedFolderId = null;
    $("materialsStatus").textContent = "Folder berhasil dihapus.";
    renderFolders();
  } catch (error) {
    if (version !== accountVersion) return;
    console.error(error);
    $("materialsStatus").textContent = error.message === "folder-not-empty" ? "Hapus materi dari folder terlebih dahulu." : `Folder tidak dapat dihapus (${error.code || "error"}).`;
  } finally {
    if (version === accountVersion) setFolderBusy(false);
  }

}

/* ==================================================
   PENCARIAN
   ================================================== */

$("folderSearch").addEventListener(
  "input", renderFolders
);

/* Kembali ke daftar folder saat memilih menu Materi */

document
  .querySelectorAll('[data-page="My Materials"]')
  .forEach((button) => {

    button.addEventListener("click", () => {

      openedFolderId = null;

      $("materialsStatus").textContent = "";

      renderFolders();

    });

  });

/* ==================================================
   IDENTITAS PENGGUNA FIREBASE
   ================================================== */

renderFolders();

onAuthStateChanged(auth, async (user) => {
  const version = ++accountVersion;
  unsubscribeFolders?.();
  unsubscribeMaterials?.(); unsubscribeMaterials = null; materials = []; materialsReady = false; materialBusy = false;
  $("materialDialog").close(); $("renameMaterialDialog").close(); closeMaterialViewer(); $("materialStatus").textContent = "";
  unsubscribeFolders = null;
  closeFolderDialog();
  currentUserId = user?.uid || null;
  databaseReady = false;
  folders = [];
  openedFolderId = null;
  setFolderBusy(false);
  materialWorking(false);
  $("folderSearch").value = "";
  $("materialsStatus").textContent = user ? "Menunggu koneksi Firestore..." : "";
  renderFolders();
  if (!user) return;
  unsubscribeMaterials = onSnapshot(collection(db,"users",user.uid,"materials"), {includeMetadataChanges:true}, snap => {
    if (version !== accountVersion) return;
    materials = snap.docs.map(d=>({...d.data(),id:d.id})).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
    materialsReady = !snap.metadata.fromCache; syncMaterialViewer(materials); renderFolders();
  }, error => { if(version===accountVersion){ materialsReady=false; $("materialStatus").textContent="Gagal membaca materi. Periksa Firestore Rules."; console.error(error); renderFolders(); } });
  try {
    await migrateLocalFolders(user.uid, version);
  } catch (error) {
    if (version !== accountVersion) return;
    console.error(error);
    $("materialsStatus").textContent = "Migrasi folder lama belum selesai. Data lokal dipertahankan. Muat ulang untuk mencoba lagi.";
  }
  if (version === accountVersion) startFolderListener(user.uid, version);

});


// ==================================================
// MENUTUP DROPDOWN FOLDER
// ==================================================

function closeFolderMenus() {

  document
    .querySelectorAll(".folder-dropdown")
    .forEach((menu) => {
      menu.hidden = true;
    });

  document
    .querySelectorAll(".folder-menu-trigger")
    .forEach((button) => {
      button.setAttribute(
        "aria-expanded", "false"
      );
    });

  document
    .querySelectorAll(".materials-folder-card")
    .forEach((card) => {
      card.classList.remove("menu-open");
    });

}

// Menutup ketika klik di luar dropdown

document.addEventListener("click", (event) => {

  if (!event.target.closest(".folder-card-actions")) {

    closeFolderMenus();

  }

});

// Menutup menggunakan tombol Escape

document.addEventListener("keydown", (event) => {

  if (event.key === "Escape") {

    const activeButton = document.querySelector(
      '.folder-menu-trigger[aria-expanded="true"]'
    );

    closeFolderMenus();

    activeButton?.focus({
      preventScroll: true
    });

  }

});

// ==================================================
// MATERI: PDF, GAMBAR, CATATAN TEKS
// ==================================================
function materialRef(uid,id) { return doc(db,"users",uid,"materials",id); }
function renderMaterialList() {
  const list=$("materialList");
  const items=materials.filter(m=>m.folderId===openedFolderId);
  $("openedFolderCount").textContent=materialsReady ? `${items.length} materi` : "Memuat materi…";
  $("uploadFolderMaterial").disabled=!openedFolderId||!databaseReady||!materialsReady||materialBusy;
  $("materialEmpty").hidden=!openedFolderId||!materialsReady||items.length>0;
  list.replaceChildren();
  for(const m of items){
    const row=document.createElement("article"); row.className="material-row";
    const icon=document.createElement("span"); icon.className=`material-type-icon folder-${m.type==="pdf"?"pink":m.type==="image"?"blue":"yellow"}`;
    icon.append(makeIcon(m.type==="pdf"?"file-text":m.type==="image"?"image":"notebook-pen"));
    const info=document.createElement("div"); info.className="material-row-info";
    const title=document.createElement("strong"); title.textContent=m.name; title.translate=false;
    const sub=document.createElement("small"); sub.textContent=m.type==="text"?"Catatan teks":`${m.type==="pdf"?"PDF":"Gambar"} · ${Math.max(1,Math.round((m.size||0)/1024))} KB`;
    info.append(title,sub);
    const scheduled=upcomingMaterialAgenda(m.id);
    if(scheduled){const badge=document.createElement('span');badge.className='sp-material-badge';badge.append(makeIcon('calendar-clock'),document.createTextNode('Dijadwalkan · '+new Date(scheduled.date+'T12:00:00').toLocaleDateString('id-ID',{day:'numeric',month:'short'})+' · '+scheduled.time.replace(':','.')));info.append(badge);}

    const open=document.createElement("button"); open.type="button"; open.className="material-row-action"; open.setAttribute("aria-label","Buka materi"); open.append(makeIcon("book-open"));
    open.onclick=()=>openMaterialViewer(m);
    open.title="Baca materi";
    if(m.learned===true){ const done=document.createElement("span"); done.className="material-learned-label"; done.textContent=" · Dipelajari"; sub.append(done); }

    const actions=document.createElement("div"); actions.className="material-menu";
    const trigger=document.createElement("button"); trigger.type="button"; trigger.className="material-row-action material-menu-trigger"; trigger.setAttribute("aria-label","Opsi materi"); trigger.setAttribute("aria-expanded","false"); trigger.append(makeIcon("ellipsis-vertical")); trigger.disabled=materialBusy||!materialsReady;
    const menu=document.createElement("div"); menu.className="material-menu-panel"; menu.hidden=true;
    function option(label,iconName,fn,danger=false){const btn=document.createElement("button");btn.type="button";btn.className=danger?"material-menu-danger":"";const span=document.createElement("span");span.textContent=label;btn.append(makeIcon(iconName),span);btn.onclick=()=>{closeMaterialMenus();fn();};return btn;}
    menu.append(option(m.type==="text"?"Ubah judul":"Ubah nama","pencil",()=>openRenameMaterial(m)),option("Jadwalkan belajar","calendar-plus",()=>scheduleMaterial(m)),option("Hapus","trash-2",()=>removeMaterial(m),true));
    trigger.onclick=e=>{e.stopPropagation();const wasOpen=!menu.hidden;closeMaterialMenus();menu.hidden=wasOpen;trigger.setAttribute("aria-expanded",String(!wasOpen));row.classList.toggle("material-menu-open",!wasOpen);};
    actions.append(trigger,menu);row.append(icon,info,open,actions); list.append(row);
  }
}
function chooseMaterialType(type){
  materialType=type;
  for(const b of document.querySelectorAll("[data-material-type]")) b.setAttribute("aria-pressed",String(b.dataset.materialType===type));
  $("materialFileFields").hidden=type==="text";
  $("materialTextFields").hidden=type!=="text";
  $("materialFile").accept=type==="pdf"?"application/pdf,.pdf":"image/jpeg,image/png,image/webp";
  $("materialFile").value=""; syncPickedFile(); $("materialFormError").textContent="";
}
function materialWorking(value){
  materialBusy=value; $("saveMaterial").disabled=value; $("closeMaterialDialog").disabled=value;
  for(const id of ["materialFile","materialFileName","materialTitle","materialText","cancelMaterial","renameMaterialName","saveRenameMaterial","closeRenameMaterial","cancelRenameMaterial"]) $(id).disabled=value;
  for(const b of document.querySelectorAll("[data-material-type]")) b.disabled=value;
  $("saveMaterial").textContent=value?"Memproses…":"Simpan materi"; renderFolders();
}
$("uploadFolderMaterial").addEventListener("click",()=>{
  if(materialBusy||!materialsReady||!databaseReady||!openedFolderId) return;
  materialFolderId=openedFolderId; $("materialForm").reset(); chooseMaterialType(getDriveAccount()?"pdf":"text");
  $("materialDialog").showModal();
});
for(const b of document.querySelectorAll("[data-material-type]")) b.addEventListener("click",()=>chooseMaterialType(b.dataset.materialType));
$("closeMaterialDialog").onclick=()=>{if(!materialBusy) $("materialDialog").close();};
$("materialDialog").addEventListener("cancel",e=>{if(materialBusy)e.preventDefault();});

async function uploadDriveFile(file, token, id, name) {
  const uid = currentUserId, version = accountVersion;
  const driveId = getDriveAccount()?.id;
  function checkAccount() {
    if (version !== accountVersion || currentUserId !== uid || getDriveAccount()?.id !== driveId) {
      throw new Error("Akun berubah. Upload dihentikan.");
    }
  }
  async function driveError(res) {
    if (res.status === 401) {
      clearDriveConnection();
      throw new Error("Akses Drive kedaluwarsa. Hubungkan kembali sebelum mencoba lagi.");
    }
    const detail = await res.json().catch(() => ({}));
    const reason = detail.error?.errors?.[0]?.reason;
    if (reason === "storageQuotaExceeded") throw new Error("Penyimpanan Google Drive kamu penuh.");
    throw new Error(`Upload Drive gagal (${res.status}). Periksa kuota, koneksi dan izin Drive.`);
  }
  const metadata = {name, mimeType:file.type, appProperties:{arelioMaterialId:id}};
  const start = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id", {
    method:"POST",
    headers:{Authorization:`Bearer ${token}`, "Content-Type":"application/json; charset=UTF-8", "X-Upload-Content-Type":file.type, "X-Upload-Content-Length":String(file.size)},
    body:JSON.stringify(metadata)
  });
  if (!start.ok) await driveError(start);
  const location = start.headers.get("Location");
  if (!location) throw new Error("Drive tidak mengembalikan sesi upload.");
  const session = new URL(location);
  if (session.protocol !== "https:" || !/(^|\.)googleapis\.com$/.test(session.hostname)) throw new Error("Alamat sesi upload tidak valid.");
  const chunkSize = 8 * 1024 * 1024;
  let offset = 0, retries = 0;
  async function complete(res) {
    const data = await res.json();
    if (!data.id) throw new Error("Drive tidak mengembalikan ID file.");
    return data.id;
  }
  function nextOffset(res) {
    const range = res.headers.get("Range");
    const match = range?.match(/^bytes=0-(\d+)$/i);
    return match ? Number(match[1])+1 : 0;
  }
  while (offset < file.size) {
    checkAccount();
    const end = Math.min(offset + chunkSize, file.size);
    $("saveMaterial").textContent = `Mengunggah ${Math.floor(offset/file.size*100)}%…`;
    let res;
    try {
      res = await fetch(session.href, {method:"PUT", headers:{Authorization:`Bearer ${token}`, "Content-Type":file.type, "Content-Range":`bytes ${offset}-${end-1}/${file.size}`}, body:file.slice(offset,end)});
    } catch (error) { res = null; }
    if (!res || res.status >= 500 || res.status === 429) {
      if (++retries > 4) throw new Error("Koneksi upload terputus. Periksa Google Drive sebelum mencoba ulang.");
      await new Promise(resolve=>setTimeout(resolve,1000*retries));
      checkAccount();
      try {
        res = await fetch(session.href,{method:"PUT",headers:{Authorization:`Bearer ${token}`,"Content-Range":`bytes */${file.size}`}});
      } catch { continue; }
      if (res.status >= 500 || res.status === 429) continue;
    }
    if (res.status === 200 || res.status === 201) {
      $("saveMaterial").textContent = "Menyimpan materi…";
      return complete(res);
    }
    if (res.status !== 308) await driveError(res);
    const next = nextOffset(res);
    if (next > file.size || next < 0) throw new Error("Status upload Drive tidak valid.");
    if (next <= offset) {
      if (++retries > 4) throw new Error("Upload tidak dapat dilanjutkan. Periksa koneksi dan coba lagi.");
    } else retries = 0;
    offset = next;
  }
  throw new Error("Drive belum mengonfirmasi upload selesai. Periksa file di Google Drive.");
}
$("materialForm").addEventListener("submit",async event=>{
  event.preventDefault();
  const uid=currentUserId, v=accountVersion, folderId=materialFolderId, type=materialType;
  if(!uid||!databaseReady||!materialsReady||materialBusy||!folders.some(f=>f.id===folderId))return;
  const errorBox=$("materialFormError"); errorBox.textContent="";
  const file=$("materialFile").files[0], name=$("materialTitle").value.trim(), text=$("materialText").value.trim();
  const drive=getDriveAccount();
  const uploadName=type==="text"?name:buildFileName($("materialFileName").value,$("materialExtension").textContent);
  if(type!=="text" && !uploadName){errorBox.textContent="Isi nama file yang valid.";return;}
  if(type==="text" && (!name||!text)){errorBox.textContent="Isi judul dan catatan terlebih dahulu.";return;}
  if(type!=="text"){
    if(!drive){errorBox.textContent="Hubungkan Google Drive di dalam folder terlebih dahulu, atau pilih catatan teks.";return;}
    const allowed=type==="pdf"?["application/pdf"]:["image/jpeg","image/png","image/webp"];
    if(!file||!allowed.includes(file.type)||!file.size){errorBox.textContent="Pilih file dengan format yang sesuai dan tidak kosong.";return;}
  }
  const ref=doc(collection(db,"users",uid,"materials"));
  materialWorking(true); let uploadedId=null;
  try{
    const data={folderId,type,name:uploadName,createdAt:Date.now(),updatedAt:serverTimestamp()};
    if(type==="text")data.text=text;
    else{
      const token=await connectGoogleDrive();
      if(v!==accountVersion||getDriveAccount()?.id!==drive.id)throw new Error("Akun berubah. Ulangi proses.");
      uploadedId=await uploadDriveFile(file,token,ref.id,uploadName);
      Object.assign(data,{driveFileId:uploadedId,driveAccountId:drive.id,size:file.size,mimeType:file.type});
    }
    if(v!==accountVersion)throw new Error("Akun berubah.");
    await runTransaction(db,async tx=>{
      const fr=folderRef(uid,folderId), fs=await tx.get(fr);
      const account=type==="text"?null:await tx.get(doc(db,"users",uid));
      if(!fs.exists())throw new Error("Folder sudah tidak tersedia.");
      if(account&&account.data()?.driveConnection?.id!==drive.id)throw new Error("Akun Drive berubah.");
      tx.set(ref,data); tx.update(fr,{materialCount:(fs.data().materialCount||0)+1});
    });
    if(v===accountVersion){$("materialDialog").close();$("materialStatus").textContent="Materi berhasil disimpan.";}
  }catch(e){
    if(v===accountVersion)errorBox.textContent=uploadedId?`File sudah terunggah ke Drive, tetapi pencatatan gagal. Periksa Drive sebelum mengulang. (${e.message})`:e.message;
    console.error(e);
  }finally{if(v===accountVersion)materialWorking(false);}
});
async function removeMaterial(m){
  if(materialBusy||!materialsReady||!currentUserId)return;
  if(!confirm(m.type==="text"?"Hapus catatan ini?":"Hapus materi dari Arelio? File asli tetap ada di Google Drive."))return;
  const uid=currentUserId,v=accountVersion; materialWorking(true);
  try{
    await runTransaction(db,async tx=>{
      const mr=materialRef(uid,m.id), ms=await tx.get(mr);
      if(!ms.exists())return;
      const fr=folderRef(uid,ms.data().folderId),fs=await tx.get(fr);
      tx.delete(mr);if(fs.exists())tx.update(fr,{materialCount:Math.max(0,(fs.data().materialCount||0)-1)});
    });
    if(v===accountVersion)$("materialStatus").textContent="Materi dihapus dari Arelio.";
  }catch(e){if(v===accountVersion)$("materialStatus").textContent="Gagal menghapus materi: "+e.message;}
  finally{if(v===accountVersion)materialWorking(false);}
}

// Menu dan nama materi
function closeMaterialMenus(){document.querySelectorAll(".material-menu-panel").forEach(m=>m.hidden=true);document.querySelectorAll(".material-menu-trigger").forEach(b=>b.setAttribute("aria-expanded","false"));document.querySelectorAll(".material-menu-open").forEach(r=>r.classList.remove("material-menu-open"));}
document.addEventListener("click",e=>{if(!e.target.closest(".material-menu"))closeMaterialMenus();});
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeMaterialMenus();});
function splitFileName(name){const match=name.match(/^(.*)(\.[^.]+)$/);return match&&match[1]?[match[1],match[2]]:[name,""];}
function buildFileName(value,ext){let name=value.trim();if(ext&&name.toLowerCase().endsWith(ext.toLowerCase()))name=name.slice(0,-ext.length).trim();return name&& !/[\\/\x00-\x1f]/.test(name)&&name.length<=240?name+ext:"";}
function syncPickedFile(){const f=$("materialFile").files[0];const [name,ext]=f?splitFileName(f.name):["",""];$("materialNameFields").hidden=!f;$("materialFileName").value=name;$("materialExtension").textContent=ext;$("materialPickedLabel").textContent=f?f.name:"Pilih file";$("materialPickedDetail").textContent=f?`${Math.max(1,Math.round(f.size/1024))} KB · Klik untuk mengganti file`:materialType==="pdf"?"Pilih dokumen PDF":"Pilih JPG, PNG, atau WebP";}
$("materialFile").addEventListener("change",syncPickedFile);
$("cancelMaterial").onclick=()=>{if(!materialBusy)$("materialDialog").close();};
let renameTarget=null;
function openRenameMaterial(m){if(materialBusy||!materialsReady)return;renameTarget=m;const [name,ext]=m.type==="text"?[m.name,""]:splitFileName(m.name);$("renameMaterialTitle").textContent=m.type==="text"?"Ubah judul catatan":"Ubah nama file";$("renameMaterialName").value=name;$("renameMaterialExtension").textContent=ext;$("renameMaterialError").textContent="";$("renameMaterialDialog").showModal();$("renameMaterialName").focus();}
for(const id of ["closeRenameMaterial","cancelRenameMaterial"])$(id).onclick=()=>{if(!materialBusy)$("renameMaterialDialog").close();};
$("renameMaterialDialog").addEventListener("cancel",e=>{if(materialBusy)e.preventDefault();});
$("renameMaterialForm").addEventListener("submit",async e=>{e.preventDefault();const m=renameTarget,uid=currentUserId,v=accountVersion; if(!m||!uid||materialBusy||!materialsReady)return;const err=$("renameMaterialError");err.textContent="";const name=buildFileName($("renameMaterialName").value,$("renameMaterialExtension").textContent);if(!name){err.textContent="Masukkan nama yang valid.";return;}if(name===m.name){$("renameMaterialDialog").close();return;}let renamed=false;materialWorking(true);try{if(m.type!=="text"){if(getDriveAccount()?.id!==m.driveAccountId)throw new Error("Hubungkan akun Drive pemilik file melalui Settings.");const token=await connectGoogleDrive();if(v!==accountVersion||getDriveAccount()?.id!==m.driveAccountId)throw new Error("Akun berubah.");const res=await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(m.driveFileId)}?fields=id,name`,{method:"PATCH",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},body:JSON.stringify({name})});if(res.status===401)clearDriveConnection();if(!res.ok)throw new Error(`Gagal mengubah nama di Drive (${res.status}).`);renamed=true;}if(v!==accountVersion)throw new Error("Akun berubah.");await updateDoc(materialRef(uid,m.id),{name,updatedAt:serverTimestamp()});if(v===accountVersion){$("renameMaterialDialog").close();$("materialStatus").textContent="Nama materi berhasil diubah.";}}catch(error){if(v===accountVersion)err.textContent=renamed?"Nama di Drive sudah berubah, tetapi Firestore gagal diperbarui. Coba simpan lagi.":error.message;}finally{if(v===accountVersion)materialWorking(false);}});

window.addEventListener("arelioSchedulesChanged",()=>{renderMaterialList();refreshIcons();});

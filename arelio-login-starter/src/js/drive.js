import { auth, db } from "./firebase.js";
import { doc, onSnapshot, setDoc, deleteField } from "firebase/firestore";

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const $ = id => document.getElementById(id);
let accessToken = null, expiresAt = 0, connectedUid = null;
let libraryPromise = null, profile = null, ready = false, working = false;
let version = 0, unsubscribe = null, expiryTimer = null;
const profileRef = uid => doc(db, "users", uid);

export function loadGoogleDrive() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (libraryPromise) return libraryPromise;
  libraryPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => { libraryPromise = null; script.remove(); reject(new Error("Google Drive gagal dimuat.")); };
    document.head.appendChild(script);
  });
  return libraryPromise;
}

export function isDriveConnected() {
  return Boolean(accessToken && connectedUid === auth.currentUser?.uid && Date.now() < expiresAt);
}

export function clearDriveConnection() {
  accessToken = null; expiresAt = 0; connectedUid = null;
  clearTimeout(expiryTimer);
  refreshDriveUI();
}

// Must be called directly from a click after GIS has loaded.
export function connectGoogleDrive({ switchAccount = false } = {}) {
  const uid = auth.currentUser?.uid, v = version;
  if (!uid || !ready) return Promise.reject(new Error("Tunggu data akun selesai dimuat."));
  if (!CLIENT_ID || !window.google?.accounts?.oauth2) return Promise.reject(new Error("Google Drive belum siap. Coba lagi."));
  if (isDriveConnected() && !switchAccount) return Promise.resolve(accessToken);
  const previous = profile;
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID, scope: DRIVE_SCOPE, include_granted_scopes: false,
      ...(previous && !switchAccount ? { login_hint: previous.email } : {}),
      callback: async response => {
        try {
          if (response.error) throw new Error(response.error);
          if (!window.google.accounts.oauth2.hasGrantedAllScopes(response, DRIVE_SCOPE)) throw new Error("Izin Drive belum diberikan.");
          if (v !== version || auth.currentUser?.uid !== uid) throw new Error("Akun Arelio berubah.");
          const result = await fetch("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,permissionId)", { headers: { Authorization: `Bearer ${response.access_token}` } });
          if (!result.ok) throw new Error("Gagal memeriksa identitas Google Drive.");
          const {user} = await result.json();
          if (!user?.emailAddress || !user?.permissionId) throw new Error("Identitas Drive tidak tersedia.");
          if (previous && !switchAccount && previous.id !== user.permissionId) throw new Error("Pilih akun Drive yang sebelumnya terhubung, atau gunakan Ganti akun di Settings.");
          if (v !== version || auth.currentUser?.uid !== uid) throw new Error("Akun Arelio berubah.");
          const next = {email:user.emailAddress, id:user.permissionId};
          await setDoc(profileRef(uid), {driveConnection:next}, {merge:true});
          if (v !== version || auth.currentUser?.uid !== uid) throw new Error("Akun Arelio berubah.");
          profile = next; accessToken = response.access_token; connectedUid = uid;
          expiresAt = Date.now() + Number(response.expires_in) * 1000 - 60000;
          clearTimeout(expiryTimer); expiryTimer = setTimeout(clearDriveConnection, Math.max(0, expiresAt-Date.now()));
          refreshDriveUI(); resolve(accessToken);
        } catch (error) { reject(error); }
      },
      error_callback: error => reject(new Error(error.type || "Koneksi dibatalkan."))
    });
    client.requestAccessToken({prompt: previous && !switchAccount ? "" : "select_account"});
  });
}

export function refreshDriveUI() {
  const connected = Boolean(profile);
  const active = isDriveConnected();
  if (!$('driveOnboarding')) return;
  $('driveOnboarding').hidden = !ready || connected;
  $('driveReadyPanel').hidden = !ready || !connected;
  $('driveAccountLabel').textContent = profile?.email || (ready ? "Belum dihubungkan" : "Memuat akun...");
  $('driveSettingsState').textContent = connected ? (active ? "Terhubung" : "Akun tersimpan") : "Belum terhubung";
  $('driveFolderState').textContent = active ? "Google Drive terhubung" : "Akun Drive tersimpan. Akses dapat diperbarui saat diperlukan.";
  $('connectDriveSettings').hidden = connected && active;
  $('connectDriveSettings').textContent = connected ? "Perbarui akses" : "Hubungkan Google Drive";
  $('switchDrive').hidden = !connected;
  $('disconnectDrive').hidden = !connected;
  for (const id of ['connectDriveFolder','connectDriveSettings','switchDrive','disconnectDrive']) $(id).disabled = working || !ready;
}
function feedback(message) {
  for (const id of ['driveFolderFeedback','driveSettingsFeedback']) if ($(id)) $(id).textContent = message;
}
function runConnection(switchAccount = false) {
  if (working) return;
  if (!window.google?.accounts?.oauth2) { feedback("Memuat Google Drive. Klik kembali setelah siap."); loadGoogleDrive().then(()=>feedback("Google Drive siap. Klik kembali.")).catch(e=>feedback(e.message)); return; }
  if (switchAccount && !confirm("Ganti akun penyimpanan? File lama tetap di Google Drive sebelumnya.")) return;
  const v = version;
  working = true; feedback("Menghubungkan Google Drive..."); refreshDriveUI();
  connectGoogleDrive({switchAccount}).then(()=>{if(v===version) feedback("Google Drive berhasil dihubungkan.");}).catch(e=>{if(v===version) feedback(e.message);}).finally(()=>{if(v===version){working=false;refreshDriveUI();}});
}
$('connectDriveFolder')?.addEventListener('click',()=>runConnection());
$('connectDriveSettings')?.addEventListener('click',()=>runConnection());
$('switchDrive')?.addEventListener('click',()=>runConnection(true));
$('disconnectDrive')?.addEventListener('click',async()=>{
  const uid=auth.currentUser?.uid, v=version;
  if(!uid || working || !confirm("Putuskan koneksi Drive di Arelio? File yang ada tidak akan dihapus.")) return;
  working=true; refreshDriveUI();
  try { await setDoc(profileRef(uid),{driveConnection:deleteField()},{merge:true}); if(v!==version) return; profile=null; clearDriveConnection(); feedback("Koneksi Arelio diputus. File tidak dihapus."); }
  catch(e){if(v===version) feedback("Gagal memutus koneksi. Coba kembali.");}
  finally{if(v===version){working=false;refreshDriveUI();}}
});
auth.onAuthStateChanged(user=>{
  const v=++version; unsubscribe?.(); profile=null; ready=false; working=false; clearDriveConnection(); feedback("");
  if(!user) return;
  unsubscribe=onSnapshot(profileRef(user.uid),{includeMetadataChanges:true},snapshot=>{
    if(v!==version) return;
    const next=snapshot.data()?.driveConnection;
    const valid=next && typeof next.email==='string' && typeof next.id==='string' ? next : null;
    if(profile?.id!==valid?.id) clearDriveConnection();
    profile=valid; ready=!snapshot.metadata.fromCache; refreshDriveUI();
  },()=>{if(v===version){ready=false; feedback("Gagal membaca koneksi Drive dari Firestore.");refreshDriveUI();}});
  loadGoogleDrive().catch(e=>{if(v===version)feedback(e.message);});
});

// Identitas penyimpanan, bukan access token.
export function getDriveAccount() { return ready && profile ? {...profile} : null; }

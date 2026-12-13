
/* ========================================
   IMPORT MODULES
======================================== */

import { auth, db } from "./firebase.js";

import {
    doc,
    updateDoc,
    serverTimestamp
} from "firebase/firestore";

import {
    connectGoogleDrive,
    getDriveAccount,
    clearDriveConnection
} from "./drive.js";


/* ========================================
   DOM ELEMENTS & VIEWER STATE
======================================== */

const $ = id => document.getElementById(id);

const dialog = $("notePreviewDialog");
const body = $("notePreviewBody");

let current = null;
let serial = 0;
let controller = null;
let objectUrl = null;
let fileBlob = null;

let pdfTask = null;
let pdf = null;
let renderTask = null;
let pageNumber = 1;
let zoom = 1;
let drawing = 0;

let editing = false;
let saving = false;
let editor = null;


/* ========================================
   HELPER FUNCTIONS
======================================== */

const icons = () => window.lucide?.createIcons();

const status = text => {
    $("avStatus").textContent = text;
    $("avStatus").hidden = !text;
};

const same = s =>
    current &&
    s === serial &&
    auth.currentUser?.uid === current.uid;

const ref = () => doc(
    db,
    "users",
    current.uid,
    "materials",
    current.material.id
);


/* ========================================
   VIEWER CLEANUP
======================================== */

function cleanup() {
    ++serial;
    ++drawing;

    controller?.abort();
    controller = null;

    renderTask?.cancel();
    renderTask = null;

    if (pdfTask) {
        pdfTask.destroy().catch(() => {});
    }

    pdfTask = null;
    pdf = null;

    if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
    }

    objectUrl = null;
    fileBlob = null;

    current = null;
    editing = false;
    saving = false;
    editor = null;

    body.replaceChildren();

    dialog.classList.remove("av-expanded");

    $("avFullscreen").setAttribute("aria-pressed", "false");
}

export function closeMaterialViewer() {
    if (dialog.open) {
        dialog.close();
    }

    cleanup();
}


/* ========================================
   VIEWER BUTTON STATES
======================================== */

function buttons() {
    if (!current) return;

    const m = current.material;

    $("avLearned").querySelector("span").textContent =
        m.learned === true
            ? "Sudah dipelajari"
            : "Tandai dipelajari";

    $("avLearned").classList.toggle(
        "av-done",
        m.learned === true
    );

    $("avLearned").setAttribute(
        "aria-pressed",
        String(m.learned === true)
    );

    $("avLearned").disabled = saving;

    $("avEdit").hidden = m.type !== "text";

    $("avEdit").querySelector("span").textContent =
        editing ? "Batal edit" : "Edit catatan";

    $("avEdit").disabled = saving;

    $("avSaveNote").hidden = !editing;
    $("avSaveNote").disabled = saving;

    $("avDownload").disabled =
        !(m.type === "text" || fileBlob);
}


/* ========================================
   DISPLAY TEXT NOTE
======================================== */

function showNote() {
    body.replaceChildren();

    const paper = document.createElement("article");

    paper.className = "av-note";
    paper.textContent = current.material.text || "";

    body.append(paper);
}


/* ========================================
   SYNC MATERIAL VIEWER
======================================== */

export function syncMaterialViewer(items) {
    if (!current) return;

    const fresh = items.find(
        m => m.id === current.material.id
    );

    if (!fresh) {
        closeMaterialViewer();
        return;
    }

    const oldText = current.material.text;

    current.material = fresh;

    $("notePreviewTitle").textContent = fresh.name;

    if (
        fresh.type === "text" &&
        !editing &&
        oldText !== fresh.text
    ) {
        showNote();
    }

    buttons();
}


/* ========================================
   OPEN MATERIAL VIEWER
======================================== */

export function openMaterialViewer(material) {
    const uid = auth.currentUser?.uid;

    if (!uid) return;

    if (dialog.open) {
        closeMaterialViewer();
    } else {
        cleanup();
    }

    current = {
        uid,
        material
    };

    pageNumber = 1;
    zoom = 1;

    $("notePreviewTitle").textContent = material.name;

    $("avMeta").textContent =
        material.type === "text"
            ? "Catatan belajar"
            : `${material.type === "pdf"
                ? "Dokumen PDF"
                : "Gambar"} · ${
                    material.size >= 1048576
                        ? (material.size / 1048576).toFixed(1) + " MB"
                        : Math.max(
                            1,
                            Math.round((material.size || 0) / 1024)
                        ) + " KB"
                }`;

    $("avToolbar").hidden = true;
    $("avPages").hidden = true;
    $("avRetry").hidden = true;

    status("");
    buttons();

    dialog.showModal();

    icons();

    if (material.type === "text") {
        showNote();
    } else {
        loadFile();
    }
}


/* ========================================
   LOAD FILE FROM GOOGLE DRIVE
======================================== */

async function loadFile() {
    if (!current) return;

    const s = serial;
    const m = current.material;

    $("avRetry").hidden = true;

    status("Memuat materi dari Google Drive…");

    try {

        /* Validate Drive File */

        if (!m.driveFileId || !m.driveAccountId) {
            throw new Error(
                "Informasi file Drive tidak lengkap."
            );
        }

        if (getDriveAccount()?.id !== m.driveAccountId) {
            throw new Error(
                "Hubungkan akun Drive pemilik file melalui Settings, lalu buka lagi."
            );
        }


        /* Connect Google Drive */

        const token = await connectGoogleDrive();

        if (!same(s)) return;

        if (getDriveAccount()?.id !== m.driveAccountId) {
            throw new Error("Akun Drive berubah.");
        }

        controller = new AbortController();


        /* Fetch Material File */

        const response = await fetch(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(m.driveFileId)}?alt=media`,
            {
                headers: {
                    Authorization: `Bearer ${token}`
                },
                signal: controller.signal
            }
        );

        if (!same(s)) return;


        /* Handle Drive Authentication Error */

        if (response.status === 401) {
            clearDriveConnection();

            throw new Error(
                "Akses Drive kedaluwarsa. Coba hubungkan kembali."
            );
        }

        if (!response.ok) {
            throw new Error(
                response.status === 404
                    ? "File tidak ditemukan di Drive."
                    : `Tidak dapat membuka file (${response.status}).`
            );
        }


        /* Convert Response to Blob */

        const blob = await response.blob();

        if (!same(s)) return;

        if (getDriveAccount()?.id !== m.driveAccountId) {
            throw new Error("Akun Drive berubah.");
        }

        fileBlob = blob;

        buttons();


        /* PDF Viewer */

        if (m.type === "pdf") {
            const lib = await import("pdfjs-dist");

            const worker = await import(
                "pdfjs-dist/build/pdf.worker.min.mjs?url"
            );

            if (!same(s)) return;

            lib.GlobalWorkerOptions.workerSrc = worker.default;

            const bytes = await blob.arrayBuffer();

            if (!same(s)) return;

            pdfTask = lib.getDocument({
                data: new Uint8Array(bytes),
                isEvalSupported: false
            });

            const loaded = await pdfTask.promise;

            if (!same(s)) return;

            pdf = loaded;

            $("avPages").hidden = false;
            $("avToolbar").hidden = false;

            await drawPage();

        } else {

            /* Image Viewer */

            if (
                ![
                    "image/jpeg",
                    "image/png",
                    "image/webp"
                ].includes(blob.type)
            ) {
                throw new Error(
                    "Format gambar tidak didukung."
                );
            }

            objectUrl = URL.createObjectURL(blob);

            const img = document.createElement("img");

            img.className = "av-image";
            img.alt = m.name;
            img.src = objectUrl;

            img.onerror = () => {
                if (same(s)) {
                    status(
                        "Gambar tidak dapat ditampilkan. Coba unduh file."
                    );
                }
            };

            body.replaceChildren(img);

            $("avToolbar").hidden = false;

            applyImageZoom();

            status("");
        }

    } catch (e) {
        if (same(s)) {
            status(e.message || "Materi gagal dibuka.");

            $("avRetry").hidden = false;
        }
    }
}


/* ========================================
   PDF PAGE RENDERING
======================================== */

async function drawPage() {
    if (!pdf || !current) return;

    const s = serial;
    const draw = ++drawing;
    const doc = pdf;
    const n = pageNumber;

    renderTask?.cancel();
    renderTask = null;


    /* Update PDF Navigation */

    $("avPageLabel").textContent =
        `${n} / ${doc.numPages}`;

    $("avPrev").disabled = n <= 1;

    $("avNext").disabled = n >= doc.numPages;

    $("avFit").textContent =
        `${Math.round(zoom * 100)}%`;

    try {
        const page = await doc.getPage(n);

        if (!same(s) || draw !== drawing) return;


        /* Calculate Viewport & Zoom */

        const base = page.getViewport({
            scale: 1
        });

        const width = Math.max(
            160,
            body.clientWidth - 32
        );

        const scale =
            Math.min(width / base.width, 1.6) * zoom;

        const viewport = page.getViewport({
            scale
        });


        /* Limit Rendering Resolution */

        const ratio = Math.min(
            window.devicePixelRatio || 1,
            2,
            Math.sqrt(
                12000000 /
                (viewport.width * viewport.height)
            )
        );


        /* Create PDF Canvas */

        const canvas = document.createElement("canvas");

        canvas.className = "av-canvas";

        canvas.width = Math.max(
            1,
            Math.floor(viewport.width * ratio)
        );

        canvas.height = Math.max(
            1,
            Math.floor(viewport.height * ratio)
        );

        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;


        /* Render PDF Page */

        const task = page.render({
            canvasContext: canvas.getContext("2d"),
            viewport,
            transform: [
                ratio,
                0,
                0,
                ratio,
                0,
                0
            ]
        });

        renderTask = task;

        await task.promise;

        if (same(s) && draw === drawing) {
            body.replaceChildren(canvas);

            body.scrollTop = 0;

            status("");
        }

    } catch (e) {
        if (
            same(s) &&
            draw === drawing &&
            e.name !== "RenderingCancelledException"
        ) {
            status(
                "Halaman PDF tidak dapat dirender: " +
                e.message
            );
        }
    }
}


/* ========================================
   IMAGE ZOOM & VIEWER SCALE
======================================== */

function applyImageZoom() {
    const image = body.querySelector("img");

    if (image) {
        image.style.width = `${zoom * 100}%`;
    }

    $("avFit").textContent =
        `${Math.round(zoom * 100)}%`;
}

function changeZoom(value) {
    zoom = Math.max(.5, Math.min(3, value));

    if (pdf) {
        drawPage();
    } else {
        applyImageZoom();
    }
}


/* ========================================
   PDF PAGE NAVIGATION
======================================== */

$("avPrev").onclick = () => {
    if (pdf && pageNumber > 1) {
        pageNumber--;

        drawPage();
    }
};

$("avNext").onclick = () => {
    if (pdf && pageNumber < pdf.numPages) {
        pageNumber++;

        drawPage();
    }
};


/* ========================================
   ZOOM CONTROLS
======================================== */

$("avMinus").onclick = () => {
    changeZoom(zoom - .25);
};

$("avPlus").onclick = () => {
    changeZoom(zoom + .25);
};

$("avFit").onclick = () => {
    changeZoom(1);
};


/* ========================================
   RETRY MATERIAL LOADING
======================================== */

$("avRetry").onclick = () => {
    if (!current) return;

    const m = current.material;

    openMaterialViewer(m);
};


/* ========================================
   CLOSE VIEWER
======================================== */

$("closeNotePreview").onclick = () => {
    if (
        !saving &&
        (
            !editing ||
            confirm(
                "Tutup tanpa menyimpan perubahan catatan?"
            )
        )
    ) {
        closeMaterialViewer();
    }
};

dialog.addEventListener("cancel", e => {
    e.preventDefault();

    $("closeNotePreview").click();
});

// A close event can be queued after a replacement
// viewer opens; do not clear the new instance.

dialog.addEventListener("close", () => {
    if (!dialog.open && current) {
        cleanup();
    }
});


/* ========================================
   FULLSCREEN VIEWER
======================================== */

$("avFullscreen").onclick = () => {
    const expanded = dialog.classList.toggle(
        "av-expanded"
    );

    $("avFullscreen").setAttribute(
        "aria-pressed",
        String(expanded)
    );

    if (pdf) {
        drawPage();
    }
};


/* ========================================
   DOWNLOAD MATERIAL
======================================== */

$("avDownload").onclick = () => {
    if (!current) return;

    const m = current.material;

    const blob =
        m.type === "text"
            ? new Blob(
                [
                    editing
                        ? editor.value
                        : m.text || ""
                ],
                {
                    type: "text/plain;charset=utf-8"
                }
            )
            : fileBlob;

    if (!blob) return;

    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");

    a.href = url;

    a.download =
        m.type === "text"
            ? `${m.name}.txt`
            : m.name;

    document.body.append(a);

    a.click();

    a.remove();

    setTimeout(
        () => URL.revokeObjectURL(url),
        30000
    );
};


/* ========================================
   EDIT TEXT NOTE
======================================== */

$("avEdit").onclick = () => {
    if (!current || saving) return;

    if (editing) {
        editing = false;
        editor = null;

        showNote();

    } else {
        editing = true;

        editor = document.createElement("textarea");

        editor.className = "av-editor";
        editor.maxLength = 20000;

        editor.value = current.material.text || "";

        editor.setAttribute(
            "aria-label",
            "Isi catatan"
        );

        body.replaceChildren(editor);

        editor.focus();
    }

    buttons();
};


/* ========================================
   SAVE NOTE TO FIRESTORE
======================================== */

$("avSaveNote").onclick = async () => {
    if (!current || !editing || saving) return;

    const s = serial;
    const text = editor.value.trim();

    if (!text) {
        status("Catatan tidak boleh kosong.");

        return;
    }

    saving = true;

    buttons();

    try {

        /* Update Material Document */

        await updateDoc(ref(), {
            text,
            updatedAt: serverTimestamp()
        });

        if (same(s)) {
            current.material = {
                ...current.material,
                text
            };

            editing = false;
            editor = null;

            showNote();

            status("Catatan berhasil disimpan.");
        }

    } catch (e) {
        if (same(s)) {
            status(
                "Gagal menyimpan catatan: " +
                e.message
            );
        }

    } finally {
        if (same(s)) {
            saving = false;

            buttons();
        }
    }
};


/* ========================================
   MARK MATERIAL AS LEARNED
======================================== */

$("avLearned").onclick = async () => {
    if (!current || saving) return;

    const s = serial;

    const learned =
        current.material.learned !== true;

    saving = true;

    buttons();

    try {

        /* Update Learning Progress */

        await updateDoc(ref(), {
            learned,

            learnedAt: learned
                ? serverTimestamp()
                : null,

            updatedAt: serverTimestamp()
        });

        if (same(s)) {
            current.material = {
                ...current.material,
                learned
            };

            status(
                learned
                    ? "Materi ditandai sudah dipelajari."
                    : "Status belajar dikembalikan."
            );
        }

    } catch (e) {
        if (same(s)) {
            status(
                "Gagal menyimpan progres: " +
                e.message
            );
        }

    } finally {
        if (same(s)) {
            saving = false;

            buttons();
        }
    }
};

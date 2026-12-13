
/* ========================================
   IMPORT MODULES
======================================== */

import { auth, db } from './firebase.js';
import { onAuthStateChanged } from 'firebase/auth';

import {
    collection,
    doc,
    onSnapshot,
    setDoc,
    updateDoc,
    writeBatch,
    serverTimestamp,
    runTransaction
} from 'firebase/firestore';

import { openMaterialViewer } from './material-viewer.js';
import { suggestPlan } from './planner-ai.js';


/* ========================================
   DOM HELPER FUNCTIONS
======================================== */

const $ = id => document.getElementById(id);
const root = $('plannerPage');

const node = (p, t, c = '', s = '') => {
    const e = document.createElement(t);

    e.className = c;
    e.textContent = s;

    p.append(e);

    return e;
};

const btn = (p, s, fn, c = 'sp-button') => {
    const b = node(p, 'button', c, s);

    b.type = 'button';
    b.onclick = fn;

    return b;
};

const icon = (p, n) => {
    const i = node(p, 'i');

    i.dataset.lucide = n;

    return i;
};


/* ========================================
   DATE & TIME UTILITIES
======================================== */

export const dateKey = d =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const parse = s => new Date(s + 'T12:00:00');

const shift = (d, n) => {
    const a = new Date(d);

    a.setDate(a.getDate() + n);

    return a;
};

const monday = d => shift(d, -((d.getDay() + 6) % 7));

const today = () => dateKey(new Date());

const fmt = d => d.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long'
});

const colors = [
    'green',
    'purple',
    'blue',
    'pink',
    'yellow'
];


/* ========================================
   STUDY PLANNER STATE
======================================== */

let uid = null;
let generation = 0;
let listeners = [];

let agendas = [];
let folders = [];
let materials = [];

let ready = false;
let selected = today();
let view = "week";
let busy = false;
let notice = '';

let timer = null;
let draft = null;
let aiBusy = false;


// Riwayat sesi independen dari agenda.

let studySessions = [];
let sessionsReady = false;
let sessionsError = false;


/* ========================================
   FIRESTORE REFERENCES
======================================== */

const coll = () =>
    collection(db, 'users', uid, 'schedules');

const sessionCollection = u =>
    collection(db, 'users', u, 'studySessions');

const secondsValue = x =>
    Number.isFinite(Number(x))
        ? Math.max(0, Math.floor(Number(x)))
        : 0;

const validDate = x =>
    typeof x === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(x);

export const studyStatsReady = () =>
    ready && sessionsReady;

export const studyStatsError = () =>
    sessionsError;


/* ========================================
   STUDY ACTIVITY HISTORY
======================================== */

export function studyActivityRows() {
    const rows = studySessions.filter(
        x => validDate(x.date) &&
        secondsValue(x.seconds) > 0
    );

    const totals = new Map();

    for (const x of rows) {
        totals.set(
            x.agendaId,
            (totals.get(x.agendaId) || 0) +
            secondsValue(x.seconds)
        );
    }

    // Data versi lama belum mempunyai tanggal sesi:
    // gunakan tanggal agenda.
    // Kurangi durasi yang sudah dicatat agar
    // tidak terhitung dua kali.

    for (const a of agendas) {
        const remaining = Math.max(
            0,
            secondsValue(a.actualSeconds) -
            Math.max(
                secondsValue(a.loggedSeconds),
                totals.get(a.id) || 0
            )
        );

        if (remaining && validDate(a.date)) {
            rows.push({
                agendaId: a.id,
                date: a.date,
                seconds: remaining,
                kind: 'legacy-estimate'
            });
        }
    }

    return rows;
}


/* ========================================
   LEGACY STUDY SESSION ARCHIVE
======================================== */

function legacySeconds(a) {
    return Math.max(
        0,
        secondsValue(a.actualSeconds) -
        secondsValue(a.loggedSeconds)
    );
}

function archiveLegacy(tx, u, a, id, archiveRef) {
    const seconds = legacySeconds(a);

    if (seconds) {
        if (!validDate(a.date)) {
            throw new Error('Tanggal agenda lama tidak valid.');
        }

        tx.set(archiveRef, {
            agendaId: id,
            title: a.title || 'Agenda belajar',
            date: a.date,
            seconds,
            kind: 'legacy-estimate',
            createdAt: serverTimestamp()
        });
    }

    return seconds;
}


// Arsipkan durasi lama sebelum tanggal agenda
// diubah atau agenda dihapus.

async function changeAgendaPreservingHistory(
    u,
    id,
    data = null
) {
    const agendaRef = doc(
        db,
        'users',
        u,
        'schedules',
        id
    );

    const archiveRef = doc(sessionCollection(u));

    return runTransaction(db, async tx => {
        const snap = await tx.get(agendaRef);

        if (!snap.exists()) {
            throw new Error('Agenda tidak ditemukan.');
        }

        const a = snap.data();

        const archived = archiveLegacy(
            tx,
            u,
            a,
            id,
            archiveRef
        );

        if (data === null) {
            tx.delete(agendaRef);
        } else {
            tx.update(agendaRef, {
                ...data,
                loggedSeconds:
                    secondsValue(a.loggedSeconds) + archived
            });
        }
    });
}


/* ========================================
   AGENDA UTILITIES
======================================== */

const ref = id => doc(coll(), id);

export const dayAgendas = key =>
    agendas
        .filter(a => a.date === key)
        .sort((a, b) => a.time.localeCompare(b.time));

export const plannerReady = () => ready;

export function upcomingMaterialAgenda(id) {
    return agendas
        .filter(a =>
            !a.done &&
            a.materialId === id &&
            a.date + 'T' + a.time >=
                dateKey(new Date()) + 'T' +
                new Date().toTimeString().slice(0, 5)
        )
        .sort((a, b) =>
            (a.date + a.time).localeCompare(b.date + b.time)
        )[0] || null;
}

export function scheduleMaterial(m) {
    if (!ready || !uid) {
        alert('Jadwal belum siap. Coba lagi.');
        return;
    }

    openPlanner(today());
    editAgenda(null, today(), m);
}


/* ========================================
   BROADCAST STUDY PROGRESS
======================================== */

function broadcast() {
    const total = studyActivityRows().reduce(
        (n, a) => n + secondsValue(a.seconds),
        0
    );

    const minutes = Math.floor(total / 60);
    const stat = $('totalStudyTime');

    if (stat) {
        stat.textContent = !studyStatsReady()
            ? '…'
            : minutes >= 60
                ? `${Math.floor(minutes / 60)} jam ${minutes % 60} mnt`
                : `${minutes} menit`;
    }

    render();

    window.dispatchEvent(
        new Event('arelioSchedulesChanged')
    );
}


/* ========================================
   FORM & DIALOG HELPERS
======================================== */

function field(p, label, type, value = '', attrs = {}) {
    const l = node(p, 'label', 'sp-field');

    node(l, 'span', '', label);

    const input = node(
        l,
        type === 'select'
            ? 'select'
            : type === 'textarea'
                ? 'textarea'
                : 'input'
    );

    if (!['select', 'textarea'].includes(type)) {
        input.type = type;
    }

    Object.assign(input, attrs);

    input.value = value;

    return input;
}

function opt(s, v, t) {
    const o = node(s, 'option', '', t);

    o.value = v;
}

function dialog(title) {
    const d = node(document.body, 'dialog', 'sp-dialog');
    const head = node(d, 'div', 'sp-head');

    node(head, 'h2', '', title);

    btn(head, '×', () => d.close(), 'sp-icon');

    d.addEventListener('close', () => d.remove());

    return d;
}

function errorText(p, s) {
    p.textContent = s;
}


/* ========================================
   FIRESTORE ACTION HANDLER
======================================== */

async function action(fn) {
    if (!uid || !ready || busy) return;

    const v = generation;

    busy = true;

    try {
        await fn();

        if (v === generation) {
            notice = 'Perubahan tersimpan.';
        }

    } catch (e) {
        if (v === generation) {
            notice = e.message || 'Gagal menyimpan.';
        }

    } finally {
        if (v === generation) {
            busy = false;
            broadcast();
        }
    }
}


/* ========================================
   ADD & EDIT STUDY AGENDA
======================================== */

export function editAgenda(
    a = null,
    key = selected,
    preset = null
) {
    if (!uid || !ready) return;

    const u = uid;
    const v = generation;

    const d = dialog(
        a ? 'Edit agenda' : 'Tambah agenda'
    );

    const f = node(d, 'form', 'sp-form');

    const title = field(
        f,
        'Judul agenda',
        'text',
        a?.title || (preset ? 'Pelajari ' + preset.name : ''),
        {
            required: true,
            maxLength: 100
        }
    );

    const date = field(
        f,
        'Tanggal',
        'date',
        a?.date || key,
        { required: true }
    );

    const time = field(
        f,
        'Jam mulai',
        'time',
        a?.time || '16:00',
        { required: true }
    );

    const mins = field(
        f,
        'Durasi (menit)',
        'number',
        String(a?.minutes || 30),
        {
            required: true,
            min: 5,
            max: 480,
            step: 1
        }
    );


    /* Folder Selection */

    const folder = field(
        f,
        'Folder (opsional)',
        'select'
    );

    opt(folder, '', 'Tanpa folder');

    folders.forEach(x =>
        opt(folder, x.id, x.name)
    );

    folder.value =
        a?.folderId || preset?.folderId || '';


    /* Material Selection */

    const material = field(
        f,
        'Materi (opsional)',
        'select'
    );

    function fill() {
        material.replaceChildren();

        opt(material, '', 'Tanpa materi');

        materials
            .filter(m => m.folderId === folder.value)
            .forEach(m => opt(material, m.id, m.name));
    }

    fill();

    material.value =
        a?.materialId || preset?.id || '';

    folder.onchange = fill;


    /* Additional Agenda Information */

    const description = field(
        f,
        'Catatan',
        'textarea',
        a?.description || '',
        {
            maxLength: 200,
            rows: 2
        }
    );

    const color = field(f, 'Warna', 'select');

    colors.forEach((x, i) =>
        opt(
            color,
            x,
            ['Hijau', 'Ungu', 'Biru', 'Pink', 'Kuning'][i]
        )
    );

    color.value = a?.color || 'green';

    const msg = node(f, 'p', 'sp-status');

    const save = node(
        f,
        'button',
        'sp-primary',
        'Simpan agenda'
    );

    save.type = 'submit';


    /* Save Agenda */

    f.onsubmit = async e => {
        e.preventDefault();

        if (v !== generation || u !== uid) {
            return d.close();
        }

        if (!title.value.trim()) {
            return errorText(
                msg,
                'Judul tidak boleh kosong.'
            );
        }

        save.disabled = true;

        try {
            const data = {
                title: title.value.trim(),
                date: date.value,
                time: time.value,
                minutes: Number(mins.value),
                folderId: folder.value,
                materialId: material.value,
                description: description.value.trim(),
                color: color.value,
                updatedAt: serverTimestamp()
            };

            if (a) {
                await changeAgendaPreservingHistory(
                    u,
                    a.id,
                    data
                );

            } else {
                await setDoc(
                    doc(collection(db, 'users', u, 'schedules')),
                    {
                        ...data,
                        done: false,
                        actualSeconds: 0,
                        createdAt: serverTimestamp()
                    }
                );
            }

            if (v === generation) {
                selected = data.date;
                d.close();
                broadcast();
            }

        } catch (e) {
            errorText(msg, e.message);

            save.disabled = false;
        }
    };

    d.showModal();
}


/* ========================================
   OPEN STUDY PLANNER
======================================== */

export function openPlanner(key, add = false) {
    selected = key || today();

    document.querySelector(
        '.nav-item[data-page="Study Planner"]'
    )?.click();

    broadcast();

    if (add) {
        editAgenda(null, selected);
    }
}


/* ========================================
   FOCUS TIMER LOGIC
======================================== */

function elapsed(t = timer) {
    return t
        ? Math.max(
            0,
            t.elapsed + (
                t.state === 'running'
                    ? Date.now() - t.start
                    : 0
            )
        )
        : 0;
}

function startTimer(a) {
    if (timer) {
        notice = 'Selesaikan timer aktif terlebih dahulu.';

        render();
        return;
    }

    timer = {
        id: a.id,
        title: a.title,
        minutes: a.minutes,
        start: Date.now(),
        elapsed: 0,
        state: 'running',
        uid,
        sessionId: doc(sessionCollection(uid)).id
    };

    render();
}

function pauseTimer(state) {
    if (!timer || busy) return;

    timer.elapsed = elapsed();
    timer.state = state;

    if (state === 'stopped') {
        timer.studyDate = today();
    }

    render();
}

function resumeTimer() {
    if (!timer || busy) return;

    timer.start = Date.now();
    timer.state = 'running';

    render();
}


/* ========================================
   SAVE FOCUS TIMER SESSION
======================================== */

async function saveTimer() {
    if (
        !timer ||
        busy ||
        timer.state !== 'stopped' ||
        timer.uid !== uid
    ) {
        return;
    }

    const t = timer;
    const u = uid;
    const seconds = Math.floor(elapsed(t) / 1000);

    if (!seconds) {
        notice = 'Sesi kurang dari satu detik. Lanjutkan atau buang sesi.';

        render();
        return;
    }

    const agendaRef = doc(
        db,
        'users',
        u,
        'schedules',
        t.id
    );

    const sessionRef = doc(
        sessionCollection(u),
        t.sessionId
    );

    const archiveRef = doc(sessionCollection(u));

    await action(async () => {
        await runTransaction(db, async tx => {
            const existing = await tx.get(sessionRef);

            // Retry tidak menggandakan sesi.

            if (existing.exists()) return;

            const snap = await tx.get(agendaRef);

            if (!snap.exists()) {
                throw new Error(
                    'Agenda sudah dihapus. Sesi belum tersimpan.'
                );
            }

            const a = snap.data();

            const archived = archiveLegacy(
                tx,
                u,
                a,
                t.id,
                archiveRef
            );

            tx.set(sessionRef, {
                agendaId: t.id,
                title: t.title,
                date: t.studyDate || today(),
                seconds,
                kind: 'timer',
                createdAt: serverTimestamp()
            });

            tx.update(agendaRef, {
                actualSeconds:
                    secondsValue(a.actualSeconds) + seconds,

                loggedSeconds:
                    secondsValue(a.loggedSeconds) +
                    archived +
                    seconds,

                updatedAt: serverTimestamp()
            });
        });

        if (timer === t) {
            timer = null;
        }
    });
}


/* ========================================
   FOCUS TIMER INTERFACE
======================================== */

function timerPanel() {
    const t = node(root, 'div', 'sp-panel sp-timer');
    const h = node(t, 'div', 'sp-head');
    const x = node(h, 'div');

    node(
        x,
        'small',
        '',
        timer.state === 'running'
            ? 'SEDANG BELAJAR'
            : timer.state === 'paused'
                ? 'SESI DIJEDA'
                : 'SESI DIHENTIKAN'
    );

    node(x, 'strong', 'sp-timer-title', timer.title);

    const timerVisual = node(
        h,
        'div',
        'sp-timer-visual'
    );

    const clock = node(timerVisual, 'p', 'sp-clock');

    clock.id = 'spClock';

    const progress = node(
        t,
        'progress',
        'sp-focus-progress'
    );

    progress.id = 'spFocusProgress';

    progress.max = Math.max(
        1,
        (timer.minutes || 30) * 60
    );

    progress.setAttribute(
        'aria-label',
        'Progres target sesi belajar'
    );

    tick();

    const row = node(t, 'div', 'sp-timer-actions');

    if (timer.state === 'running') {
        btn(row, 'Jeda', () => pauseTimer('paused'));

        btn(
            row,
            'Stop',
            () => pauseTimer('stopped'),
            'sp-stop'
        );

    } else if (timer.state === 'paused') {
        btn(
            row,
            'Lanjutkan',
            resumeTimer,
            'sp-primary'
        );

        btn(
            row,
            'Stop',
            () => pauseTimer('stopped'),
            'sp-stop'
        );

    } else {
        node(
            t,
            'p',
            'sp-status',
            'Simpan durasi belajar atau lanjutkan sesi.'
        );

        btn(
            row,
            'Simpan & keluar',
            saveTimer,
            'sp-primary'
        ).disabled = busy;

        btn(
            row,
            'Lanjutkan',
            resumeTimer
        ).disabled = busy;

        btn(
            row,
            'Buang sesi',
            () => {
                if (
                    !busy &&
                    confirm('Buang durasi sesi ini?')
                ) {
                    timer = null;
                    render();
                }
            },
            'sp-stop'
        ).disabled = busy;
    }
}


/* ========================================
   RENDER AGENDA ROW
======================================== */

export function agendaRow(parent, a, compact = false) {
    const r = node(
        parent,
        'article',
        `sp-agenda sp-${colors.includes(a.color) ? a.color : 'green'}${a.done ? ' sp-done' : ''}`
    );

    node(
        r,
        'time',
        'sp-time',
        a.time.replace(':', '.')
    );

    const info = node(r, 'div', 'sp-agenda-info');

    node(info, 'strong', '', a.title);

    const folder = folders.find(
        f => f.id === a.folderId
    );

    node(
        info,
        'small',
        '',
        [
            folder?.name,
            `${a.minutes} menit`,
            a.done ? 'Selesai' : ''
        ].filter(Boolean).join(' · ')
    );

    if (!compact && a.description) {
        node(info, 'p', '', a.description);
    }

    if (compact) return;


    /* Agenda Dropdown Menu */

    const actions = node(
        r,
        'div',
        'sp-agenda-actions'
    );

    const menu = node(actions, 'details', 'sp-menu');

    const sum = node(menu, 'summary', 'sp-icon');

    sum.setAttribute('aria-label', 'Opsi agenda');

    icon(sum, 'ellipsis-vertical');

    const drop = node(menu, 'div', 'sp-dropdown');

    btn(drop, 'Ubah agenda', () => {
        menu.open = false;

        editAgenda(a);
    });

    btn(drop, 'Hapus', () => {
        menu.open = false;

        if (timer?.id === a.id) {
            notice = 'Hentikan timer dahulu.';

            render();
            return;
        }

        if (confirm('Hapus agenda ini?')) {
            action(() =>
                changeAgendaPreservingHistory(uid, a.id)
            );
        }
    });


    /* Linked Learning Material */

    const linked = materials.find(
        m => m.id === a.materialId
    );

    if (linked) {
        const read = btn(
            actions,
            'Buka materi',
            () => openMaterialViewer(linked),
            'sp-action'
        );

        icon(read, 'book-open');
    }


    /* Mark Agenda as Completed */

    const check = btn(
        actions,
        a.done ? 'Selesai' : 'Selesaikan',
        () => action(() =>
            updateDoc(ref(a.id), {
                done: !a.done,
                updatedAt: serverTimestamp()
            })
        ),
        'sp-action'
    );

    check.setAttribute(
        'aria-label',
        a.done ? 'Batalkan selesai' : 'Tandai selesai'
    );

    check.setAttribute(
        'aria-pressed',
        String(!!a.done)
    );

    icon(check, 'check-circle');


    /* Start Focus Timer */

    if (!a.done) {
        const play = btn(
            actions,
            'Mulai belajar',
            () => startTimer(a),
            'sp-action'
        );

        icon(play, 'play');
    }
}


/* ========================================
   STUDY PLANNER V3 UTILITIES
======================================== */

const weekDays = d =>
    Array.from(
        { length: 7 },
        (_, i) => shift(monday(d), i)
    );

const prettyDuration = n =>
    n >= 60
        ? `${Math.floor(n / 60)} jam${n % 60 ? ' ' + n % 60 + ' mnt' : ''}`
        : `${n} menit`;

function plannerButton(parent, label, fn, cls, ico) {
    const b = btn(parent, label, fn, cls);

    if (ico) {
        const i = document.createElement('i');

        i.dataset.lucide = ico;

        b.prepend(i);
    }

    return b;
}

function statCard(
    parent,
    ico,
    value,
    label,
    detail,
    color
) {
    const c = node(
        parent,
        'div',
        `sp-panel sp-stat-card sp-stat-${color}`
    );

    const top = node(c, 'div', 'sp-stat-top');

    const badge = node(top, 'span', 'sp-stat-icon');

    icon(badge, ico);

    node(top, 'small', '', label);
    node(c, 'strong', 'sp-stat', value);
    node(c, 'span', 'sp-stat-detail', detail);

    return c;
}


/* ========================================
   RENDER STUDY PLANNER PAGE
======================================== */

function render() {
    root.replaceChildren();


    /* Compact Toolbar */

    const toolbar = node(
        root,
        'div',
        'sp-compact-toolbar'
    );

    node(
        toolbar,
        'p',
        'sp-intro',
        'Atur jadwal belajar sesuai ritmemu.'
    );

    const actions = node(
        toolbar,
        'div',
        'sp-compact-actions'
    );

    const aiBtn = plannerButton(
        actions,
        'Susun jadwal AI',
        openAI,
        'sp-primary',
        'sparkles'
    );

    aiBtn.disabled = !ready || !uid;

    const addBtn = plannerButton(
        actions,
        'Tambah agenda',
        () => editAgenda(),
        'sp-button',
        'plus'
    );

    addBtn.disabled = !ready || !uid;


    /* Loading State */

    if (!uid || !ready) {
        node(
            root,
            'p',
            'sp-status',
            notice || 'Memuat jadwal belajar…'
        );

        window.lucide?.createIcons();

        return;
    }


    /* Study Statistics */

    const d = parse(selected);
    const td = dayAgendas(today());
    const week = weekDays(d);

    const weekly = week.flatMap(
        x => dayAgendas(dateKey(x))
    );

    const done = weekly.filter(a => a.done).length;

    const total = weekly.reduce(
        (s, a) => s + a.minutes,
        0
    );

    const percent = weekly.length
        ? Math.round(done / weekly.length * 100)
        : 0;

    const stats = node(root, 'div', 'sp-stats');

    statCard(
        stats,
        'calendar-days',
        String(td.length),
        'Agenda hari ini',
        `${td.filter(a => a.done).length} sudah selesai`,
        'mint'
    );

    statCard(
        stats,
        'clock-3',
        prettyDuration(
            td.reduce((s, a) => s + a.minutes, 0)
        ),
        'Target hari ini',
        'Waktu belajar terjadwal',
        'peach'
    );

    const progress = statCard(
        stats,
        'target',
        percent + '%',
        'Progres minggu terpilih',
        `${done} dari ${weekly.length} agenda selesai`,
        'lilac'
    );

    const track = node(
        progress,
        'div',
        'sp-progress-track'
    );

    const bar = node(track, 'span', '');

    bar.style.width = percent + '%';

    track.setAttribute('role', 'progressbar');

    track.setAttribute(
        'aria-label',
        'Agenda minggu ini selesai'
    );

    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '100');

    track.setAttribute(
        'aria-valuenow',
        String(percent)
    );


    /* Active Focus Timer */

    if (timer) {
        timerPanel();
    }


    /* Calendar Layout */

    const grid = node(
        root,
        'div',
        'sp-grid sp-bento'
    );

    const main = node(
        grid,
        'div',
        'sp-bento-main'
    );

    const cal = node(
        main,
        'section',
        'sp-panel sp-calendar-panel'
    );

    const head = node(cal, 'div', 'sp-head');

    const heading = node(head, 'div');

    node(
        heading,
        'span',
        'sp-eyebrow',
        'MY CALENDAR'
    );

    node(
        heading,
        'h2',
        '',
        d.toLocaleDateString('id-ID', {
            month: 'long',
            year: 'numeric'
        })
    );


    /* Calendar Navigation */

    const controls = node(
        head,
        'div',
        'sp-controls'
    );

    const prev = btn(
        controls,
        '‹',
        () => move(-1),
        'sp-button sp-nav-arrow'
    );

    prev.setAttribute(
        'aria-label',
        'Periode sebelumnya'
    );

    btn(
        controls,
        'Hari ini',
        () => {
            selected = today();
            render();
        },
        'sp-button sp-today'
    );

    const next = btn(
        controls,
        '›',
        () => move(1),
        'sp-button sp-nav-arrow'
    );

    next.setAttribute(
        'aria-label',
        'Periode berikutnya'
    );


    /* Daily, Weekly & Monthly Views */

    const tabs = node(
        cal,
        'div',
        'sp-calendar-toolbar'
    );

    const views = node(tabs, 'div', 'sp-views');

    views.setAttribute('role', 'group');

    views.setAttribute(
        'aria-label',
        'Tampilan kalender'
    );

    for (const [key, label] of [
        ['day', 'Harian'],
        ['week', 'Mingguan'],
        ['month', 'Bulanan']
    ]) {
        const t = btn(
            views,
            label,
            () => {
                view = key;
                render();
            },
            'sp-view' + (view === key ? ' active' : '')
        );

        t.setAttribute(
            'aria-pressed',
            String(view === key)
        );
    }

    node(
        tabs,
        'span',
        'sp-week-note',
        `${weekly.length} agenda · ${prettyDuration(total)} minggu terpilih`
    );


    /* Calendar Grid */

    const days = node(
        cal,
        'div',
        'sp-calendar' +
        (view === 'month' ? ' sp-month' : '') +
        (view === 'day' ? ' sp-single-day' : '')
    );

    if (view !== 'day') {
        ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
            .forEach(n =>
                node(days, 'span', 'sp-weekday', n)
            );
    }

    const first = view === 'month'
        ? monday(new Date(
            d.getFullYear(),
            d.getMonth(),
            1,
            12
        ))
        : view === 'day'
            ? d
            : monday(d);

    const last = view === 'month'
        ? new Date(
            d.getFullYear(),
            d.getMonth() + 1,
            0,
            12
        )
        : view === 'day'
            ? d
            : shift(first, 6);

    const count = view === 'month'
        ? Math.ceil(
            (Math.round((last - first) / 86400000) + 1) / 7
        ) * 7
        : view === 'day'
            ? 1
            : 7;


    /* Render Calendar Dates */

    for (let i = 0; i < count; i++) {
        const day = shift(first, i);
        const key = dateKey(day);
        const items = dayAgendas(key);

        const b = btn(
            days,
            '',
            () => {
                selected = key;
                render();
            },
            'sp-day'
        );

        b.classList.toggle(
            'selected',
            key === selected
        );

        b.classList.toggle(
            'is-today',
            key === today()
        );

        b.classList.toggle(
            'outside',
            view === 'month' &&
            day.getMonth() !== d.getMonth()
        );

        b.setAttribute(
            'aria-pressed',
            String(key === selected)
        );

        b.setAttribute(
            'aria-label',
            `${fmt(day)}, ${items.length} agenda`
        );

        node(
            b,
            'span',
            'sp-day-num',
            view === 'day'
                ? fmt(day)
                : String(day.getDate())
        );


        /* Agenda Indicators */

        if (items.length) {
            const dots = node(b, 'span', 'sp-dots');

            for (const a of items.slice(0, 3)) {
                const dot = node(
                    dots,
                    'span',
                    `sp-mini-dot sp-${colors.includes(a.color) ? a.color : 'green'}`
                );

                dot.classList.toggle(
                    'finished',
                    !!a.done
                );
            }

            if (view !== 'month') {
                node(
                    b,
                    'span',
                    'sp-day-count',
                    `${items.length} agenda`
                );
            }

        } else if (view !== 'month') {
            node(
                b,
                'span',
                'sp-day-count',
                '–'
            );
        }


        /* Drag & Drop Calendar */

        b.addEventListener('dragover', e => {
            if (
                e.dataTransfer?.types.includes(
                    'application/x-arelio-agenda'
                )
            ) {
                e.preventDefault();

                e.dataTransfer.dropEffect = 'move';

                b.classList.add('sp-drop-target');
            }
        });

        b.addEventListener('dragleave', () =>
            b.classList.remove('sp-drop-target')
        );

        b.addEventListener('drop', e => {
            b.classList.remove('sp-drop-target');

            const id = e.dataTransfer?.getData(
                'application/x-arelio-agenda'
            );

            if (!id) return;

            e.preventDefault();

            const a = agendas.find(x => x.id === id);

            if (
                !a ||
                a.date === key ||
                !ready ||
                busy ||
                !uid
            ) {
                return;
            }

            if (timer?.id === id) {
                notice = 'Hentikan timer sebelum memindahkan agenda.';

                render();
                return;
            }

            if (
                confirm(
                    `Pindahkan ${a.title} ke ${fmt(day)}?`
                )
            ) {
                const u = uid;
                const v = generation;

                action(async () => {
                    await changeAgendaPreservingHistory(
                        u,
                        id,
                        {
                            date: key,
                            updatedAt: serverTimestamp()
                        }
                    );

                    if (v === generation) {
                        selected = key;
                    }
                });
            }
        });
    }


    /* ====================================
       STUDY TIMELINE
    ==================================== */

    const listPanel = node(
        main,
        'section',
        'sp-panel sp-list-panel'
    );

    const lh = node(listPanel, 'div', 'sp-head');

    const lt = node(lh, 'div');

    node(
        lt,
        'span',
        'sp-eyebrow',
        'STUDY TIMELINE'
    );

    node(lt, 'h2', '', fmt(d));

    plannerButton(
        lh,
        'Tambah',
        () => editAgenda(),
        'sp-button sp-add',
        'plus'
    );

    const items = dayAgendas(selected);

    node(
        listPanel,
        'p',
        'sp-list-subtitle',
        items.length
            ? `${items.filter(a => a.done).length} dari ${items.length} agenda selesai · ${prettyDuration(items.reduce((s, a) => s + a.minutes, 0))}`
            : 'Buat ruang untuk belajar hari ini.'
    );

    const list = node(
        listPanel,
        'div',
        'sp-list sp-timeline'
    );


    /* Empty Agenda State */

    if (!items.length) {
        const empty = node(
            list,
            'div',
            'sp-empty-state'
        );

        const ic = node(
            empty,
            'span',
            'sp-empty-icon'
        );

        icon(ic, 'calendar-plus');

        node(
            empty,
            'strong',
            '',
            'Hari ini masih kosong'
        );

        node(
            empty,
            'p',
            '',
            'Mulai dengan satu sesi belajar sederhana.'
        );

        btn(
            empty,
            'Buat agenda',
            () => editAgenda(),
            'sp-button'
        );
    }


    /* Render Agenda Items */

    for (const a of items) {
        agendaRow(list, a);

        const row = list.lastElementChild;

        row.draggable =
            !a.done && timer?.id !== a.id;

        row.addEventListener('dragstart', e => {
            if (!row.draggable || !e.dataTransfer) {
                return;
            }

            e.dataTransfer.setData(
                'application/x-arelio-agenda',
                a.id
            );

            e.dataTransfer.effectAllowed = 'move';
        });

        if (row.draggable) {
            row.title = 'Geser ke tanggal lain untuk memindahkan agenda. Di HP gunakan Ubah agenda.';
        }
    }


    /* ====================================
       STUDY BUDDY CARD
    ==================================== */

    const buddy = node(
        grid,
        'aside',
        'sp-panel sp-buddy'
    );

    const label = node(
        buddy,
        'div',
        'sp-buddy-label'
    );

    icon(label, 'sparkles');

    node(label, 'span', '', 'STUDY BUDDY');

    const art = node(
        buddy,
        'div',
        'sp-buddy-art'
    );

    const mascot = node(art, 'img');

    mascot.src = '/assets/mascots/planner.webp';
    mascot.alt = 'Maskot Arelio membawa kalender';
    mascot.width = 240;
    mascot.height = 240;

    mascot.onerror = () => art.remove();

    node(
        buddy,
        'h2',
        '',
        td.length && td.every(a => a.done)
            ? 'Keren, target hari ini tercapai!'
            : 'Satu hari, satu langkah.'
    );

    node(
        buddy,
        'p',
        'sp-buddy-copy',
        td.length && td.every(a => a.done)
            ? 'Saatnya istirahat dan nikmati hasil belajarmu.'
            : 'Atur waktumu, mulai dari satu agenda, dan jangan lupa beristirahat.'
    );

    const tip = node(
        buddy,
        'div',
        'sp-buddy-tip'
    );

    icon(tip, 'lightbulb');

    node(
        tip,
        'span',
        '',
        'Coba fokus 25 menit, lalu istirahat 5 menit.'
    );

    const buddyAction = plannerButton(
        buddy,
        'Susun jadwal AI',
        openAI,
        'sp-primary sp-buddy-action',
        'sparkles'
    );

    buddyAction.disabled = !ready || !uid;

    if (notice) {
        node(root, 'p', 'sp-status', notice);
    }

    window.lucide?.createIcons();
}


/* ========================================
   CALENDAR PERIOD NAVIGATION
======================================== */

function move(n) {
    const d = parse(selected);

    if (view === 'month') {
        d.setMonth(d.getMonth() + n, 1);
    } else {
        d.setDate(
            d.getDate() +
            (view === 'day' ? 1 : 7) * n
        );
    }

    selected = dateKey(d);

    render();
}


/* ========================================
   REALTIME FOCUS TIMER
======================================== */

function tick() {
    const e = $('spClock');

    if (e && timer) {
        const s = Math.floor(elapsed() / 1000);

        e.textContent =
            `${String(Math.floor(s / 3600)).padStart(2, '0')}:` +
            `${String(Math.floor(s / 60) % 60).padStart(2, '0')}:` +
            `${String(s % 60).padStart(2, '0')}`;

        const progress = $('spFocusProgress');

        if (progress) {
            progress.value = Math.min(s, progress.max);
        }
    }
}

setInterval(tick, 1000);


/* ========================================
   AI STUDY PLANNER
======================================== */

function openAI() {
    if (aiBusy || !uid || !ready) return;

    const u = uid;
    const v = generation;

    const d = dialog('AI Study Planner');

    d.classList.add('sp-ai-dialog');

    d.setAttribute(
        'aria-label',
        'AI Study Planner'
    );

    const subtitle = node(
        d,
        'p',
        'sp-ai-subtitle',
        'Buat rencana belajar yang realistis berdasarkan folder dan materi pilihanmu.'
    );


    /* AI Settings Form */

    const f = node(
        d,
        'form',
        'sp-form sp-ai-form'
    );

    const layout = node(
        f,
        'div',
        'sp-ai-layout'
    );

    const settings = node(
        layout,
        'section',
        'sp-ai-settings'
    );

    node(
        settings,
        'span',
        'sp-eyebrow',
        '01 · ATUR RENCANA'
    );

    const folder = field(
        settings,
        'Topik / folder',
        'select'
    );

    opt(folder, '', 'Pilih folder');

    folders.forEach(x =>
        opt(folder, x.id, x.name)
    );

    folder.required = true;


    /* Study Preferences */

    const inputGrid = node(
        settings,
        'div',
        'sp-ai-inputs'
    );

    const date = field(
        inputGrid,
        'Mulai tanggal',
        'date',
        selected,
        { required: true }
    );

    const days = field(
        inputGrid,
        'Jumlah hari',
        'number',
        '3',
        {
            min: 1,
            max: 7,
            required: true
        }
    );

    const time = field(
        inputGrid,
        'Jam belajar',
        'time',
        '19:00',
        { required: true }
    );

    const mins = field(
        inputGrid,
        'Menit per hari',
        'number',
        '30',
        {
            min: 5,
            max: 180,
            required: true
        }
    );


    /* AI Data Consent */

    const label = node(
        settings,
        'label',
        'sp-consent'
    );

    const consent = node(label, 'input');

    consent.type = 'checkbox';
    consent.required = true;

    node(
        label,
        'span',
        '',
        'Saya setuju nama folder dan judul materi dikirim ke Gemini. Jangan gunakan judul yang berisi data rahasia.'
    );


    /* AI Result Preview */

    const resultPanel = node(
        layout,
        'section',
        'sp-ai-results'
    );

    const rhead = node(
        resultPanel,
        'div',
        'sp-head'
    );

    node(
        rhead,
        'span',
        'sp-eyebrow',
        '02 · PREVIEW JADWAL'
    );

    const countLabel = node(
        rhead,
        'span',
        'sp-ai-count',
        'Belum dibuat'
    );

    const preview = node(
        resultPanel,
        'div',
        'sp-list sp-ai-preview-list'
    );


    /* AI Placeholder */

    function placeholder(
        text = 'Rencana belajarmu akan muncul di sini.'
    ) {
        preview.replaceChildren();

        const empty = node(
            preview,
            'div',
            'sp-ai-placeholder'
        );

        const img = node(empty, 'img');

        img.src = '/assets/arelio-mascot.png';
        img.alt = '';

        img.onerror = () => img.hidden = true;

        node(empty, 'strong', '', text);

        node(
            empty,
            'p',
            '',
            'Atur preferensi di sebelah kiri, lalu buat rekomendasi.'
        );
    }

    placeholder();


    /* AI Dialog Footer */

    const msg = node(
        f,
        'p',
        'sp-status sp-ai-status'
    );

    msg.setAttribute('role', 'status');

    const footer = node(
        f,
        'div',
        'sp-ai-footer'
    );

    const revise = btn(
        footer,
        'Ubah pengaturan',
        () => {
            if (aiBusy) return;

            plans = null;

            for (const x of [
                folder,
                date,
                days,
                time,
                mins,
                consent
            ]) {
                x.disabled = false;
            }

            revise.hidden = true;

            go.textContent = 'Buat rekomendasi';

            countLabel.textContent = 'Belum dibuat';

            msg.textContent = '';

            placeholder();
        },
        'sp-button'
    );

    revise.hidden = true;

    const go = node(
        footer,
        'button',
        'sp-primary',
        'Buat rekomendasi'
    );

    go.type = 'submit';

    let plans = null;


    /* ====================================
       AI GENERATION & SAVE HANDLER
    ==================================== */

    f.onsubmit = async e => {
        e.preventDefault();

        if (
            aiBusy ||
            v !== generation ||
            !folder.value
        ) {
            return;
        }

        aiBusy = true;

        go.disabled = true;
        revise.disabled = true;

        const inputs = [
            folder,
            date,
            days,
            time,
            mins,
            consent
        ];

        for (const x of inputs) {
            x.disabled = true;
        }

        try {

            /* Save Generated Agendas */

            if (plans) {
                msg.textContent = 'Menyimpan agenda…';

                const batch = writeBatch(db);

                for (const a of plans) {
                    batch.set(
                        doc(
                            collection(
                                db,
                                'users',
                                u,
                                'schedules'
                            )
                        ),
                        {
                            ...a,
                            done: false,
                            actualSeconds: 0,
                            createdAt: serverTimestamp(),
                            updatedAt: serverTimestamp()
                        }
                    );
                }

                await batch.commit();

                if (v === generation) {
                    selected = plans[0].date;

                    d.close();

                    broadcast();
                }

                return;
            }


            /* Request Gemini AI Recommendation */

            msg.textContent =
                'Gemini sedang menyusun jadwal…';

            go.textContent = 'Sedang menyusun…';

            placeholder(
                'Arelio sedang menyusun rencana…'
            );

            const id = folder.value;

            const topics = [
                folders.find(x => x.id === id)?.name,

                ...materials
                    .filter(x => x.folderId === id)
                    .map(x => x.name)

            ].filter(Boolean).slice(0, 40);

            const start = date.value;
            const n = Number(days.value);
            const clock = time.value;
            const duration = Number(mins.value);

            const suggestions = await suggestPlan({
                topics,
                start,
                days: n,
                time: clock,
                minutes: duration
            });

            if (v !== generation || !d.open) return;


            /* Process AI Recommendations */

            plans = suggestions.map((x, i) => ({
                ...x,

                date: dateKey(
                    shift(parse(start), i)
                ),

                time: clock,
                minutes: duration,
                folderId: id,
                materialId: '',
                color: colors[i % colors.length]
            }));

            preview.replaceChildren();

            countLabel.textContent =
                `${plans.length} agenda · ${prettyDuration(plans.length * duration)}`;


            /* Render Generated Agenda Preview */

            plans.forEach((a, i) => {
                const r = node(
                    preview,
                    'article',
                    `sp-preview sp-${a.color}`
                );

                const row = node(
                    r,
                    'div',
                    'sp-preview-heading'
                );

                node(
                    row,
                    'span',
                    'sp-preview-day',
                    String(i + 1).padStart(2, '0')
                );

                const content = node(row, 'div');

                node(
                    content,
                    'small',
                    '',
                    `${fmt(parse(a.date))} · ${a.time} · ${a.minutes} mnt`
                );

                node(content, 'strong', '', a.title);

                node(r, 'p', '', a.description);


                /* Link Material to AI Agenda */

                const pick = field(
                    r,
                    'Materi terkait (opsional)',
                    'select'
                );

                opt(pick, '', 'Tanpa materi');

                materials
                    .filter(m => m.folderId === id)
                    .forEach(m =>
                        opt(pick, m.id, m.name)
                    );

                pick.onchange = () => {
                    a.materialId = pick.value;
                };
            });


            /* Confirm Generated Schedule */

            for (const x of [
                folder,
                date,
                days,
                time,
                mins,
                consent
            ]) {
                x.disabled = true;
            }

            go.textContent = 'Simpan semua agenda';

            revise.hidden = false;

            msg.textContent = 'Periksa rekomendasi sebelum menyimpan. Tidak ada jadwal yang diubah.';


        } catch (e) {

            /* AI Error Handler */

            msg.textContent =
                e.message || 'Gagal membuat jadwal.';

            if (!plans) {
                for (const x of inputs) {
                    x.disabled = false;
                }

                go.textContent = 'Coba lagi';

                placeholder(
                    'Rencana belum berhasil dibuat.'
                );
            }

        } finally {
            if (v === generation) {
                aiBusy = false;

                go.disabled = false;
                revise.disabled = false;
            }
        }
    };

    d.showModal();

    window.lucide?.createIcons();
}


/* ========================================
   FIREBASE AUTHENTICATION LISTENER
======================================== */

onAuthStateChanged(auth, user => {
    generation++;

    listeners.forEach(f => f());

    listeners = [];


    /* Reset Planner State */

    uid = user?.uid || null;

    agendas = [];
    folders = [];
    materials = [];
    studySessions = [];

    sessionsReady = false;
    sessionsError = false;
    ready = false;
    busy = false;
    aiBusy = false;

    timer = null;
    notice = '';
    selected = today();
    view = 'week';

    document.querySelectorAll('.sp-dialog')
        .forEach(d => d.close());

    broadcast();

    if (!uid) return;

    const v = generation;


    /* ====================================
       REALTIME FIRESTORE DATA LISTENERS
    ==================================== */

    for (const name of [
        'schedules',
        'folders',
        'materials',
        'studySessions'
    ]) {
        listeners.push(
            onSnapshot(
                collection(db, 'users', uid, name),

                snap => {
                    if (v !== generation) return;

                    const data = snap.docs.map(d => ({
                        ...d.data(),
                        id: d.id
                    }));


                    /* Load Schedules */

                    if (name === 'schedules') {
                        agendas = data.filter(
                            a =>
                                typeof a.date === 'string' &&
                                typeof a.time === 'string' &&
                                Number.isFinite(a.minutes)
                        );

                        ready = true;


                    /* Load Learning Folders */

                    } else if (name === 'folders') {
                        folders = data;


                    /* Load Study Session History */

                    } else if (name === 'studySessions') {
                        studySessions = data;

                        sessionsReady = true;
                        sessionsError = false;


                    /* Load Learning Materials */

                    } else {
                        materials = data;
                    }

                    broadcast();
                },


                /* Firestore Error Handler */

                e => {
                    if (v === generation) {
                        if (name === 'studySessions') {
                            sessionsReady = false;
                            sessionsError = true;
                        }

                        if (name === 'schedules') {
                            ready = false;
                        }

                        notice =
                            'Gagal memuat ' +
                            name +
                            ': ' +
                            e.message;

                        broadcast();
                    }
                }
            )
        );
    }
});


/* ========================================
   INITIALIZE STUDY PLANNER
======================================== */

render();


/* ========================================
   IMPORT MODULES
======================================== */

import { auth, db } from './firebase.js';

import { onAuthStateChanged } from 'firebase/auth';

import {
    collection,
    doc,
    onSnapshot,
    runTransaction,
    serverTimestamp
} from 'firebase/firestore';

import { progressState, make, icon } from './progress.js';


/* ========================================
   ACHIEVEMENT BADGE DEFINITIONS
======================================== */

const badges = [
    [
        'first-step',
        'First Step',
        'Unggah materi pertama',
        'sprout',
        'green',
        1,
        s => s.materials.length
    ],
    [
        'curious-mind',
        'Curious Mind',
        'Selesaikan kuis pertama',
        'brain',
        'purple',
        1,
        s => s.quizzes.length
    ],
    [
        'time-keeper',
        'Time Keeper',
        'Belajar selama 60 menit',
        'clock',
        'yellow',
        60,
        s => Math.floor(s.seconds / 60)
    ],
    [
        'perfect-score',
        'Perfect Score',
        'Raih nilai kuis 100%',
        'trophy',
        'yellow',
        100,
        s => Math.max(0, ...s.quizzes.map(q => q.score))
    ],
    [
        'bookworm',
        'Bookworm',
        'Pelajari 10 materi',
        'book-open',
        'blue',
        10,
        s => s.learned
    ],
    [
        'on-fire',
        'On Fire',
        'Belajar 7 hari berturut-turut',
        'flame',
        'pink',
        7,
        s => s.longest
    ],
    [
        'quiz-explorer',
        'Quiz Explorer',
        'Selesaikan 10 kuis',
        'list-checks',
        'purple',
        10,
        s => s.quizzes.length
    ],
    [
        'deep-focus',
        'Deep Focus',
        'Belajar selama 5 jam',
        'timer',
        'blue',
        300,
        s => Math.floor(s.seconds / 60)
    ],
    [
        'learning-champion',
        'Learning Champion',
        'Pelajari 25 materi',
        'medal',
        'green',
        25,
        s => s.learned
    ]
];


/* ========================================
   ACHIEVEMENT STATE
======================================== */

const root = document.getElementById('achievementsPage');

let uid = null;
let epoch = 0;
let off = null;
let unlocked = new Set();
let pending = new Set();
let ready = false;
let failed = false;
let seen = false;
let writeError = false;


/* ========================================
   ACHIEVEMENT NOTIFICATION
======================================== */

function toast(names) {
    const t = make(document.body, 'div', 'aa-toast');

    t.setAttribute('role', 'status');

    icon(t, 'trophy');

    const content = make(t, 'div');

    make(content, 'strong', '', 'Achievement unlocked!');
    make(content, 'p', '', names.join(', '));

    const close = make(t, 'button', '', '×');

    close.type = 'button';
    close.setAttribute('aria-label', 'Tutup notifikasi');

    close.onclick = () => t.remove();

    window.lucide?.createIcons();

    setTimeout(() => t.remove(), 6500);
}


/* ========================================
   RENDER ACHIEVEMENTS PAGE
======================================== */

function render() {
    root.replaceChildren();

    make(
        root,
        'p',
        'ap-sub',
        'Rayakan setiap pencapaian dalam perjalanan belajarmu.'
    );

    const s = progressState();

    // Loading and error state
    if (!uid || s.uid !== uid || !ready || !s.ready) {
        make(
            root,
            'div',
            'ap-panel',
            failed || s.error
                ? 'Pencapaian belum dapat dimuat. Periksa koneksi dan Firestore Rules.'
                : 'Memuat pencapaian…'
        );

        return;
    }


    /* Achievement Hero */

    const hero = make(root, 'div', 'ap-panel aa-hero');

    const art = make(hero, 'div', 'aa-hero-icon');

    icon(art, 'trophy');

    const info = make(hero, 'div', 'aa-hero-info');

    make(info, 'span', 'ap-kicker', 'YOUR ACHIEVEMENTS');

    make(
        info,
        'h2',
        '',
        `${unlocked.size} dari ${badges.length} badge terbuka`
    );

    make(
        info,
        'p',
        'ap-muted',
        'Tidak perlu terburu-buru. Setiap langkah kecil layak dirayakan.'
    );

    const track = make(info, 'div', 'ap-track');

    make(track, 'div', 'ap-fill ap-purple').style.width =
        100 * unlocked.size / badges.length + '%';


    /* Badge Collection */

    const heading = make(root, 'div', 'aa-heading');

    make(heading, 'h2', '', 'Koleksi badge');

    make(
        heading,
        'span',
        'ap-muted',
        `${badges.length - unlocked.size} belum terbuka`
    );

    const grid = make(root, 'div', 'aa-grid');


    /* Render Each Badge */

    for (const [
        id,
        name,
        description,
        i,
        color,
        target,
        metric
    ] of badges) {

        const done = unlocked.has(id);
        const n = Math.min(target, metric(s));

        const card = make(
            grid,
            'article',
            'aa-card ' + (
                done
                    ? 'aa-unlocked ap-' + color
                    : 'aa-locked'
            )
        );

        const symbol = make(card, 'div', 'aa-symbol');

        icon(symbol, i);

        make(card, 'h3', '', name);
        make(card, 'p', '', description);


        /* Badge Progress Bar */

        const progress = make(card, 'div', 'ap-track');

        progress.setAttribute('role', 'progressbar');
        progress.setAttribute('aria-label', name);
        progress.setAttribute('aria-valuemax', target);
        progress.setAttribute('aria-valuenow', done ? target : n);

        make(
            progress,
            'div',
            'ap-fill ap-' + color
        ).style.width = (done ? 100 : n / target * 100) + '%';


        /* Badge Status */

        const status = make(card, 'div', 'aa-status');

        icon(status, done ? 'check-circle' : 'lock');

        make(
            status,
            'span',
            '',
            done ? 'Terbuka' : `${n}/${target}`
        );
    }


    /* Retry Failed Achievement Writes */

    if (writeError) {
        const row = make(root, 'div', 'ap-panel');

        make(row, 'p', '', 'Badge baru belum tersimpan.');

        const b = make(row, 'button', 'aa-retry', 'Coba lagi');

        b.type = 'button';

        b.onclick = () => {
            writeError = false;
            sync();
        };
    }

    window.lucide?.createIcons();
}


/* ========================================
   SYNC ACHIEVEMENTS WITH FIRESTORE
======================================== */

function sync() {
    const s = progressState();

    render();

    // Ensure user and progress data are ready
    if (
        !uid ||
        s.uid !== uid ||
        auth.currentUser?.uid !== uid ||
        !ready ||
        !s.ready ||
        writeError
    ) {
        return;
    }

    const u = uid;
    const v = epoch;

    for (const [id, name, , , , target, metric] of badges) {

        // Skip unlocked, pending, or incomplete badges
        if (
            unlocked.has(id) ||
            pending.has(id) ||
            metric(s) < target
        ) {
            continue;
        }

        pending.add(id);

        const ref = doc(
            db,
            'users',
            u,
            'achievements',
            id
        );


        /* Save Achievement Transaction */

        runTransaction(db, async tx => {
            const snap = await tx.get(ref);

            if (!snap.exists()) {
                tx.set(ref, {
                    badgeId: id,
                    unlockedAt: serverTimestamp()
                });
            }
        })

        .catch(() => {
            if (v === epoch) {
                writeError = true;
                render();
            }
        })

        .finally(() => {
            if (v === epoch) {
                pending.delete(id);
            }
        });
    }
}


/* ========================================
   FIREBASE AUTHENTICATION LISTENER
======================================== */

onAuthStateChanged(auth, user => {
    epoch++;

    // Stop previous Firestore listener
    off?.();

    off = null;

    // Reset achievement state
    uid = user?.uid || null;
    unlocked = new Set();
    pending = new Set();
    ready = false;
    failed = false;
    seen = false;
    writeError = false;

    // Remove previous notifications
    document.querySelectorAll('.aa-toast').forEach(t => t.remove());

    render();

    if (!uid) return;

    const v = epoch;


    /* Realtime Firestore Listener */

    off = onSnapshot(
        collection(db, 'users', uid, 'achievements'),

        {
            includeMetadataChanges: true
        },

        snap => {

            // Ignore outdated or unconfirmed snapshots
            if (
                v !== epoch ||
                snap.metadata.fromCache ||
                snap.metadata.hasPendingWrites
            ) {
                return;
            }


            /* Read Unlocked Badges */

            const next = new Set(
                snap.docs
                    .map(d => d.id)
                    .filter(id => badges.some(b => b[0] === id))
            );


            /* Detect Newly Unlocked Badges */

            const fresh = badges
                .filter(
                    b => next.has(b[0]) && !unlocked.has(b[0])
                )
                .map(b => b[1]);

            unlocked = next;
            ready = true;
            failed = false;

            if (seen && fresh.length) {
                toast(fresh);
            }

            seen = true;

            sync();
        },


        /* Firestore Error Handler */

        () => {
            if (v === epoch) {
                failed = true;
                ready = false;

                render();
            }
        }
    );
});


/* ========================================
   PROGRESS EVENT LISTENER
======================================== */

window.addEventListener('arelioProgressChanged', sync);

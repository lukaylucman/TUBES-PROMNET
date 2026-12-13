
/* ========================================
   IMPORT MODULES
======================================== */

import { auth, db } from './firebase.js';

import { onAuthStateChanged } from 'firebase/auth';

import {
    collection,
    onSnapshot
} from 'firebase/firestore';

import {
    studyActivityRows,
    studyStatsReady,
    studyStatsError,
    dateKey
} from './planner.js';


/* ========================================
   DOM HELPER FUNCTIONS
======================================== */

export const make = (parent, tag, cls = '', text = '') => {
    const e = document.createElement(tag);

    e.className = cls;
    e.textContent = text;

    parent.append(e);

    return e;
};

export const icon = (p, name) => {
    const i = make(p, 'i');

    i.dataset.lucide = name;
    i.setAttribute('aria-hidden', 'true');

    return i;
};


/* ========================================
   PROGRESS STATE
======================================== */

let uid = null;
let version = 0;
let off = [];
let data = {};
let loaded = new Set();
let errors = new Set();

const names = [
    'folders',
    'materials',
    'quizzes'
];


/* ========================================
   CALCULATE LEARNING PROGRESS
======================================== */

export function progressState() {
    const materials = data.materials || [];
    const folders = data.folders || [];

    const quizzes = (data.quizzes || [])
        .filter(q =>
            Number.isFinite(q.score) &&
            q.score >= 0 &&
            q.score <= 100
        )
        .sort((a, b) =>
            (a.createdAt || 0) - (b.createdAt || 0)
        );


    /* Study Activity & Duration */

    const studyReady = studyStatsReady();

    const rows = studyReady
        ? studyActivityRows()
        : [];

    const seconds = rows.reduce(
        (s, r) => s + Math.max(0, Number(r.seconds) || 0),
        0
    );


    /* Calculate Learning Streak */

    const dates = [
        ...new Set(
            rows
                .filter(r =>
                    r.seconds > 0 &&
                    r.date <= dateKey(new Date())
                )
                .map(r => r.date)
        )
    ].sort();

    let longest = 0;
    let run = 0;
    let previous = null;

    for (const key of dates) {
        const d = new Date(key + 'T12:00:00');
        const prev = new Date(d);

        prev.setDate(prev.getDate() - 1);

        run = previous === dateKey(prev)
            ? run + 1
            : 1;

        longest = Math.max(longest, run);

        previous = key;
    }


    /* Count Learned Materials */

    const learned = materials.filter(
        m => m.learned === true
    ).length;


    /* Return Progress Statistics */

    return {
        uid,
        materials,
        folders,
        quizzes,
        seconds,
        longest,
        learned,

        percent: materials.length
            ? Math.round(learned / materials.length * 100)
            : 0,

        average: quizzes.length
            ? Math.round(
                quizzes.reduce((s, q) => s + q.score, 0) /
                quizzes.length
            )
            : null,

        ready: loaded.size === names.length && studyReady,

        error: errors.size > 0 || studyStatsError()
    };
}


/* ========================================
   STUDY DURATION FORMATTER
======================================== */

export const duration = s => {
    const m = Math.floor(s / 60);

    return m >= 60
        ? `${Math.floor(m / 60)} jam ${m % 60} menit`
        : `${m} menit`;
};


/* ========================================
   PROGRESS UPDATE EVENT
======================================== */

function notify() {
    render();

    window.dispatchEvent(
        new Event('arelioProgressChanged')
    );
}


/* ========================================
   RENDER MY PROGRESS PAGE
======================================== */

function render() {
    const root = document.getElementById('progressPage');

    root.replaceChildren();

    make(
        root,
        'p',
        'ap-sub',
        'Setiap langkah kecil membawa perubahan besar.'
    );

    const s = progressState();


    /* Loading & Error State */

    if (!s.uid || !s.ready) {
        make(
            root,
            'div',
            'ap-panel',
            s.error
                ? 'Data belum dapat dibaca. Periksa koneksi dan Firestore Rules.'
                : 'Memuat progres belajar…'
        );

        return;
    }


    /* ====================================
       LEARNING JOURNEY HERO
    ==================================== */

    const hero = make(
        root,
        'section',
        'ap-panel ap-hero'
    );


    /* Circular Progress Indicator */

    const ring = make(hero, 'div', 'ap-ring');

    ring.style.setProperty(
        '--p',
        s.percent + '%'
    );

    const center = make(
        ring,
        'div',
        'ap-ring-inner'
    );

    make(center, 'strong', '', s.percent + '%');

    make(center, 'small', '', 'Progres');


    /* Learning Journey Description */

    const intro = make(hero, 'div');

    make(
        intro,
        'span',
        'ap-kicker',
        'LEARNING JOURNEY'
    );

    make(
        intro,
        'h2',
        '',
        'Perjalanan belajarmu'
    );

    make(
        intro,
        'p',
        '',
        `${s.learned} dari ${s.materials.length} materi ditandai dipelajari. Terus berkembang dengan ritmemu sendiri!`
    );


    /* ====================================
       LEARNING STATISTICS CARDS
    ==================================== */

    const grid = make(root, 'div', 'ap-stats');

    for (const [label, value, i, c] of [
        [
            'Materi dipelajari',
            `${s.learned}/${s.materials.length}`,
            'book-open-check',
            'blue'
        ],
        [
            'Kuis diselesaikan',
            s.quizzes.length,
            'brain',
            'pink'
        ],
        [
            'Waktu belajar',
            duration(s.seconds),
            'clock',
            'yellow'
        ],
        [
            'Rata-rata nilai',
            s.average === null
                ? '—'
                : s.average + '%',
            'target',
            'purple'
        ]
    ]) {
        const card = make(
            grid,
            'article',
            'ap-stat ap-' + c
        );

        icon(card, i);

        make(card, 'span', '', label);

        make(card, 'strong', '', String(value));
    }


    /* ====================================
       QUIZ PERFORMANCE PANEL
    ==================================== */

    const columns = make(
        root,
        'div',
        'ap-columns'
    );

    const performance = make(
        columns,
        'section',
        'ap-panel'
    );

    make(
        performance,
        'h2',
        '',
        'Performa kuis'
    );


    /* Get Last Eight Quiz Results */

    const qs = s.quizzes.slice(-8);

    make(
        performance,
        'p',
        'ap-muted',
        qs.length
            ? `${qs.length} kuis terakhir · nilai 0–100%`
            : 'Belum ada kuis yang selesai.'
    );


    /* ====================================
       SVG QUIZ PERFORMANCE CHART
    ==================================== */

    if (qs.length) {
        const chart = make(
            performance,
            'div',
            'ap-chart'
        );

        const ns = 'http://www.w3.org/2000/svg';

        const svg = document.createElementNS(
            ns,
            'svg'
        );

        svg.setAttribute(
            'viewBox',
            '0 0 420 190'
        );

        svg.setAttribute('role', 'img');

        svg.setAttribute(
            'aria-label',
            qs.map(
                (q, i) => `Kuis ${i + 1}: ${q.score}%`
            ).join(', ')
        );

        chart.append(svg);


        /* SVG Element Helper */

        function shape(tag, attrs, text) {
            const e = document.createElementNS(
                ns,
                tag
            );

            for (const [k, v] of Object.entries(attrs)) {
                e.setAttribute(k, v);
            }

            if (text !== undefined) {
                e.textContent = text;
            }

            svg.append(e);

            return e;
        }


        /* Chart Grid Lines & Percentage Labels */

        for (const n of [0, 25, 50, 75, 100]) {
            const y = 155 - n * 1.3;

            shape('line', {
                x1: 45,
                x2: 405,
                y1: y,
                y2: y,
                stroke: '#e3e0e8',
                'stroke-dasharray': '4 4'
            });

            shape(
                'text',
                {
                    x: 36,
                    y: y + 4,
                    'text-anchor': 'end',
                    fill: '#77778b',
                    'font-size': 11
                },
                n + '%'
            );
        }


        /* Calculate Quiz Score Coordinates */

        const pts = qs.map((q, i) => [
            qs.length === 1
                ? 225
                : 55 + i * 340 / (qs.length - 1),

            155 - q.score * 1.3
        ]);


        /* Draw Performance Line */

        shape('polyline', {
            points: pts
                .map(p => p.join(','))
                .join(' '),

            fill: 'none',
            stroke: '#937bc7',
            'stroke-width': 3
        });


        /* Draw Quiz Score Points */

        pts.forEach(([x, y], i) => {
            const dot = shape('circle', {
                cx: x,
                cy: y,
                r: 5,
                fill: '#fff',
                stroke: '#937bc7',
                'stroke-width': 2
            });


            /* Quiz Score Tooltip */

            const title = document.createElementNS(
                ns,
                'title'
            );

            title.textContent =
                `${qs[i].title || 'Kuis'}: ${qs[i].score}%`;

            dot.append(title);


            /* Quiz Number Label */

            shape(
                'text',
                {
                    x,
                    y: 177,
                    'text-anchor': 'middle',
                    fill: '#77778b',
                    'font-size': 10
                },
                String(i + 1)
            );
        });
    }


    /* ====================================
       FOLDER LEARNING PROGRESS
    ==================================== */

    const folderPanel = make(
        columns,
        'section',
        'ap-panel'
    );

    make(
        folderPanel,
        'h2',
        '',
        'Progres setiap folder'
    );


    /* Empty Folder State */

    if (!s.folders.length) {
        make(
            folderPanel,
            'p',
            'ap-muted',
            'Belum ada folder belajar.'
        );
    }


    /* Calculate Individual Folder Progress */

    for (const f of s.folders) {
        const ms = s.materials.filter(
            m => m.folderId === f.id
        );

        const n = ms.filter(
            m => m.learned === true
        ).length;

        const p = ms.length
            ? Math.round(n / ms.length * 100)
            : 0;


        /* Folder Information */

        const row = make(
            folderPanel,
            'div',
            'ap-folder'
        );

        const head = make(
            row,
            'div',
            'ap-folder-head'
        );

        icon(head, 'folder');

        make(head, 'strong', '', f.name);

        make(
            head,
            'span',
            '',
            ms.length
                ? `${n}/${ms.length} · ${p}%`
                : "Belum ada materi"
        );


        /* Folder Progress Bar */

        const track = make(
            row,
            'div',
            'ap-track'
        );

        track.setAttribute(
            'role',
            'progressbar'
        );

        track.setAttribute(
            'aria-label',
            f.name
        );

        track.setAttribute(
            'aria-valuenow',
            p
        );

        make(
            track,
            'div',
            'ap-fill ap-' + (
                [
                    'green',
                    'blue',
                    'pink',
                    'yellow',
                    'purple'
                ].includes(f.color)
                    ? f.color
                    : 'green'
            )
        ).style.width = p + '%';
    }


    /* Initialize Lucide Icons */

    window.lucide?.createIcons();
}


/* ========================================
   FIREBASE AUTHENTICATION LISTENER
======================================== */

onAuthStateChanged(auth, user => {
    version++;

    off.forEach(fn => fn());

    off = [];


    /* Reset Progress State */

    uid = user?.uid || null;

    data = {};

    loaded = new Set();
    errors = new Set();

    notify();

    if (!uid) return;

    const v = version;


    /* ====================================
       REALTIME FIRESTORE DATA LISTENERS
    ==================================== */

    for (const name of names) {
        off.push(
            onSnapshot(
                collection(db, 'users', uid, name),

                snap => {
                    if (v !== version) return;

                    data[name] = snap.docs.map(d => ({
                        ...d.data(),
                        id: d.id
                    }));

                    loaded.add(name);

                    errors.delete(name);

                    notify();
                },


                /* Firestore Error Handler */

                () => {
                    if (v !== version) return;

                    errors.add(name);

                    loaded.delete(name);

                    notify();
                }
            )
        );
    }
});


/* ========================================
   STUDY SCHEDULE UPDATE LISTENER
======================================== */

window.addEventListener(
    'arelioSchedulesChanged',
    notify
);

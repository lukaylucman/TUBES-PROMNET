
/* ========================================
   IMPORT MODULES
======================================== */

import '../css/study-buddies.css';

import { progressState } from './progress.js';

import {
    studyActivityRows,
    dateKey
} from './planner.js';

import { openMaterialViewer } from './material-viewer.js';


/* ========================================
   DOM HELPER FUNCTIONS
======================================== */

const $ = id => document.getElementById(id);

const el = (tag, cls = '', txt = '') => {
    const n = document.createElement(tag);

    n.className = cls;
    n.textContent = txt;

    return n;
};

const add = (p, t, c, s) => {
    const n = el(t, c, s);

    p.append(n);

    return n;
};


/* ========================================
   MASCOT IMAGE COMPONENT
======================================== */

function art(key) {
    const img = el('img', 'av2-mascot');

    img.src = `/assets/mascots/${key}.webp`;
    img.alt = '';
    img.decoding = 'async';

    img.onerror = () => img.remove();

    return img;
}


/* ========================================
   DOM MUTATION OBSERVER
======================================== */

function watch(root, fn) {
    if (!root) return;

    let pending = false;

    const run = () => {
        if (pending) return;

        pending = true;

        queueMicrotask(() => {
            pending = false;

            fn(root);
        });
    };

    new MutationObserver(run).observe(root, {
        childList: true,
        subtree: true
    });

    run();
}


/* ========================================
   TIMESTAMP UTILITY
======================================== */

function stamp(t) {
    return typeof t === 'number'
        ? t
        : t?.toMillis?.() || 0;
}


/* ========================================
   MY MATERIALS — RECENTLY LEARNED
======================================== */

function materials() {
    const root = $('materialsWorkspace');

    if (!root) return;

    const s = progressState();

    const rows = s.uid && s.ready
        ? s.materials
            .filter(m =>
                m.learned === true &&
                stamp(m.learnedAt) > 0
            )
            .sort((a, b) =>
                stamp(b.learnedAt) - stamp(a.learnedAt)
            )
            .slice(0, 4)
        : [];

    let panel = root.querySelector('.av2-recent');


    /* Remove Empty Recent Materials Panel */

    if (!rows.length) {
        panel?.remove();

        return;
    }


    /* Create Recent Materials Panel */

    if (!panel) {
        panel = add(root, 'section', 'av2-recent');
    }


    /* Prevent Unnecessary Rendering */

    const signature = JSON.stringify([
        s.uid,

        rows.map(m => [
            m.id,
            m.name,
            m.folderId,
            stamp(m.learnedAt)
        ]),

        s.folders.map(f => [
            f.id,
            f.name
        ])
    ]);

    if (panel.dataset.signature === signature) return;

    panel.dataset.signature = signature;

    panel.replaceChildren();


    /* Panel Heading */

    add(
        panel,
        'h2',
        '',
        'Terakhir ditandai dipelajari'
    );

    add(
        panel,
        'p',
        'av2-note',
        'Lanjutkan membaca materi yang sudah kamu pelajari.'
    );

    const grid = add(
        panel,
        'div',
        'av2-recent-grid'
    );


    /* Render Recent Materials */

    for (const m of rows) {
        const b = add(
            grid,
            'button',
            'av2-recent-item'
        );

        b.type = 'button';

        add(
            b,
            'span',
            'av2-file',
            m.type === 'pdf'
                ? 'PDF'
                : m.type === 'image'
                    ? 'IMG'
                    : 'TXT'
        );

        const info = add(
            b,
            'span',
            'av2-file-info'
        );

        add(info, 'strong', '', m.name);

        add(
            info,
            'small',
            '',
            s.folders.find(
                f => f.id === m.folderId
            )?.name || 'Materi'
        );

        add(b, 'span', 'av2-arrow', '↗');


        /* Open Selected Material */

        b.onclick = () => {
            const current = progressState();

            const fresh =
                current.uid === s.uid &&
                current.materials.find(
                    x => x.id === m.id
                );

            if (fresh) {
                openMaterialViewer(fresh);
            }
        };
    }
}


/* ========================================
   MY MATERIALS — EMPTY STATE MASCOT
======================================== */

function emptyMaterials() {
    for (const id of [
        'materialsOnboarding',
        'materialEmpty'
    ]) {
        const root = $(id);

        if (!root) continue;

        const target = id === 'materialsOnboarding'
            ? root.querySelector('.empty-folder-content')
            : root;

        if (
            target &&
            !target.querySelector('.av2-mascot')
        ) {
            const image = art('materials');

            target.prepend(image);

            image.onload = () =>
                target.classList.add('av2-illustrated');
        }
    }
}


/* ========================================
   QUIZ STUDIO ENHANCEMENTS
======================================== */

function quiz(root) {
    const grid = root.querySelector(':scope > .q-grid');


    /* Quiz Statistics Cards */

    if (grid) {
        const s = progressState();

        let stats = root.querySelector(
            '.av2-quiz-stats'
        );

        if (!s.uid || !s.ready) {
            stats?.remove();

            return;
        }

        const q = s.quizzes;

        const vals = [
            [
                'Kuis selesai',
                q.length
            ],
            [
                'Rata-rata nilai',
                s.average === null
                    ? '—'
                    : `${s.average}%`
            ],
            [
                'Skor terbaik',
                q.length
                    ? `${Math.max(...q.map(x => x.score))}%`
                    : '—'
            ]
        ];

        const key = JSON.stringify(vals);


        /* Create Statistics Section */

        if (!stats) {
            stats = el(
                'section',
                'av2-quiz-stats'
            );

            grid.before(stats);
        }


        /* Update Statistics */

        if (stats.dataset.signature !== key) {
            stats.dataset.signature = key;

            stats.replaceChildren();

            for (const [label, val] of vals) {
                const item = add(
                    stats,
                    'div',
                    'av2-quiz-stat'
                );

                add(item, 'span', '', label);

                add(
                    item,
                    'strong',
                    '',
                    String(val)
                );
            }
        }
    }


    /* Quiz Loading Mascot */

    const spinner = root.querySelector('.q-spinner');

    if (
        spinner &&
        !spinner.parentElement.querySelector('.av2-mascot')
    ) {
        spinner.before(art('quiz'));

        spinner.parentElement.classList.add(
            'av2-generating'
        );
    }


    /* Quiz Result Mascot */

    const score = root.querySelector('.q-result-score');

    if (
        score &&
        !score.querySelector('.av2-mascot')
    ) {
        score.prepend(art('quiz'));
    }
}


/* ========================================
   MY PROGRESS — STUDY ACTIVITY HEATMAP
======================================== */

function heatmap(root) {
    const columns = root.querySelector(
        ':scope > .ap-columns'
    );

    if (!columns) return;

    const s = progressState();

    if (!s.ready || !s.uid) return;


    /* Calculate Daily Study Duration */

    const totals = new Map();

    for (const r of studyActivityRows()) {
        totals.set(
            r.date,
            (totals.get(r.date) || 0) +
            Math.max(0, Number(r.seconds) || 0)
        );
    }


    /* Calculate Last 12 Weeks */

    const today = new Date();

    today.setHours(12, 0, 0, 0);

    const start = new Date(today);

    start.setDate(
        start.getDate() -
        (start.getDay() + 6) % 7 -
        11 * 7
    );


    /* Generate 84 Calendar Days */

    const days = Array.from(
        { length: 84 },
        (_, i) => {
            const d = new Date(start);

            d.setDate(d.getDate() + i);

            const k = dateKey(d);

            return [
                k,
                k > dateKey(today)
                    ? null
                    : totals.get(k) || 0
            ];
        }
    );


    /* Create Heatmap Card */

    let card = root.querySelector('.av2-heatmap');

    if (!card) {
        card = el('section', 'av2-heatmap');

        columns.before(card);
    }

    const key = JSON.stringify(days);

    if (card.dataset.signature === key) return;

    card.dataset.signature = key;

    card.replaceChildren();


    /* Heatmap Header */

    const top = add(
        card,
        'div',
        'av2-heat-head'
    );

    const title = add(top, 'div');

    add(
        title,
        'h2',
        '',
        'Konsistensi belajar'
    );

    add(
        title,
        'p',
        'av2-note',
        '12 minggu terakhir · berdasarkan durasi sesi belajar'
    );

    add(
        top,
        'strong',
        '',
        `${days.filter(x => x[1] > 0).length} hari aktif`
    );


    /* Heatmap Scroll Container */

    const scroll = add(
        card,
        'div',
        'av2-heat-scroll'
    );

    const labels = add(
        scroll,
        'div',
        'av2-days'
    );

    for (const d of [
        'Sen',
        'Sel',
        'Rab',
        'Kam',
        'Jum',
        'Sab',
        'Min'
    ]) {
        add(labels, 'span', '', d);
    }

    const tiles = add(
        scroll,
        'div',
        'av2-heat-grid'
    );


    /* Selected Date Information */

    const detail = el(
        'p',
        'av2-note av2-heat-detail',
        'Pilih tanggal untuk melihat durasi belajar.'
    );

    detail.setAttribute('aria-live', 'polite');


    /* ====================================
       RENDER DAILY ACTIVITY TILES
    ==================================== */

    for (const [date, seconds] of days) {

        /* Determine Activity Level */

        const level = seconds === null
            ? 'future'
            : seconds === 0
                ? '0'
                : seconds < 900
                    ? '1'
                    : seconds < 1800
                        ? '2'
                        : seconds < 3600
                            ? '3'
                            : '4';

        const b = add(
            tiles,
            'button',
            'av2-day'
        );

        b.type = 'button';

        b.dataset.level = level;

        b.disabled = seconds === null;


        /* Format Daily Activity Tooltip */

        const text = `${new Date(
            date + 'T12:00:00'
        ).toLocaleDateString('id-ID', {
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        })} · ${
            seconds === null
                ? 'Belum tiba'
                : seconds > 0 && seconds < 60
                    ? seconds + ' detik'
                    : Math.floor(seconds / 60) + ' menit'
        }`;

        b.title = text;

        b.setAttribute('aria-label', text);

        b.onclick = () => detail.textContent = text;
    }

    card.append(detail);


    /* ====================================
       HEATMAP COLOR LEGEND
    ==================================== */

    const legend = add(
        card,
        'div',
        'av2-legend'
    );

    add(legend, 'span', '', '0 menit');

    for (let i = 0; i < 5; i++) {
        const d = add(
            legend,
            'span',
            'av2-day'
        );

        d.dataset.level = i;
    }

    add(legend, 'span', '', '60+ menit');


    /* Heatmap Empty State */

    if (!days.some(x => x[1] > 0)) {
        const empty = add(
            card,
            'div',
            'av2-heat-empty'
        );

        empty.append(art('progress'));

        add(
            empty,
            'span',
            '',
            'Belum ada sesi belajar tercatat. Mulai sesi melalui Study Planner.'
        );
    }
}


/* ========================================
   ACHIEVEMENTS FILTER STATE
======================================== */

let badgeFilter = 'all';


/* ========================================
   ACHIEVEMENTS ENHANCEMENTS
======================================== */

function achievements(root) {

    /* Replace Trophy Icon With Mascot */

    const tile = root.querySelector('.aa-hero-icon');

    if (tile && !tile.dataset.av2Trophy) {
        tile.dataset.av2Trophy = '1';

        const image = art('achievements');

        image.onerror = () => {
            image.remove();

            tile.classList.remove(
                'av2-trophy-mascot'
            );
        };

        image.onload = () =>
            tile.classList.add('av2-trophy-mascot');

        tile.append(image);
    }


    /* Achievement Collection */

    const grid = root.querySelector('.aa-grid');

    if (!grid) return;

    const heading = root.querySelector('.aa-heading');

    if (!heading) return;

    let bar = heading.querySelector('.av2-filter');


    /* Create Achievement Filter Buttons */

    if (!bar) {
        bar = add(
            heading,
            'div',
            'av2-filter'
        );

        for (const [v, label] of [
            ['all', 'Semua'],
            ['open', 'Terbuka'],
            ['locked', 'Terkunci']
        ]) {
            const b = add(
                bar,
                'button',
                '',
                label
            );

            b.type = 'button';

            b.dataset.filter = v;

            b.onclick = () => {
                badgeFilter = v;

                achievements(root);
            };
        }
    }


    /* Update Active Filter Button */

    for (const b of bar.children) {
        b.setAttribute(
            'aria-pressed',
            String(b.dataset.filter === badgeFilter)
        );
    }


    /* Filter Achievement Cards */

    for (const c of grid.children) {
        c.hidden = badgeFilter === 'open'
            ? !c.classList.contains('aa-unlocked')
            : badgeFilter === 'locked'
                ? !c.classList.contains('aa-locked')
                : false;
    }
}


/* ========================================
   ACHIEVEMENT CELEBRATION TOAST
======================================== */

function toast() {
    for (const t of document.querySelectorAll(
        '.aa-toast:not(.av2-celebration)'
    )) {
        t.classList.add('av2-celebration');

        t.prepend(art('achievements'));
    }
}


/* ========================================
   PRESERVE QUIZ MATERIAL SCROLL POSITION
======================================== */

function keepQuizListPosition() {
    const root = $('quizPage');

    if (!root) return;

    root.addEventListener(
        'change',

        event => {
            const input = event.target;

            if (!input.matches?.(
                '.q-source-list input[type="checkbox"]'
            )) {
                return;
            }

            const list = input.closest(
                '.q-source-list'
            );


            /* Save Current Scroll Position */

            const offset = list.scrollTop;

            const index = Array.from(
                list.querySelectorAll(
                    'input[type="checkbox"]'
                )
            ).indexOf(input);

            const focused =
                document.activeElement === input;


            /* Restore Position After Rendering */

            queueMicrotask(() => {
                const next = root.querySelector(
                    '.q-source-list'
                );

                if (!next || next === list) return;

                next.scrollTop = offset;


                /* Restore Keyboard Focus */

                if (focused) {
                    next.querySelectorAll(
                        'input[type="checkbox"]'
                    )[index]?.focus({
                        preventScroll: true
                    });
                }
            });
        },

        true
    );
}


/* ========================================
   INITIALIZE STUDY BUDDIES
======================================== */

function init() {

    /* Initialize Material & Quiz Enhancements */

    keepQuizListPosition();

    emptyMaterials();


    /* Watch Page Content Changes */

    watch($('quizPage'), quiz);

    watch($('progressPage'), heatmap);

    watch($('achievementsPage'), achievements);

    watch(document.body, toast);


    /* Listen For Learning Progress Updates */

    window.addEventListener(
        'arelioProgressChanged',
        () => {
            materials();

            if ($('quizPage')) {
                quiz($('quizPage'));
            }
        }
    );

    materials();
}


/* ========================================
   DOM READY EVENT
======================================== */

if (document.readyState === 'loading') {
    document.addEventListener(
        'DOMContentLoaded',
        init,
        { once: true }
    );

} else {
    init();
}
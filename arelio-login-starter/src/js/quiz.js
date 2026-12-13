/* =========================================
   ARELIO - QUIZ STUDIO
   Pengelolaan kuis, jawaban, hasil, dan riwayat
========================================= */

// Import konfigurasi Firebase
import { auth, db } from './firebase.js';

// Import Firebase Authentication
import { onAuthStateChanged } from 'firebase/auth';

// Import fungsi Cloud Firestore
import {
    collection,
    onSnapshot,
    doc,
    setDoc,
    serverTimestamp
} from 'firebase/firestore';

// Import fungsi AI untuk menghasilkan kuis
import { generateQuiz } from './quiz-ai.js';

// Elemen utama halaman Quiz Studio
const root = document.getElementById('quizPage');

// Membuat elemen HTML secara dinamis
const el = (tag, cls = '', text = '') => {
    const e = document.createElement(tag);

    e.className = cls;
    e.textContent = text;

    return e;
};

// Membuat dan memasukkan elemen ke dalam parent
const add = (parent, tag, cls, text) => {
    const e = el(tag, cls, text);

    parent.append(e);

    return e;
};

// Membuat tombol beserta event klik
const button = (
    p,
    text,
    fn,
    cls = 'q-secondary'
) => {
    const b = add(p, 'button', cls, text);

    b.type = 'button';
    b.onclick = fn;

    return b;
};


// State pengguna dan data Firestore
let uid = null;
let epoch = 0;
let unsub = [];

let folders = [];
let materials = [];
let history = [];

let loaded = [false, false, false];


// State pengaturan kuis
let chosen = new Set();
let folder = 'all';
let count = 10;
let level = 'Sedang';
let format = 'Pilihan ganda';
let consent = false;


// State tampilan dan proses kuis
let mode = 'setup';
let error = '';
let status = '';

let quiz = null;
let answers = [];
let index = 0;


// State penyimpanan hasil kuis
let saved = false;
let saving = false;
let attemptRef = null;


// =========================================
// 2. KOMPONEN USER INTERFACE
// =========================================

// Membuat panel atau kartu
function panel() {
    return add(root, 'div', 'q-panel');
}

// Membuat judul pada setiap bagian
function label(p, text) {
    return add(p, 'h3', 'q-label', text);
}

// Membuat dropdown pilihan
function select(p, title, values, current, fn) {
    label(p, title);

    const s = add(p, 'select', 'q-select');

    for (const [v, t] of values) {
        const o = add(s, 'option', '', t);
        o.value = v;
    }

    s.value = String(current);
    s.onchange = () => fn(s.value);

    return s;
}

// Membuat kelompok tombol pilihan
function choices(p, title, values, current, fn) {
    label(p, title);

    const row = add(p, 'div', 'q-choices');

    for (const v of values) {
        const b = button(
            row,
            String(v),
            () => {
                fn(v);
                render();
            },
            'q-choice'
        );

        b.setAttribute(
            'aria-pressed',
            String(v === current)
        );
    }
}

// Menampilkan deskripsi halaman Quiz Studio
function banner() {
    const h = add(root, 'div', 'q-intro');

    add(
        h,
        'p',
        'q-hint',
        'Ubah materi belajarmu menjadi latihan yang bermakna.'
    );

    const tag = add(
        h,
        'span',
        'q-ai-tag',
        '✦ Powered by Gemini'
    );
}

// Menampilkan pesan informasi atau error
function message(p, text, cls = 'q-hint') {
    if (text) {
        const e = add(p, 'p', cls, text);

        e.setAttribute('role', 'status');
    }
}


// =========================================
// 3. RESET STATE KUIS
// =========================================

// Mengembalikan kuis ke halaman pengaturan awal
function reset() {
    mode = 'setup';

    quiz = null;
    answers = [];
    index = 0;

    saved = false;
    saving = false;
    attemptRef = null;

    error = '';
    status = '';

    render();
}


// =========================================
// 4. RENDER HALAMAN QUIZ STUDIO
// =========================================

// Menampilkan halaman sesuai kondisi kuis
function render() {

    // Membersihkan tampilan sebelumnya
    root.replaceChildren();

    if (mode === 'setup') {
        banner();
    }

    // Memastikan pengguna sudah login
    if (!uid) {
        message(root, 'Silakan masuk terlebih dahulu.');
        return;
    }

    // Tampilan ketika AI sedang menghasilkan kuis
    if (mode === 'generating') {
        const p = panel();

        add(p, 'div', 'q-spinner');

        add(
            p,
            'h3',
            '',
            'Sedang menyiapkan kuis'
        );

        message(p, status);

        button(p, 'Batal menunggu', () => {
            epoch++;
            reset();
        });

        return;
    }

    // Menampilkan sesi pengerjaan kuis
    if (mode === 'session') {
        session();
        return;
    }

    // Menampilkan hasil kuis
    if (mode === 'result') {
        result();
        return;
    }


    // -----------------------------------------
    // Layout utama pengaturan kuis
    // -----------------------------------------

    const grid = add(root, 'div', 'q-grid');

    const a = add(grid, 'div', 'q-panel');
    const b = add(grid, 'div', 'q-panel');


    // -----------------------------------------
    // Panel 01: Pemilihan materi
    // -----------------------------------------

    label(a, '01. Pilih materi');

    message(
        a,
        'Pilih satu atau beberapa sumber dari folder belajarmu.'
    );

    // Dropdown untuk memfilter folder
    select(
        a,
        'Folder',
        [
            ['all', 'Semua folder'],
            ...folders.map(f => [f.id, f.name])
        ],
        folder,
        v => {
            folder = v;
            render();
        }
    );

    const list = add(a, 'div', 'q-source-list');

    // Filter materi berdasarkan folder yang dipilih
    const visible = materials.filter(
        m => folder === 'all' || m.folderId === folder
    );

    // Menampilkan kondisi loading atau materi kosong
    if (!loaded[0] || !loaded[1]) {
        message(list, 'Memuat materi…');
    } else if (!visible.length) {
        message(
            list,
            'Belum ada materi di folder ini. Tambahkan di My Materials.'
        );
    }

    // Menampilkan setiap materi yang tersedia
    for (const m of visible) {
        const row = add(
            list,
            'label',
            'q-source'
        );

        // Ikon sesuai jenis materi
        const ic = add(
            row,
            'span',
            'q-source-icon ' + m.type,
            m.type === 'pdf'
                ? 'PDF'
                : m.type === 'image'
                    ? 'IMG'
                    : 'TXT'
        );

        // Informasi nama materi dan folder
        const info = add(
            row,
            'span',
            'q-source-info'
        );

        add(info, 'strong', '', m.name);

        add(
            info,
            'small',
            '',
            folders.find(
                f => f.id === m.folderId
            )?.name || 'Materi'
        );

        // Checkbox pemilihan materi
        const cb = add(row, 'input');

        cb.type = 'checkbox';
        cb.checked = chosen.has(m.id);

        cb.onchange = () => {
            cb.checked
                ? chosen.add(m.id)
                : chosen.delete(m.id);

            render();
        };
    }

    // Menampilkan jumlah materi yang dipilih
    message(
        a,
        chosen.size + ' materi dipilih (termasuk folder lain).'
    );


    // -----------------------------------------
    // Panel 02: Pengaturan kuis
    // -----------------------------------------

    label(b, '02. Sesuaikan kuis');

    // Pilihan jumlah soal
    choices(
        b,
        'Jumlah soal',
        [5, 10, 15, 20],
        count,
        v => count = v
    );

    // Pilihan tingkat kesulitan
    choices(
        b,
        'Tingkat kesulitan',
        ['Mudah', 'Sedang', 'Sulit'],
        level,
        v => level = v
    );

    // Pilihan jenis soal
    select(
        b,
        'Jenis soal',
        [
            'Pilihan ganda',
            'Benar atau salah',
            'Campuran'
        ].map(v => [v, v]),
        format,
        v => format = v
    );


    // -----------------------------------------
    // Persetujuan penggunaan AI
    // -----------------------------------------

    const c = add(b, 'label', 'q-consent');
    const cb = add(c, 'input');

    cb.type = 'checkbox';
    cb.checked = consent;

    cb.onchange = () => {
        consent = cb.checked;

        go.disabled =
            !consent ||
            !chosen.size ||
            !loaded[0] ||
            !loaded[1];
    };

    add(
        c,
        'span',
        '',
        'Saya setuju materi yang dipilih dikirim ke Gemini untuk membuat kuis. Jangan gunakan materi rahasia atau data pribadi; layanan gratis dapat menggunakan data untuk peningkatan produk sesuai ketentuannya.'
    );


    // -----------------------------------------
    // Tombol Generate Quiz
    // -----------------------------------------

    const go = button(
        b,
        '✦  Generate Quiz',
        start,
        'q-primary'
    );

    // Tombol hanya aktif apabila syarat terpenuhi
    go.disabled =
        !consent ||
        !chosen.size ||
        !loaded[0] ||
        !loaded[1];

    message(b, error, 'q-error');


    // -----------------------------------------
    // Riwayat kuis pengguna
    // -----------------------------------------

    const h = panel();

    label(h, 'Riwayat kuis');

    if (!loaded[2]) {
        message(h, 'Memuat riwayat…');
    } else if (!history.length) {
        message(
            h,
            'Belum ada kuis yang diselesaikan.'
        );
    }

    // Menampilkan seluruh riwayat kuis
    for (const item of history) {
        const row = add(h, 'div', 'q-history');
        const t = add(row, 'div');

        add(t, 'strong', '', item.title || 'Kuis');

        add(
            t,
            'small',
            '',
            `${item.level || ''} · ${item.correct}/${item.total} benar`
        );

        add(
            row,
            'span',
            'q-score',
            `${item.score}%`
        );

        // Membuka kembali pembahasan kuis sebelumnya
        if (
            Array.isArray(item.questions) &&
            Array.isArray(item.answers)
        ) {
            button(row, 'Pembahasan', () => {
                quiz = item;
                answers = item.answers;

                mode = 'result';
                saved = true;
                error = '';

                render();
            });
        }
    }
}


// =========================================
// 5. GENERATE KUIS MENGGUNAKAN AI
// =========================================

async function start() {

    // Validasi kondisi sebelum membuat kuis
    if (
        mode !== 'setup' ||
        !consent ||
        !uid
    ) {
        return;
    }

    // Mengambil materi yang dipilih pengguna
    const sources = materials.filter(
        m => chosen.has(m.id)
    );

    if (!sources.length) {
        return;
    }

    const u = uid;
    const v = ++epoch;

    // Mengubah tampilan menjadi loading
    mode = 'generating';
    error = '';
    status = 'Menyiapkan materi…';

    render();

    try {

        // Mengirim materi dan pengaturan ke quiz-ai.js
        const q = await generateQuiz(
            sources,
            { count, level, format },
            u,
            s => {
                if (v === epoch) {
                    status = s;
                    render();
                }
            }
        );

        // Memastikan sesi dan pengguna masih sama
        if (v !== epoch || uid !== u) {
            return;
        }

        // Menyimpan hasil kuis dari AI
        quiz = {
            ...q,
            level,
            format,
            sourceIds: sources.map(m => m.id),
            sourceNames: sources.map(m => m.name)
        };

        // Menyiapkan jawaban awal
        answers = Array(q.questions.length).fill(-1);

        index = 0;

        // Membuat referensi dokumen kuis di Firestore
        attemptRef = doc(
            collection(db, 'users', u, 'quizzes')
        );

        saved = false;
        mode = 'session';

        render();

    } catch (e) {

        // Menangani kegagalan generate kuis
        if (v !== epoch) {
            return;
        }

        mode = 'setup';

        error =
            e.message ||
            'Gagal membuat kuis.';

        render();
    }
}


// =========================================
// 6. SESI PENGERJAAN KUIS
// =========================================

function session() {

    const p = panel();

    // Mengambil soal yang sedang ditampilkan
    const q = quiz.questions[index];

    // Menghitung jumlah soal yang sudah dijawab
    const n = answers.filter(a => a >= 0).length;

    message(
        p,
        `Soal ${index + 1} dari ${answers.length} · ${n} dijawab`
    );


    // -----------------------------------------
    // Progress bar pengerjaan kuis
    // -----------------------------------------

    const progress = add(
        p,
        'div',
        'q-progress'
    );

    add(progress, 'div').style.width =
        (100 * n / answers.length) + '%';


    // -----------------------------------------
    // Menampilkan pertanyaan dan pilihan jawaban
    // -----------------------------------------

    add(
        p,
        'h2',
        'q-question',
        q.question
    );

    for (const [i, o] of q.options.entries()) {

        const b = button(
            p,
            `${String.fromCharCode(65 + i)}.  ${o}`,
            () => {
                answers[index] = i;
                render();
            },
            'q-option'
        );

        b.setAttribute(
            'aria-pressed',
            String(answers[index] === i)
        );
    }


    // -----------------------------------------
    // Navigasi nomor soal
    // -----------------------------------------

    const nav = add(
        p,
        'div',
        'q-number-grid'
    );

    for (let i = 0; i < answers.length; i++) {

        const b = button(
            nav,
            String(i + 1),
            () => {
                index = i;
                render();
            },
            'q-number'
        );

        b.dataset.done = String(answers[i] >= 0);

        b.setAttribute(
            'aria-current',
            String(i === index)
        );
    }


    // -----------------------------------------
    // Tombol navigasi kuis
    // -----------------------------------------

    const row = add(p, 'div', 'q-actions');

    button(row, 'Sebelumnya', () => {
        index--;
        render();
    }).disabled = index === 0;

    button(row, 'Berikutnya', () => {
        index++;
        render();
    }).disabled = index === answers.length - 1;


    // -----------------------------------------
    // Menyelesaikan dan menyimpan hasil kuis
    // -----------------------------------------

    button(
        row,
        'Selesaikan kuis',
        () => {
            if (
                n !== answers.length &&
                !confirm(
                    'Ada soal yang belum dijawab. Selesaikan kuis?'
                )
            ) {
                return;
            }

            mode = 'result';

            render();
            persist();
        },
        'q-primary'
    );

    // Membatalkan sesi kuis
    button(p, 'Batalkan kuis', () => {
        if (
            confirm(
                'Keluar dari sesi kuis? Jawaban belum disimpan.'
            )
        ) {
            reset();
        }
    });
}


// =========================================
// 7. PERHITUNGAN SKOR KUIS
// =========================================

function metrics() {

    // Mencocokkan jawaban dengan kunci jawaban
    const correct = quiz.questions.filter(
        (q, i) => q.correctIndex === answers[i]
    ).length;

    // Mengembalikan statistik hasil kuis
    return {
        correct,
        total: answers.length,
        score: Math.round(
            correct / answers.length * 100
        )
    };
}


// =========================================
// 8. PENYIMPANAN HASIL KE FIRESTORE
// =========================================

async function persist() {

    // Mencegah penyimpanan ganda
    if (
        saving ||
        saved ||
        !uid ||
        !attemptRef
    ) {
        return;
    }

    const v = epoch;
    const u = uid;

    saving = true;
    error = '';

    render();

    try {

        // Menyimpan soal, jawaban, skor, dan waktu
        await setDoc(attemptRef, {
            ...quiz,
            ...metrics(),
            answers: [...answers],
            createdAt: Date.now(),
            completedAt: serverTimestamp()
        });

        if (v === epoch && u === uid) {
            saved = true;
        }

    } catch (e) {

        // Menampilkan pesan jika penyimpanan gagal
        if (v === epoch) {
            error =
                'Hasil belum tersimpan. Coba simpan lagi.';
        }

    } finally {

        if (v === epoch) {
            saving = false;
            render();
        }
    }
}


// =========================================
// 9. HALAMAN HASIL KUIS
// =========================================

function result() {

    const p = panel();
    const m = metrics();

    p.classList.add('q-results');


    // -----------------------------------------
    // Header hasil kuis
    // -----------------------------------------

    const head = add(
        p,
        'div',
        'q-result-head'
    );

    const intro = add(
        head,
        'div',
        'q-result-intro'
    );

    add(
        intro,
        'span',
        'q-kicker',
        'HASIL KUIS'
    );

    add(
        intro,
        'h2',
        'q-result-title',
        quiz.title
    );

    const actions = add(
        head,
        'div',
        'q-result-actions'
    );

    // Tombol untuk kembali membuat kuis
    button(
        actions,
        '+ Buat kuis baru',
        () => {
            if (
                !saved &&
                !confirm('Hasil belum tersimpan. Keluar?')
            ) {
                return;
            }

            reset();

            window.scrollTo({
                top: 0,
                behavior: 'smooth'
            });
        },
        'q-primary'
    ).disabled = saving;


    // -----------------------------------------
    // Menghitung jawaban salah dan terlewat
    // -----------------------------------------

    const unanswered = answers.filter(
        a => !Number.isInteger(a) || a < 0
    ).length;

    const wrong =
        m.total - m.correct - unanswered;


    // -----------------------------------------
    // Ringkasan skor akhir
    // -----------------------------------------

    const summary = add(
        p,
        'div',
        'q-result-summary'
    );

    const score = add(
        summary,
        'div',
        'q-result-score'
    );

    const ring = add(
        score,
        'div',
        'q-score-ring'
    );

    ring.style.setProperty(
        '--score',
        String(m.score) + '%'
    );

    add(
        ring,
        'strong',
        '',
        m.score + '%'
    );

    add(
        score,
        'div',
        'q-score-caption',
        'Skor akhir'
    );


    // -----------------------------------------
    // Statistik benar, salah, dan terlewat
    // -----------------------------------------

    const stats = add(
        summary,
        'div',
        'q-result-stats'
    );

    for (
        const [number, name, cls, symbol] of [
            [m.correct, 'Benar', 'is-correct', '✓'],
            [wrong, 'Salah', 'is-wrong', '×'],
            [unanswered, 'Terlewat', 'is-skipped', '–']
        ]
    ) {

        const card = add(
            stats,
            'div',
            'q-stat ' + cls
        );

        add(
            card,
            'span',
            'q-stat-symbol',
            symbol
        );

        add(
            card,
            'strong',
            '',
            String(number)
        );

        add(
            card,
            'span',
            'q-stat-name',
            name
        );
    }


    // -----------------------------------------
    // Status penyimpanan hasil
    // -----------------------------------------

    message(
        p,
        `${m.correct} dari ${m.total} soal benar · ${
            saved
                ? 'Tersimpan'
                : saving
                    ? 'Menyimpan…'
                    : 'Belum tersimpan'
        }`
    );

    message(p, error, 'q-error');

    // Menyediakan tombol simpan ulang jika gagal
    if (!saved && !saving) {
        button(
            p,
            'Simpan ulang hasil',
            persist,
            'q-secondary'
        );
    }


    // -----------------------------------------
    // Pembahasan jawaban kuis
    // -----------------------------------------

    const reviewHead = add(
        p,
        'div',
        'q-review-heading'
    );

    add(
        reviewHead,
        'h3',
        '',
        'Pembahasan jawaban'
    );

    add(
        reviewHead,
        'p',
        'q-hint',
        'Pelajari kembali setiap jawaban dan alasannya.'
    );

    const list = add(
        p,
        'div',
        'q-review-list'
    );


    // Menampilkan pembahasan setiap soal
    for (const [i, q] of quiz.questions.entries()) {

        const skipped =
            !Number.isInteger(answers[i]) ||
            answers[i] < 0;

        const correct =
            answers[i] === q.correctIndex;

        // Menentukan status jawaban
        const state = correct
            ? 'is-correct'
            : skipped
                ? 'is-skipped'
                : 'is-wrong';


        // Membuat kartu pembahasan
        const r = add(
            list,
            'article',
            'q-review-card ' + state
        );

        const top = add(
            r,
            'div',
            'q-review-top'
        );

        add(
            top,
            'span',
            'q-review-number',
            String(i + 1).padStart(2, '0')
        );

        add(
            top,
            'span',
            'q-review-badge',
            correct
                ? '✓ Benar'
                : skipped
                    ? '– Tidak dijawab'
                    : '× Salah'
        );

        // Menampilkan pertanyaan
        add(
            r,
            'h4',
            'q-review-question',
            q.question
        );


        // Menampilkan jawaban pengguna
        const own = add(
            r,
            'div',
            'q-answer ' + state
        );

        add(
            own,
            'span',
            'q-answer-label',
            'Jawabanmu'
        );

        add(
            own,
            'p',
            '',
            q.options[answers[i]] || 'Tidak dijawab'
        );


        // Menampilkan kunci jawaban jika salah
        if (!correct) {

            const right = add(
                r,
                'div',
                'q-answer is-correct'
            );

            add(
                right,
                'span',
                'q-answer-label',
                '✓ Jawaban yang benar'
            );

            add(
                right,
                'p',
                '',
                q.options[q.correctIndex]
            );
        }


        // Menampilkan penjelasan dari AI
        const explanation = add(
            r,
            'div',
            'q-explanation'
        );

        add(
            explanation,
            'strong',
            '',
            'Pembahasan'
        );

        add(
            explanation,
            'p',
            '',
            q.explanation
        );
    }
}


// =========================================
// 10. AUTENTIKASI DAN SINKRONISASI FIRESTORE
// =========================================

// Memantau perubahan status login pengguna
onAuthStateChanged(auth, user => {

    epoch++;

    // Menghentikan listener pengguna sebelumnya
    unsub.forEach(f => f());
    unsub = [];

    // Mengambil ID pengguna aktif
    uid = user?.uid || null;

    // Mengosongkan data pengguna sebelumnya
    folders = [];
    materials = [];
    history = [];

    loaded = [false, false, false];

    chosen = new Set();
    folder = 'all';
    consent = false;

    reset();

    if (!uid) {
        return;
    }

    const u = uid;


    // Mengambil data folder, materi, dan kuis
    for (
        const [i, name] of [
            'folders',
            'materials',
            'quizzes'
        ].entries()
    ) {

        // Listener realtime dari Cloud Firestore
        unsub.push(
            onSnapshot(

                collection(db, 'users', u, name),

                snap => {

                    if (uid !== u) {
                        return;
                    }

                    // Mengubah dokumen menjadi array data
                    const data = snap.docs.map(d => ({
                        ...d.data(),
                        id: d.id
                    }));

                    loaded[i] = true;


                    // ---------------------------------
                    // Sinkronisasi data folder
                    // ---------------------------------

                    if (i === 0) {

                        folders = data;

                        if (
                            folder !== 'all' &&
                            !folders.some(f => f.id === folder)
                        ) {
                            folder = 'all';
                        }
                    }


                    // ---------------------------------
                    // Sinkronisasi data materi
                    // ---------------------------------

                    if (i === 1) {

                        materials = data.filter(
                            m => [
                                'text',
                                'pdf',
                                'image'
                            ].includes(m.type)
                        );

                        // Memastikan materi terpilih masih ada
                        chosen = new Set(
                            [...chosen].filter(
                                id => materials.some(
                                    m => m.id === id
                                )
                            )
                        );
                    }


                    // ---------------------------------
                    // Sinkronisasi riwayat kuis
                    // ---------------------------------

                    if (i === 2) {

                        // Mengurutkan kuis dari yang terbaru
                        history = data.sort(
                            (a, b) =>
                                (b.createdAt || 0) -
                                (a.createdAt || 0)
                        );

                        // Memperbarui jumlah kuis di Dashboard
                        document
                            .getElementById('totalQuizzes')
                            .textContent =
                                String(history.length);
                    }


                    // Memperbarui tampilan halaman
                    if (mode === 'setup') {
                        render();
                    }
                },

                // Menangani kegagalan membaca Firestore
                () => {

                    if (uid === u) {

                        error =
                            'Gagal membaca ' +
                            name +
                            '. Periksa Firestore Rules.';

                        if (mode === 'setup') {
                            render();
                        }
                    }
                }
            )
        );
    }
});


// =========================================
// 11. MENJALANKAN TAMPILAN AWAL
// =========================================

render();
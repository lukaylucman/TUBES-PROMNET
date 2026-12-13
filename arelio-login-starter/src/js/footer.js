
/* ========================================
   DEVELOPER CONTACT INFORMATION
======================================== */

const contact = {
    location: 'Bandung, Jawa Barat, Indonesia',
    github: 'https://github.com/lukaylucman',
    email: 'luckylukmanulhakim04@gmail.com',
    whatsapp: '62859110122200'
};


/* ========================================
   PAGE ELEMENTS
======================================== */

const main = document.querySelector('.dashboard-main');
const login = document.querySelector('.login-shell');


/* ========================================
   DOM HELPER FUNCTIONS
======================================== */

const node = (parent, tag, cls, text) => {
    const e = document.createElement(tag);

    if (cls) e.className = cls;
    if (text) e.textContent = text;

    parent.append(e);

    return e;
};

const ico = (parent, name) => {
    const i = node(parent, 'i');

    i.dataset.lucide = name;
    i.setAttribute('aria-hidden', 'true');

    return i;
};


/* ========================================
   LINK & BUTTON COMPONENTS
======================================== */

function link(parent, label, url, icon) {
    const a = node(parent, 'a', 'af-link');

    a.href = url;

    if (url.startsWith('https:')) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
    }

    if (icon) ico(a, icon);

    node(a, 'span', '', label);

    return a;
}

function button(parent, label, action, icon) {
    const b = node(parent, 'button', 'af-link');

    b.type = 'button';

    if (icon) ico(b, icon);

    node(b, 'span', '', label);

    b.addEventListener('click', action);

    return b;
}


/* ========================================
   ARELIO INFORMATION
======================================== */

const info = {
    'Tentang Arelio': [
        'Arelio adalah ruang belajar personal untuk mengatur materi, berlatih melalui kuis, menjadwalkan belajar, dan memantau perkembangan belajar.',

        'Dikembangkan sebagai proyek pembelajaran oleh Lucky Luqmanul Hakim.'
    ],

    'Penyimpanan & privasi': [
        'Folder, catatan, profil, jadwal, dan hasil kuis disimpan di Firestore. File PDF dan gambar disimpan di Google Drive yang kamu hubungkan.',

        'Materi yang dipilih untuk kuis AI dikirim ke Gemini setelah persetujuan pengguna. Hindari mengirim data pribadi atau rahasia.',

        'Kamu dapat mengelola koneksi Drive melalui Settings atau pengaturan akun Google. Informasi ini merupakan ringkasan fitur, bukan kebijakan privasi lengkap.'
    ],

    'Bantuan': [
        'Untuk kendala penggunaan Arelio, hubungi pengembang melalui email atau WhatsApp. Jangan sertakan password, token akses, atau data pribadi saat melaporkan kendala.'
    ]
};


/* ========================================
   CONTACT LINKS
======================================== */

const emailUrl = 'mailto:' + contact.email;
const whatsappUrl = 'https://wa.me/' + contact.whatsapp;

function contactLinks(parent) {
    link(parent, 'WhatsApp', whatsappUrl, 'message-circle');
    link(parent, 'Email', emailUrl, 'mail');
}


/* ========================================
   COFFEE SUPPORT DIALOG
======================================== */

function showCoffee() {
    const d = node(
        document.body,
        'dialog',
        'af-dialog af-coffee-dialog'
    );


    /* Dialog Header */

    const h = node(d, 'div', 'af-dialog-head');

    node(h, 'h2', '', 'Traktir kopi');

    button(h, 'Tutup', () => d.close(), 'x')
        .classList.add('af-close');


    /* Coffee Icon */

    const emblem = node(d, 'div', 'af-coffee-emblem');

    ico(emblem, 'coffee');

    node(
        d,
        'p',
        'af-coffee-copy',
        'Kalau Arelio membantu perjalanan belajarmu, kamu boleh mendukung pengembangannya dengan traktiran kopi. Berapa pun nominalnya, dukunganmu sangat berarti.'
    );


    /* QRIS Image */

    const frame = node(d, 'div', 'af-qr-frame');

    const img = node(frame, 'img', 'af-qr');

    img.alt = 'Kode QRIS dukungan untuk pengembang Arelio';

    const fallback = node(
        frame,
        'p',
        'af-qr-missing',
        'QRIS belum tersedia.'
    );

    fallback.hidden = true;


    /* QRIS Error Handler */

    img.addEventListener('error', () => {
        img.hidden = true;
        fallback.hidden = false;
    });

    img.src = '/assets/qris-lucky.png';


    /* Payment Information */

    node(
        d,
        'p',
        'af-coffee-note',
        'Pindai QRIS melalui aplikasi pembayaran pilihanmu dan periksa nama penerima sebelum membayar. Dukungan bersifat sukarela; semua fitur tetap dapat digunakan tanpa donasi.'
    );


    /* Show Dialog */

    d.addEventListener(
        'close',
        () => d.remove(),
        { once: true }
    );

    d.showModal();

    window.lucide?.createIcons();
}


/* ========================================
   INFORMATION DIALOG
======================================== */

function showInfo(title) {
    const d = node(document.body, 'dialog', 'af-dialog');

    const h = node(d, 'div', 'af-dialog-head');

    node(h, 'h2', '', title);

    const close = button(
        h,
        'Tutup',
        () => d.close(),
        'x'
    );

    close.classList.add('af-close');


    /* Information Content */

    for (const p of info[title]) {
        node(d, 'p', '', p);
    }


    /* Google Account Permissions */

    if (title === 'Penyimpanan & privasi') {
        link(
            d,
            'Kelola izin akun Google',
            'https://myaccount.google.com/connections',
            'shield-check'
        );
    }


    /* Help Contact Actions */

    if (title === 'Bantuan') {
        const actions = node(d, 'div', 'af-help-actions');

        contactLinks(actions);
    }


    /* Show Dialog */

    d.addEventListener(
        'close',
        () => d.remove(),
        { once: true }
    );

    d.showModal();

    window.lucide?.createIcons();
}


/* ========================================
   BUILD SHARED FOOTER
======================================== */

if (
    (main || login) &&
    !document.querySelector('.arelio-footer')
) {

    const f = document.createElement('footer');

    f.className = 'arelio-footer' + (main ? '' : ' af-public');

    f.setAttribute('aria-label', 'Informasi Arelio');


    /* Footer Placement */

    if (main) {
        main.append(f);
    } else {
        login.after(f);
    }


    /* ====================================
       FOOTER BRAND & IDENTITY
    ==================================== */

    const grid = node(f, 'div', 'af-grid');

    const brand = node(grid, 'div', 'af-brand');

    const identity = node(brand, 'div', 'af-identity');


    /* Arelio Icon */

    const mark = node(identity, 'img', 'af-mark');

    mark.src = '/assets/icon-arelio.png';
    mark.alt = '';
    mark.loading = 'lazy';


    /* Arelio Logo */

    const img = node(identity, 'img', 'af-logo');

    img.src = '/assets/arelio.png';
    img.alt = 'Arelio';
    img.loading = 'lazy';


    /* Brand Description */

    node(
        brand,
        'p',
        'af-tagline',
        'Your personal learning space.'
    );

    node(
        brand,
        'p',
        'af-description',
        'Kelola materi, susun jadwal, dan latih pemahaman dalam satu ruang belajar personal.'
    );


    /* ====================================
       FOOTER NAVIGATION
    ==================================== */

    const explore = node(grid, 'div', 'af-col');

    node(explore, 'h3', '', 'Jelajahi');


    /* Dashboard Navigation */

    if (main) {

        for (const [page, label] of [
            ['Dashboard', 'Dashboard'],
            ['My Materials', 'Materi saya'],
            ['Quiz', 'Quiz Studio'],
            ['Study Planner', 'Study Planner'],
            ['My Progress', 'My Progress'],
            ['Achievements', 'Achievements']
        ]) {

            button(explore, label, () => {
                document.querySelector(
                    `.nav-item[data-page="${page}"]`
                )?.click();

                window.scrollTo({
                    top: 0,
                    behavior: 'smooth'
                });
            });
        }

    } else {

        /* Public Page Navigation */

        button(
            explore,
            'Tentang Arelio',
            () => showInfo('Tentang Arelio')
        );

        link(explore, 'Masuk ke Arelio', '/');
    }


    /* ====================================
       INFORMATION & SUPPORT
    ==================================== */

    const support = node(grid, 'div', 'af-col');

    node(support, 'h3', '', 'Informasi');


    /* Account Settings */

    if (main) {
        button(support, 'Pengaturan akun', () => {
            document.querySelector(
                '.nav-item[data-page="Settings"]'
            )?.click();

            window.scrollTo({
                top: 0,
                behavior: 'smooth'
            });
        });
    }


    /* Information Links */

    for (const t of Object.keys(info)) {
        if (t === 'Penyimpanan & privasi') {
            link(support, 'Kebijakan Privasi', '/privacy');
        } else {
            button(support, t, () => showInfo(t));
        }
    }

    link(support, 'Ketentuan Layanan', '/terms');


    /* ====================================
       DEVELOPER CONTACT
    ==================================== */

    const c = node(grid, 'div', 'af-col');

    node(c, 'h3', '', 'Kontak');


    /* Location */

    const loc = node(c, 'p', 'af-location');

    ico(loc, 'map-pin');

    node(loc, 'span', '', contact.location);


    /* GitHub */

    link(
        c,
        'GitHub pengembang',
        contact.github,
        'github'
    );


    /* WhatsApp & Email */

    contactLinks(c);


    /* Coffee Support Button */

    const coffee = button(
        c,
        'Traktir kopi',
        showCoffee,
        'coffee'
    );

    coffee.classList.add('af-coffee-button');


    /* ====================================
       COPYRIGHT & DEVELOPER CREDIT
    ==================================== */

    const bottom = node(f, 'div', 'af-bottom');

    node(
        bottom,
        'span',
        '',
        `© ${new Date().getFullYear()} Arelio. All rights reserved.`
    );

    const credit = node(bottom, 'span', 'af-credit');

    node(
        credit,
        'span',
        '',
        'Dikembangkan oleh Lucky Luqmanul Hakim'
    );


    /* Initialize Lucide Icons */

    window.lucide?.createIcons();
}


/* ========================================
   IMPORT MODULES
======================================== */

import { auth, db } from './firebase.js';

import {
    onAuthStateChanged,
    sendPasswordResetEmail
} from 'firebase/auth';

import {
    doc,
    onSnapshot,
    setDoc,
    serverTimestamp
} from 'firebase/firestore';


/* ========================================
   DOM HELPER FUNCTIONS
======================================== */

const $ = id => document.getElementById(id);
const root = $('profilePage');

const el = (p, t, c = '', s = '') => {
    const x = document.createElement(t);

    x.className = c;
    x.textContent = s;

    p.append(x);

    return x;
};

const button = (p, s, fn, c = 'pf-button') => {
    const b = el(p, 'button', c, s);

    b.type = 'button';
    b.onclick = fn;

    return b;
};

const icon = (p, n) => {
    const i = el(p, 'i');

    i.dataset.lucide = n;

    return i;
};


/* ========================================
   PROFILE STATE
======================================== */

let user = null;
let profile = {};
let off = null;
let version = 0;
let ready = false;
let error = '';
let editing = false;
let busy = false;
let draftPhoto = null;
let notice = '';

const icons = () => window.lucide?.createIcons();


/* ========================================
   AVATAR CONFIGURATION
======================================== */

const initial = () => (
    (
        profile.nickname ||
        user?.displayName ||
        user?.email ||
        'L'
    ).trim()[0] || 'L'
).toUpperCase();

const presetIds = Array.from(
    { length: 10 },
    (_, i) => `avatar-${String(i + 1).padStart(2, '0')}`
);

const presetUrl = id =>
    presetIds.includes(id)
        ? `${import.meta.env.BASE_URL}assets/avatars/${id}.webp`
        : '';


/* ========================================
   GET PROFILE PHOTO
======================================== */

function photo() {
    if (profile.avatarMode === 'preset') {
        return presetUrl(profile.avatarId);
    }

    if (
        profile.avatarMode === 'custom' &&
        typeof profile.avatarData === 'string' &&
        /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(profile.avatarData) &&
        profile.avatarData.length < 150000
    ) {
        return profile.avatarData;
    }

    if (
        profile.avatarMode !== 'initial' &&
        /^https:\/\//.test(user?.photoURL || '')
    ) {
        return user.photoURL;
    }

    return '';
}


/* ========================================
   RENDER PROFILE AVATAR
======================================== */

function avatar(p, url = photo()) {
    p.replaceChildren();

    if (url) {
        const img = el(p, 'img', 'pf-avatar-img');

        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        img.src = url;

        img.onerror = () => {
            if (img.parentNode === p) {
                p.replaceChildren();

                el(p, 'span', '', initial());
            }
        };

    } else {
        el(p, 'span', '', initial());
    }
}


/* ========================================
   SYNC PROFILE WITH DASHBOARD
======================================== */

function sync() {
    if (!user) return;

    const key = `arelio-nickname-${user.uid}`;

    try {
        if (typeof profile.nickname === 'string') {
            if (profile.nickname.trim()) {
                localStorage.setItem(
                    key,
                    profile.nickname.trim()
                );

            } else {
                localStorage.removeItem(key);
            }
        }
    } catch {}

    window.dispatchEvent(
        new Event('nicknameUpdated')
    );

    const name =
        profile.nickname ||
        user.displayName ||
        user.email ||
        'Learner';

    for (const id of [
        'sidebarUserName',
        'moreUserName'
    ]) {
        if ($(id)) {
            $(id).textContent = name;
        }
    }

    document.querySelectorAll(
        '.profile-avatar,.more-avatar'
    ).forEach(p => avatar(p));
}


/* ========================================
   PAGE NAVIGATION
======================================== */

function navigate(page) {
    document.querySelector(
        `.nav-item[data-page="${page}"]`
    )?.click();

    if (page === 'My Profile') {
        document.querySelector(
            '.profile-card[data-page="My Profile"]'
        )?.click();
    }

    window.scrollTo(0, 0);
}


/* ========================================
   PROFILE DETAIL COMPONENT
======================================== */

function field(p, label, value) {
    const row = el(p, 'div', 'pf-detail');

    el(row, 'span', '', label);
    el(row, 'strong', '', value || '—');
}


/* ========================================
   RENDER PROFILE PAGE
======================================== */

function render() {
    root.replaceChildren();

    el(
        root,
        'p',
        'pf-sub',
        'Kelola identitas dan personalisasi ruang belajarmu.'
    );


    /* Loading State */

    if (!user || !ready) {
        el(
            root,
            'div',
            'pf-panel',
            error || 'Memuat profil…'
        );

        return;
    }


    /* Profile Hero */

    const hero = el(
        root,
        'section',
        'pf-panel pf-hero'
    );

    avatar(el(hero, 'div', 'pf-avatar'));

    const info = el(hero, 'div', 'pf-hero-info');

    el(
        info,
        'span',
        'pf-kicker',
        'YOUR LEARNING SPACE'
    );

    el(
        info,
        'h2',
        '',
        profile.nickname ||
        user.displayName ||
        user.email ||
        'Learner'
    );

    el(info, 'p', '', user.email || '');


    /* Edit Profile Button */

    button(
        hero,
        'Edit profil',
        () => {
            editing = true;
            draftPhoto = null;
            notice = '';

            render();

            const card = root.querySelector(
                '.pf-editor'
            );

            card?.scrollIntoView({
                behavior: 'smooth',
                block: 'nearest'
            });

            card?.querySelector('input')?.focus({
                preventScroll: true
            });
        },
        'pf-primary'
    ).disabled = editing;

    if (editing) {
        editor(root);
    }


    /* Account Information */

    const grid = el(root, 'div', 'pf-grid');

    const account = el(
        grid,
        'section',
        'pf-panel'
    );

    el(account, 'h2', '', 'Informasi akun');

    field(account, 'Nama akun', user.displayName);

    field(account, 'Email', user.email);

    field(
        account,
        'Metode masuk',
        user.providerData.map(p =>
            p.providerId === 'google.com'
                ? 'Google'
                : p.providerId === 'password'
                    ? 'Email & password'
                    : p.providerId
        ).join(', ')
    );

    field(
        account,
        'Verifikasi email',
        user.emailVerified
            ? 'Terverifikasi'
            : 'Belum terverifikasi'
    );


    /* Profile Personalization */

    const prefs = el(grid, 'section', 'pf-panel');

    el(prefs, 'h2', '', 'Personalisasi');

    field(
        prefs,
        'Nama panggilan',
        profile.nickname || 'Mengikuti nama akun'
    );

    el(
        prefs,
        'p',
        'pf-muted',
        'Nama panggilan digunakan pada sapaan dashboard dan sidebar.'
    );

    button(
        prefs,
        'Pengaturan layanan',
        () => navigate('Settings')
    );

    if (notice) {
        el(root, 'p', 'pf-status', notice);
    }

    icons();
}


/* ========================================
   PROFILE EDITOR
======================================== */

function editor(p) {
    const card = el(
        p,
        'section',
        'pf-panel pf-editor'
    );

    el(card, 'h2', '', 'Edit profil');

    const f = el(card, 'form', 'pf-form');


    /* Nickname Input */

    const label = el(
        f,
        'label',
        'pf-label',
        'Nama panggilan'
    );

    const name = el(label, 'input');

    name.value = profile.nickname || '';
    name.maxLength = 40;
    name.placeholder = 'Contoh: Lucky';


    /* Avatar Preview */

    const av = el(f, 'div', 'pf-edit-avatar');

    const preview = el(av, 'div', 'pf-avatar');

    avatar(preview, photo());

    const controls = el(
        av,
        'div',
        'pf-photo-controls'
    );


    /* Upload Profile Photo */

    const upload = el(
        controls,
        'label',
        'pf-upload',
        ''
    );

    icon(upload, 'upload');

    el(upload, 'span', '', 'Pilih foto baru');

    const file = el(upload, 'input');

    file.type = 'file';
    file.accept = 'image/jpeg,image/png,image/webp';

    file.setAttribute(
        'aria-label',
        'Pilih foto profil'
    );


    /* Form Status & Actions */

    const msg = el(f, 'p', 'pf-status');

    let processing = false;

    const save = el(
        f,
        'button',
        'pf-primary',
        'Simpan perubahan'
    );

    save.type = 'submit';

    const cancel = button(f, 'Batal', () => {
        editing = false;
        draftPhoto = null;

        render();
    });


    /* Use Google Account Photo */

    const reset = button(
        controls,
        'Gunakan foto akun',
        () => {
            draftPhoto = {
                avatarMode: 'account',
                avatarData: ''
            };

            file.value = '';

            avatar(preview, user.photoURL || '');
        }
    );


    /* Use Initial Avatar */

    const initials = button(
        controls,
        'Gunakan inisial',
        () => {
            draftPhoto = {
                avatarMode: 'initial',
                avatarData: ''
            };

            file.value = '';

            avatar(preview, '');
        }
    );


    /* ====================================
       PRESET AVATAR GALLERY
    ==================================== */

    const gallery = el(f, 'div', 'pf-presets');

    el(gallery, 'h3', '', 'Pilih avatar');

    el(
        gallery,
        'p',
        'pf-muted',
        'Pilih karakter favoritmu atau gunakan foto pribadi.'
    );

    const grid = el(
        gallery,
        'div',
        'pf-preset-grid'
    );

    const picks = [];


    /* Mark Selected Avatar */

    function mark() {
        const id = draftPhoto
            ? draftPhoto.avatarId
            : profile.avatarMode === 'preset'
                ? profile.avatarId
                : null;

        picks.forEach((b, i) =>
            b.setAttribute(
                'aria-pressed',
                String(presetIds[i] === id)
            )
        );
    }


    /* Generate Preset Avatar Buttons */

    for (const [i, id] of presetIds.entries()) {
        const b = button(
            grid,
            '',
            () => {
                if (processing || busy) return;

                draftPhoto = {
                    avatarMode: 'preset',
                    avatarId: id,
                    avatarData: ''
                };

                file.value = '';

                avatar(preview, presetUrl(id));

                mark();

                msg.textContent = 'Avatar siap disimpan.';
            },
            'pf-preset'
        );

        b.setAttribute(
            'aria-label',
            `Pilih avatar ${i + 1}`
        );

        const img = el(b, 'img');

        img.src = presetUrl(id);
        img.alt = `Avatar ${i + 1}`;

        picks.push(b);
    }

    mark();

    f.insertBefore(gallery, msg);


    /* Reset Avatar Selection */

    const resetFn = reset.onclick;

    reset.onclick = () => {
        if (processing || busy) return;

        resetFn();

        mark();
    };

    const initialFn = initials.onclick;

    initials.onclick = () => {
        if (processing || busy) return;

        initialFn();

        mark();
    };


    /* ====================================
       PROFILE PHOTO PROCESSING
    ==================================== */

    file.onchange = async () => {
        const selected = file.files[0];

        if (!selected) return;

        const v = version;

        processing = true;
        save.disabled = true;

        msg.textContent = 'Menyiapkan foto…';

        let url;

        try {

            /* Validate Image File */

            if (
                ![
                    'image/jpeg',
                    'image/png',
                    'image/webp'
                ].includes(selected.type) ||
                selected.size > 10 * 1024 * 1024
            ) {
                throw Error(
                    'Pilih JPG, PNG, atau WebP maksimal 10 MB.'
                );
            }


            /* Decode Image */

            url = URL.createObjectURL(selected);

            const img = new Image();

            img.src = url;

            await img.decode();

            if (
                v !== version ||
                !editing ||
                !card.isConnected
            ) {
                return;
            }


            /* Create Image Canvas */

            const canvas = document.createElement(
                'canvas'
            );

            canvas.width = 256;
            canvas.height = 256;

            const ctx = canvas.getContext('2d');

            ctx.fillStyle = '#fff8ed';

            ctx.fillRect(0, 0, 256, 256);


            /* Crop Image Into Square */

            const side = Math.min(
                img.width,
                img.height
            );

            ctx.drawImage(
                img,
                (img.width - side) / 2,
                (img.height - side) / 2,
                side,
                side,
                0,
                0,
                256,
                256
            );


            /* Compress Image */

            const data = canvas.toDataURL(
                'image/jpeg',
                .78
            );

            if (data.length >= 150000) {
                throw Error(
                    'Foto terlalu besar setelah kompresi.'
                );
            }


            /* Update Avatar Preview */

            draftPhoto = {
                avatarMode: 'custom',
                avatarData: data
            };

            avatar(preview, data);

            mark();

            msg.textContent = 'Foto siap disimpan.';

        } catch (e) {
            if (card.isConnected) {
                msg.textContent =
                    e.message || 'Foto tidak bisa dibuka.';
            }

        } finally {
            if (url) {
                URL.revokeObjectURL(url);
            }

            processing = false;

            if (card.isConnected) {
                save.disabled = false;
            }
        }
    };


    /* ====================================
       SAVE PROFILE TO FIRESTORE
    ==================================== */

    f.onsubmit = async e => {
        e.preventDefault();

        if (busy || processing || !user) return;

        const v = version;
        const u = user.uid;

        busy = true;

        for (const x of [
            save,
            cancel,
            name,
            file,
            reset,
            initials,
            ...picks
        ]) {
            x.disabled = true;
        }

        msg.textContent = 'Menyimpan…';

        try {
            await setDoc(
                doc(db, 'users', u),
                {
                    nickname: name.value.trim(),
                    ...(draftPhoto || {}),
                    profileUpdatedAt: serverTimestamp()
                },
                {
                    merge: true
                }
            );

            if (v !== version) return;

            editing = false;
            draftPhoto = null;

            notice = 'Profil berhasil disimpan.';

            render();

        } catch (e) {
            if (v === version) {
                msg.textContent =
                    'Profil gagal disimpan. Coba lagi.';

                for (const x of [
                    save,
                    cancel,
                    name,
                    file,
                    reset,
                    initials,
                    ...picks
                ]) {
                    x.disabled = false;
                }
            }

        } finally {
            if (v === version) {
                busy = false;
            }
        }
    };
}


/* ========================================
   ACCOUNT SETTINGS
======================================== */

function settings() {
    const p = $('profileSettingsExtras');

    p.replaceChildren();


    /* Account & Security */

    const a = el(p, 'section', 'pf-panel');

    el(a, 'h2', '', 'Akun & keamanan');

    el(
        a,
        'p',
        'pf-muted',
        'Kelola profil dan akses masuk ke Arelio.'
    );

    button(
        a,
        'Edit profil',
        () => navigate('My Profile')
    );


    /* ====================================
       PASSWORD RESET
    ==================================== */

    if (
        user?.providerData.some(
            x => x.providerId === 'password'
        ) &&
        user.email
    ) {
        const msg = el(a, 'p', 'pf-status');

        const reset = button(
            a,
            'Kirim email reset password',
            async () => {
                reset.disabled = true;

                try {
                    await sendPasswordResetEmail(
                        auth,
                        user.email
                    );

                    msg.textContent =
                        'Email reset password telah dikirim.';

                } catch (e) {
                    msg.textContent =
                        'Email gagal dikirim. Coba lagi.';

                } finally {
                    reset.disabled = false;
                }
            }
        );
    }


    /* ====================================
       STORAGE & PRIVACY
    ==================================== */

    const b = el(p, 'section', 'pf-panel');

    el(b, 'h2', '', 'Penyimpanan & privasi');

    el(
        b,
        'p',
        'pf-muted',
        'PDF dan gambar disimpan di Google Drive yang kamu hubungkan. Catatan, profil, agenda, kuis dan progres tersimpan di Firestore. Materi terpilih dikirim ke Gemini saat kamu menyetujui pembuatan kuis. Jangan kirim data rahasia.'
    );

    const link = el(
        b,
        'a',
        'pf-link',
        'Kelola izin akun Google'
    );

    link.href = 'https://myaccount.google.com/connections';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
}


/* ========================================
   FIREBASE AUTHENTICATION LISTENER
======================================== */

onAuthStateChanged(auth, u => {
    version++;

    off?.();

    off = null;


    /* Reset Profile State */

    user = u;
    profile = {};

    ready = false;
    error = '';
    notice = '';

    editing = false;
    busy = false;
    draftPhoto = null;


    /* Reset Avatar Elements */

    document.querySelectorAll(
        '.profile-avatar,.more-avatar'
    ).forEach(p => p.replaceChildren());

    if (u) {
        sync();
    }

    render();

    settings();

    if (!u) return;

    const v = version;


    /* ====================================
       REALTIME FIRESTORE PROFILE LISTENER
    ==================================== */

    off = onSnapshot(
        doc(db, 'users', u.uid),

        snap => {
            if (v !== version) return;

            profile = snap.data() || {};

            ready = true;
            error = '';

            sync();

            if (!editing) {
                render();
            }
        },


        /* Firestore Error Handler */

        () => {
            if (v !== version) return;

            ready = false;

            error = 'Profil belum dapat dibaca. Periksa koneksi dan Firestore Rules.';

            render();
        }
    );
});

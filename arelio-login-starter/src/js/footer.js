// Shared footer for Arelio. Edit public contact details here.
const contact = { location: 'Bandung, Jawa Barat, Indonesia', github: 'https://github.com/lukaylucman', email: 'luckylukmanulhakim04@gmail.com', whatsapp: '62859110122200' };
const main = document.querySelector('.dashboard-main');
const login = document.querySelector('.login-shell');
const node = (parent, tag, cls, text) => { const e = document.createElement(tag); if(cls)e.className=cls; if(text)e.textContent=text; parent.append(e); return e; };
const ico = (parent,name) => { const i=node(parent,'i'); i.dataset.lucide=name; i.setAttribute('aria-hidden','true'); return i; };
function link(parent,label,url,icon){const a=node(parent,'a','af-link');a.href=url;if(url.startsWith('https:')){a.target='_blank';a.rel='noopener noreferrer';}if(icon)ico(a,icon);node(a,'span','',label);return a;}
function button(parent,label,action,icon){const b=node(parent,'button','af-link');b.type='button';if(icon)ico(b,icon);node(b,'span','',label);b.addEventListener('click',action);return b;}
const info = {
  'Tentang Arelio': ['Arelio adalah ruang belajar personal untuk mengatur materi, berlatih melalui kuis, menjadwalkan belajar, dan memantau perkembangan belajar.', 'Dikembangkan sebagai proyek pembelajaran oleh Lucky Luqmanul Hakim.'],
  'Penyimpanan & privasi': ['Folder, catatan, profil, jadwal, dan hasil kuis disimpan di Firestore. File PDF dan gambar disimpan di Google Drive yang kamu hubungkan.','Materi yang dipilih untuk kuis AI dikirim ke Gemini setelah persetujuan pengguna. Hindari mengirim data pribadi atau rahasia.','Kamu dapat mengelola koneksi Drive melalui Settings atau pengaturan akun Google. Informasi ini merupakan ringkasan fitur, bukan kebijakan privasi lengkap.'],
  'Bantuan': ['Untuk kendala penggunaan Arelio, hubungi pengembang melalui email atau WhatsApp. Jangan sertakan password, token akses, atau data pribadi saat melaporkan kendala.']
};
const emailUrl = 'mailto:' + contact.email;
const whatsappUrl = 'https://wa.me/' + contact.whatsapp;
function contactLinks(parent){link(parent,'WhatsApp',whatsappUrl,'message-circle');link(parent,'Email',emailUrl,'mail');}
function showCoffee(){
  const d=node(document.body,'dialog','af-dialog af-coffee-dialog');
  const h=node(d,'div','af-dialog-head');node(h,'h2','','Traktir kopi');button(h,'Tutup',()=>d.close(),'x').classList.add('af-close');
  const emblem=node(d,'div','af-coffee-emblem');ico(emblem,'coffee');
  node(d,'p','af-coffee-copy','Kalau Arelio membantu perjalanan belajarmu, kamu boleh mendukung pengembangannya dengan traktiran kopi. Berapa pun nominalnya, dukunganmu sangat berarti.');
  const frame=node(d,'div','af-qr-frame');const img=node(frame,'img','af-qr');img.alt='Kode QRIS dukungan untuk pengembang Arelio';const fallback=node(frame,'p','af-qr-missing','QRIS belum tersedia.');fallback.hidden=true;img.addEventListener('error',()=>{img.hidden=true;fallback.hidden=false;});img.src='/assets/qris-lucky.png';
  node(d,'p','af-coffee-note','Pindai QRIS melalui aplikasi pembayaran pilihanmu dan periksa nama penerima sebelum membayar. Dukungan bersifat sukarela; semua fitur tetap dapat digunakan tanpa donasi.');
  d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();window.lucide?.createIcons();
}
function showInfo(title){const d=node(document.body,'dialog','af-dialog');const h=node(d,'div','af-dialog-head');node(h,'h2','',title);const close=button(h,'Tutup',()=>d.close(),'x');close.classList.add('af-close');for(const p of info[title])node(d,'p','',p);if(title==='Penyimpanan & privasi')link(d,'Kelola izin akun Google','https://myaccount.google.com/connections','shield-check');if(title==='Bantuan'){const actions=node(d,'div','af-help-actions');contactLinks(actions);}d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();window.lucide?.createIcons();}
if((main||login)&&!document.querySelector('.arelio-footer')){
  const f=document.createElement('footer');f.className='arelio-footer'+(main?'':' af-public');f.setAttribute('aria-label','Informasi Arelio');if(main)main.append(f);else login.after(f);
  const grid=node(f,'div','af-grid');const brand=node(grid,'div','af-brand');const identity=node(brand,'div','af-identity');const mark=node(identity,'img','af-mark');mark.src='/assets/icon-arelio.png';mark.alt='';mark.loading='lazy';const img=node(identity,'img','af-logo');img.src='/assets/arelio.png';img.alt='Arelio';img.loading='lazy';node(brand,'p','af-tagline','Your personal learning space.');node(brand,'p','af-description','Kelola materi, susun jadwal, dan latih pemahaman dalam satu ruang belajar personal.');
  const explore=node(grid,'div','af-col');node(explore,'h3','','Jelajahi');if(main){for(const [page,label] of [['Dashboard','Dashboard'],['My Materials','Materi saya'],['Quiz','Quiz Studio'],['Study Planner','Study Planner'],['My Progress','My Progress'],['Achievements','Achievements']])button(explore,label,()=>{document.querySelector(`.nav-item[data-page="${page}"]`)?.click();window.scrollTo({top:0,behavior:'smooth'});});}else{button(explore,'Tentang Arelio',()=>showInfo('Tentang Arelio'));link(explore,'Masuk ke Arelio','/');}
  const support=node(grid,'div','af-col');node(support,'h3','','Informasi');if(main)button(support,'Pengaturan akun',()=>{document.querySelector('.nav-item[data-page="Settings"]')?.click();window.scrollTo({top:0,behavior:'smooth'});});for(const t of Object.keys(info)){if(t==='Penyimpanan & privasi')link(support,'Kebijakan Privasi','/privacy');else button(support,t,()=>showInfo(t));}link(support,'Ketentuan Layanan','/terms');
  const c=node(grid,'div','af-col');node(c,'h3','','Kontak');const loc=node(c,'p','af-location');ico(loc,'map-pin');node(loc,'span','',contact.location);link(c,'GitHub pengembang',contact.github,'github');contactLinks(c);
  const coffee=button(c,'Traktir kopi',showCoffee,'coffee');coffee.classList.add('af-coffee-button');
  const bottom=node(f,'div','af-bottom');node(bottom,'span','',`© ${new Date().getFullYear()} Arelio. All rights reserved.`);const credit=node(bottom,'span','af-credit');node(credit,'span','','Dikembangkan oleh Lucky Luqmanul Hakim');
  window.lucide?.createIcons();
}

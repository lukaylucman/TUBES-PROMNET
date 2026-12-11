
// ==================================================
// KETENTUAN LAYANAN DAN KEBIJAKAN PRIVASI ARELIO
// ==================================================

// Data isi ketentuan layanan
const termsData = {
  title: "Ketentuan Layanan",
  subtitle: "Kenali ketentuan penggunaan Arelio.",

  sections: [
    {
      title: "Penggunaan Layanan",
      content: "Arelio merupakan platform pembelajaran personal yang dirancang untuk membantu pengguna mengelola materi dan aktivitas belajar secara mandiri."
    },
    {
      title: "Akun Pengguna",
      content: "Pengguna bertanggung jawab atas keamanan akun dan kerahasiaan kata sandi masing-masing. Gunakan informasi akun yang benar dan dapat dipertanggungjawabkan."
    },
    {
      title: "Materi Pembelajaran",
      content: "Pengguna bertanggung jawab atas materi yang nantinya diunggah ke Arelio serta wajib menghormati hak cipta dan hak kepemilikan pihak lain."
    },
    {
      title: "Penggunaan yang Bertanggung Jawab",
      content: "Pengguna tidak diperkenankan menyalahgunakan layanan, mengakses akun milik orang lain tanpa izin, atau mengganggu keamanan sistem Arelio."
    },
    {
      title: "Pengembangan Layanan",
      content: "Arelio merupakan proyek yang masih dalam tahap pengembangan. Beberapa fitur dapat berubah, diperbarui, atau belum tersedia sepenuhnya."
    },
    {
      title: "Perubahan Ketentuan",
      content: "Ketentuan layanan dapat diperbarui sesuai dengan perkembangan fitur dan kebutuhan pengelolaan Arelio."
    }
  ]
};


// Data isi kebijakan privasi
const privacyData = {
  title: "Kebijakan Privasi",
  subtitle: "Kenali bagaimana informasi akunmu digunakan.",

  sections: [
    {
      title: "Informasi yang Dikumpulkan",
      content: "Arelio menggunakan informasi akun seperti alamat email, identitas pengguna, serta informasi profil yang tersedia melalui proses autentikasi."
    },
    {
      title: "Penggunaan Informasi",
      content: "Informasi pengguna digunakan untuk proses pendaftaran, login, pemulihan kata sandi, dan pengelolaan akun."
    },
    {
      title: "Autentikasi Pengguna",
      content: "Proses autentikasi menggunakan Firebase Authentication dan layanan login Google. Pengelolaan kredensial dilakukan melalui layanan autentikasi tersebut."
    },
    {
      title: "Penyimpanan Data",
      content: "Integrasi penyimpanan data pembelajaran melalui database masih dalam tahap pengembangan. Kebijakan ini akan diperbarui ketika fitur tersebut tersedia."
    },
    {
      title: "Layanan Pihak Ketiga",
      content: "Arelio menggunakan layanan Google dan Firebase untuk mendukung autentikasi serta infrastruktur website."
    },
    {
      title: "Perubahan Kebijakan",
      content: "Kebijakan privasi dapat diperbarui seiring dengan perkembangan fitur dan layanan Arelio."
    }
  ]
};


// Mengambil elemen HTML
const legalModal = document.getElementById("legalModal");
const legalTitle = document.getElementById("legalTitle");
const legalSubtitle = document.getElementById("legalSubtitle");
const legalContent = document.getElementById("legalContent");


// Fungsi menampilkan isi pop-up
function openLegal(data) {
  legalTitle.textContent = data.title;
  legalSubtitle.textContent = data.subtitle;

  legalContent.replaceChildren();

  data.sections.forEach((section, index) => {
    const item = document.createElement("section");
    item.className = "legal-section";

    const heading = document.createElement("h3");

    const number = document.createElement("span");
    number.className = "legal-number";
    number.textContent = index + 1;

    heading.append(
      number,
      document.createTextNode(section.title)
    );

    const paragraph = document.createElement("p");
    paragraph.textContent = section.content;

    item.append(heading, paragraph);
    legalContent.append(item);
  });

  if (!legalModal.open) {
    legalModal.showModal();
  }

  legalContent.scrollTop = 0;
}


// Tombol membuka ketentuan layanan
document.getElementById("openTerms")
  .addEventListener("click", () => {
    window.location.assign("/terms");
  });


// Tombol membuka kebijakan privasi
document.getElementById("openPrivacy")
  .addEventListener("click", () => {
    window.location.assign("/privacy");
  });


// Tombol silang
document.getElementById("closeLegal")
  .addEventListener("click", () => {
    legalModal.close();
  });


// Tombol tutup
document.getElementById("legalDone")
  .addEventListener("click", () => {
    legalModal.close();
  });


// Menutup pop-up ketika area luar diklik
legalModal.addEventListener("click", (event) => {
  if (event.target !== legalModal) return;

  const rect = legalModal.getBoundingClientRect();

  const outside =
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom;

  if (outside) {
    legalModal.close();
  }
});

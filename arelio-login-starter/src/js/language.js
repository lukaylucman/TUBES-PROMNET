// ==================================================
// ARELIO AUTOMATIC LANGUAGE TRANSLATOR
// Powered by GTranslate
// ==================================================

window.gtranslateSettings = {
  default_language: "id",
  native_language_names: true,
  detect_browser_language: false,
  wrapper_selector: ".gtranslate_wrapper",

  languages: [
    "id",
    "en",
    "ms",
    "ja",
    "ko",
    "zh-CN",
    "ar",
    "fr",
    "de",
    "es",
    "it",
    "pt",
    "ru",
    "th",
    "vi",
    "hi",
    "nl",
    "tr"
  ]
};

// Memuat layanan GTranslate
const script = document.createElement("script");

script.src =
  "https://cdn.gtranslate.net/widgets/latest/dropdown.js";

script.defer = true;

document.head.appendChild(script);
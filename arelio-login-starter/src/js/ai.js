import { getApp } from "firebase/app";
import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend
} from "firebase/ai";

const ai = getAI(getApp(), {
  backend: new GoogleAIBackend()
});

const models = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash"
].map(name => ({
  name,
  instance: getGenerativeModel(ai, {
    model: name
  }),
  cooldownUntil: 0
}));

const COOLDOWN_MS = 60_000;
const FALLBACK_DELAY_MS = 4_000;

const sleep = ms =>
  new Promise(resolve => setTimeout(resolve, ms));

let busy = false;

function classify(error) {
  const message = String(error?.message ?? "");
  const status = Number(
    error?.status ?? error?.customData?.status
  );

  if (
    [429, 502, 503, 504].includes(status) ||
    /\b(?:429|502|503|504)\b|resource.exhausted|overloaded|rate.limit/i.test(message)
  ) {
    return "temporary";
  }

  if (
    [401, 403].includes(status) ||
    /\b(?:401|403)\b|permission.denied|app.check|appcheck/i.test(message)
  ) {
    return "access";
  }

  return "other";
}

function unavailable() {
  return new Error(
    "AI Arelio sedang sibuk atau mencapai batas penggunaan. Coba lagi beberapa saat nanti, ya."
  );
}

export const model = {
  async generateContent(...args) {
    if (busy) {
      throw new Error(
        "AI Arelio sedang memproses permintaan lain. Coba lagi setelah selesai."
      );
    }

    busy = true;

    try {
      const available = models.filter(
        item => item.cooldownUntil <= Date.now()
      );

      if (!available.length) {
        throw unavailable();
      }

      for (let i = 0; i < available.length; i++) {
        const item = available[i];

        try {
          return await item.instance.generateContent(
            ...args
          );
        } catch (error) {
          const kind = classify(error);

          if (import.meta.env.DEV) {
            console.warn("Arelio AI:", item.name, kind);
          }

          if (kind === "access") {
            throw new Error(
              "Akses AI belum tersedia. Periksa koneksi akun dan konfigurasi Arelio."
            );
          }

          if (kind !== "temporary") {
            throw new Error(
              "AI belum dapat memproses permintaan ini. Coba lagi atau pilih materi yang lebih kecil."
            );
          }

          item.cooldownUntil =
            Date.now() + COOLDOWN_MS;

          if (i + 1 < available.length) {
            await sleep(
              FALLBACK_DELAY_MS + Math.random() * 1000
            );
          }
        }
      }

      throw unavailable();

    } finally {
      busy = false;
    }
  }
};

export async function testAI() {
  const result = await model.generateContent(
    "Balas dengan kalimat: Halo! AI Arelio berhasil terhubung."
  );

  return result.response.text();
}

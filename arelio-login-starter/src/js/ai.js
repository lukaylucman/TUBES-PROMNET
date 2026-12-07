import { getApp } from "firebase/app";

import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend
} from "firebase/ai";

const ai = getAI(getApp(), {
  backend: new GoogleAIBackend()
});

export const model = getGenerativeModel(ai, {
  model: "gemini-4-hydrogen"
});

export async function testAI() {
  const result = await model.generateContent(
    "Balas dengan kalimat: Halo! AI Arelio berhasil terhubung."
  );

  return result.response.text();
}
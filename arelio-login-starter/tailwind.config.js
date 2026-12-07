/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,html}"],
  theme: {
    extend: {
      colors: {
        cream: "#FFF8ED",
        ink: "#292B49",
        leaf: "#76B879",
        sky: "#70C4D8",
        rose: "#F39BB5",
        butter: "#FFC247",
        lavender: "#B9A4E8"
      },
      fontFamily: {
        display: ["Plus Jakarta Sans", "sans-serif"],
        sans: ["Inter", "sans-serif"]
      }
    }
  },
  plugins: []
};
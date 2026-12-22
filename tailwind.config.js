/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        // Every card/border/secondary-text color across the whole app is
        // built from Tailwind's white-opacity utilities (text-white/40,
        // bg-white/3, border-white/8, etc.). Routing "white" through a CSS
        // variable lets the Admin/Partner Portal light-mode toggle
        // (.lumi-light in index.css) flip what all of those already-written
        // classes resolve to, without touching any of them. The variable
        // defaults to true white everywhere else in the app, so nothing
        // outside .lumi-light is affected.
        white: "rgb(var(--lumi-fg) / <alpha-value>)",
      },
    },
  },
  plugins: [],
}
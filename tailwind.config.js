/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./App.tsx', './features/**/*.{ts,tsx}', './shared/**/*.{ts,tsx}', './navigation/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {},
  },
  plugins: [],
};

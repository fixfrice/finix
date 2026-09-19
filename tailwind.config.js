/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./App.tsx', './features/**/*.{ts,tsx}', './shared/**/*.{ts,tsx}', './navigation/**/*.{ts,tsx}'],
  // 'class' (not the default 'media') so ThemeSync's setColorScheme('light'|'dark') can
  // override the OS setting -- 'media' would only ever follow prefers-color-scheme.
  darkMode: 'class',
  presets: [require('nativewind/preset')],
  theme: {
    extend: {},
  },
  plugins: [],
};

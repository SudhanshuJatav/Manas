/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#0c0e13',
        panel: '#14171f',
        surface: '#1b202b',
        saffron: '#e87a24',
        marigold: '#f2b84b',
      },
    },
  },
  plugins: [],
};

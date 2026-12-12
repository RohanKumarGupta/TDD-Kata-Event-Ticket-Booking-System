/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#1e2623',
        muted: '#77817c',
        canvas: '#f7f8f5',
        leaf: '#397663',
        lime: '#d8ef83',
        coral: '#f1896d',
      },
      fontFamily: {
        display: ['"DM Serif Display"', 'Georgia', 'serif'],
        sans: ['"DM Sans"', 'Inter', 'sans-serif'],
      },
      boxShadow: {
        card: '0 18px 50px rgba(32, 52, 43, 0.08)',
      },
    },
  },
  plugins: [],
};

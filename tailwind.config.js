/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // Brand: navy + red (CTA / action) + golden yellow (accent / illustration)
        navy: {
          DEFAULT: '#0C2748',
          dark: '#061831',
          light: '#1E3F6B',
        },
        red: {
          DEFAULT: '#BF2034',
          dark: '#991827',
        },
        accent: {
          DEFAULT: '#FFB21C',
          dark: '#D9930B',
          tint: '#FFF4D6',
          onnavy: '#FFC84F',
        },
        mist: '#F5F7FA',   // light section background (background-light)
        line: '#E2E8F0',   // borders
        ink: '#0C2748',    // body text (text-primary)
        slate: '#526174',  // secondary text
        muted: '#526174',  // labels
        onnavy: '#C9D4E5', // body text on navy
        // Legacy aliases kept so unredesigned pages (login, dashboard) pick up the new brand
        primary: '#0C2748',
        'primary-dark': '#061831',
        secondary: '#BF2034',
        'secondary-dark': '#991827',
      },
      fontFamily: {
        sans: ['Manrope', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}

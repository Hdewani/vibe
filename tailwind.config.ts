import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          DEFAULT: '#101014',
          soft: '#3d3d46',
          mute: '#71717f',
          faint: '#a1a1ae',
        },
        paper: {
          DEFAULT: '#ffffff',
          warm: '#fbfaf8',
          sink: '#f4f2ee',
          line: '#e8e5df',
        },
        accent: {
          DEFAULT: '#1b6b52',
          soft: '#e7f1ed',
          deep: '#10402f',
        },
        flag: {
          sponsored: '#8a6d1f',
          sponsoredsoft: '#fbf3dd',
        },
      },
      fontFamily: {
        display: ['var(--font-display)', 'Georgia', 'serif'],
        sans: ['var(--font-sans)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        card: '18px',
        pill: '999px',
      },
      boxShadow: {
        card: '0 1px 2px rgba(16,16,20,0.04), 0 8px 24px -12px rgba(16,16,20,0.12)',
        lift: '0 2px 4px rgba(16,16,20,0.05), 0 18px 44px -16px rgba(16,16,20,0.22)',
        modal: '0 32px 80px -24px rgba(16,16,20,0.35)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-500px 0' },
          '100%': { backgroundPosition: '500px 0' },
        },
        pulsedot: {
          '0%, 100%': { opacity: '0.35' },
          '50%': { opacity: '1' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.5s cubic-bezier(0.16,1,0.3,1) both',
        'fade-in': 'fade-in 0.4s ease both',
        shimmer: 'shimmer 1.4s linear infinite',
        pulsedot: 'pulsedot 1.2s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};

export default config;

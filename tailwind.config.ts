import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          DEFAULT: '#14141a',
          soft: '#3c3c47',
          mute: '#6f6f7d',
          faint: '#a3a3b0',
        },
        paper: {
          DEFAULT: '#ffffff',
          warm: '#fcfbf9',
          sink: '#f5f3ef',
          line: '#e9e6e0',
          deep: '#efece6',
        },
        accent: {
          DEFAULT: '#1b6b52',
          soft: '#e8f2ee',
          mid: '#2f8a6b',
          deep: '#0f3b2c',
        },
        gold: {
          DEFAULT: '#9a7b2e',
          soft: '#fbf4e2',
          line: '#e8d8a8',
          deep: '#6b5318',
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
      fontSize: {
        hero: ['clamp(2.75rem, 7vw, 4.75rem)', { lineHeight: '1.02', letterSpacing: '-0.03em' }],
        title: ['clamp(1.65rem, 3.4vw, 2.5rem)', { lineHeight: '1.1', letterSpacing: '-0.02em' }],
      },
      borderRadius: {
        card: '20px',
        xl2: '26px',
        pill: '999px',
      },
      boxShadow: {
        card: '0 1px 2px rgba(20,20,26,0.04), 0 10px 28px -16px rgba(20,20,26,0.16)',
        lift: '0 2px 6px rgba(20,20,26,0.05), 0 22px 50px -20px rgba(20,20,26,0.26)',
        modal: '0 40px 90px -28px rgba(20,20,26,0.4)',
        inset: 'inset 0 1px 0 rgba(255,255,255,0.7)',
        glow: '0 0 0 1px rgba(27,107,82,0.12), 0 18px 40px -22px rgba(27,107,82,0.5)',
      },
      backgroundImage: {
        'hero-wash':
          'radial-gradient(1100px 520px at 12% -10%, rgba(27,107,82,0.10), transparent 62%), radial-gradient(900px 460px at 92% 0%, rgba(154,123,46,0.11), transparent 60%)',
        'offer-sheen': 'linear-gradient(122deg, #fdf8ec 0%, #fbf4e2 38%, #f7edd6 100%)',
        'ink-sheen': 'linear-gradient(135deg, #1b6b52 0%, #14141a 100%)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in': { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        'scale-in': {
          '0%': { opacity: '0', transform: 'scale(0.97)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        'slide-up': {
          '0%': { transform: 'translateY(110%)' },
          '100%': { transform: 'translateY(0)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-500px 0' },
          '100%': { backgroundPosition: '500px 0' },
        },
        pulsedot: { '0%, 100%': { opacity: '0.3' }, '50%': { opacity: '1' } },
        sheen: {
          '0%': { transform: 'translateX(-120%)' },
          '60%, 100%': { transform: 'translateX(220%)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.55s cubic-bezier(0.16,1,0.3,1) both',
        'fade-in': 'fade-in 0.4s ease both',
        'scale-in': 'scale-in 0.35s cubic-bezier(0.16,1,0.3,1) both',
        'slide-up': 'slide-up 0.4s cubic-bezier(0.16,1,0.3,1) both',
        shimmer: 'shimmer 1.4s linear infinite',
        pulsedot: 'pulsedot 1.2s ease-in-out infinite',
        sheen: 'sheen 3.4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};

export default config;

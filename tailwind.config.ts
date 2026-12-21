import type { Config } from 'tailwindcss'

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        base: '#0B1220',
        surface: '#111C2E',
        raised: '#16243A',
        ink: '#E6EDF7',
        muted: '#64748B',
        brand: {
          blue: '#2563EB',
          cyan: '#06B6D4',
          violet: '#7C3AED'
        },
        signal: {
          green: '#22C55E',
          amber: '#F59E0B',
          red: '#EF4444'
        }
      },
      fontFamily: {
        sans: ['PingFang SC', 'Inter', 'system-ui', 'sans-serif']
      },
      boxShadow: {
        panel: '0 24px 60px rgba(2, 8, 23, 0.38)',
        glow: '0 0 0 1px rgba(6, 182, 212, 0.18), 0 12px 40px rgba(6, 182, 212, 0.08)'
      },
      keyframes: {
        sweep: {
          '0%': { transform: 'translateX(-110%)', opacity: '0' },
          '45%': { opacity: '0.45' },
          '100%': { transform: 'translateX(110%)', opacity: '0' }
        },
        pulseDot: {
          '0%, 100%': { opacity: '1', boxShadow: '0 0 0 0 rgba(6,182,212,0.5)' },
          '50%': { opacity: '0.65', boxShadow: '0 0 0 6px rgba(6,182,212,0)' }
        }
      },
      animation: {
        sweep: 'sweep 3.2s ease-in-out 1',
        'pulse-dot': 'pulseDot 2s ease-in-out infinite'
      }
    }
  },
  plugins: [require('tailwindcss-animate')]
}

export default config

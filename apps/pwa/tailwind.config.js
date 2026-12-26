/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        // Pila del sistema: carga instantánea y sin depender de fuentes externas (la PWA funciona sin conexión)
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', '"Segoe UI"', 'Roboto', 'sans-serif'],
        display: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', '"Segoe UI"', 'Roboto', 'sans-serif'],
      },
      colors: {
        // Azul institucional: títulos y acciones principales
        primary: {
          DEFAULT: '#1E2B5C',
          dark: '#141D42',
          light: '#33448A',
        },
        // Índigo de acción (botones, enlaces, foco), el mismo que ya usan las pantallas
        accent: {
          DEFAULT: '#4F46E5',
          dark: '#4338CA',
          light: '#EEF2FF',
        },
        // Barra lateral
        ink: {
          DEFAULT: '#0F1733',
          soft: '#1A2447',
          line: '#26315A',
        },
        surface: '#F5F7FB',
      },
      boxShadow: {
        tarjeta: '0 1px 2px rgba(15, 23, 51, 0.04), 0 1px 3px rgba(15, 23, 51, 0.06)',
        flotante: '0 12px 32px -8px rgba(15, 23, 51, 0.18)',
      },
      // Curva única de movimiento de la interfaz (base de diseño compartida)
      transitionTimingFunction: {
        expo: 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
      keyframes: {
        // Entrada de una sección: sube 14 px mientras aparece
        'entrada-suave': {
          from: { opacity: '0', transform: 'translateY(14px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        // Solo desvanecimiento: lo que queda cuando el usuario pide reducir el movimiento
        fundido: {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
      },
      animation: {
        'entrada-suave': 'entrada-suave 420ms cubic-bezier(0.16, 1, 0.3, 1) both',
        fundido: 'fundido 260ms ease-out both',
      },
    },
  },
  plugins: [],
};

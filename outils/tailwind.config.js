// Fabrique css/taskmda-utilities.css, à refaire quand une classe Tailwind nouvelle est utilisée. Depuis le dossier de l'application :
// npx tailwindcss@3.4.17 -c outils/tailwind.config.js -i outils/tailwind.css -o css/taskmda-utilities.css
module.exports = {
  darkMode: 'class',
  content: ['./index.html', './js/*.js', './extensions/*/*.js'],
  theme: {
    extend: {
      colors: { primary: '#002b6b', 'primary-container': '#1a428a', secondary: '#ff8928', surface: '#f9f9ff', 'surface-low': '#f2f3fc', 'surface-mid': '#ecedf6' },
      // Gris des textes assombris : lisibles aussi sur les fonds teintés.
      textColor: { slate: { 400: '#64748b', 500: '#526077' } }
    }
  }
};

// Extensions fournies avec NEXUS : copie de leur fichier extension.json, qu'une page ouverte sans serveur ne peut pas lire.
TaskMDAExtensions.declare([{
  "id": "cartography",
  "name": "Cartographie",
  "version": "1.0.2",
  "author": "Frédérick Murat",
  "description": "Structures d’accompagnement par département, recherche d’adresses et trajets.",
  "api": 1,
  "icon": "map",
  "menu": "organisation",
  "scripts": [
    "data.js",
    "cartography.js"
  ],
  "styles": [
    "vendor/leaflet.css",
    "vendor/maplibre-gl.css",
    "cartography.css"
  ]
}]);

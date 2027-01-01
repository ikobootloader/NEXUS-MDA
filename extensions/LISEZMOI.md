# Extensions de NEXUS

Une extension ajoute une rubrique au menu sans toucher au reste de l'application. Chacune a son dossier, `extensions/<identifiant>/`. La Cartographie en est une : son dossier peut servir de modèle complet.

## Installer, couper, retirer

Dans `Réglages › Extensions` :

- **Ajouter** (administrateur) : choisir le fichier `.zip`, accepter, puis désigner le dossier de NEXUS. La rubrique apparaît aussitôt.
- **Couper ou activer** : l'interrupteur vaut pour ce poste. Une extension coupée n'est plus chargée à l'ouverture suivante, et garde ses données.
- **Mettre à jour** : ajouter le `.zip` de la nouvelle version, puis recharger NEXUS.
- **Retirer** : ses fichiers sont effacés. Ses données restent sur le poste.

Pour équiper un autre poste, y ajouter le même `.zip`, ou copier le dossier de NEXUS entier : les extensions ajoutées sont inscrites dans `extensions/ajouts.js`. Une mise à jour de NEXUS qui remplace ses fichiers sans vider son dossier les conserve.

**Une extension a les mêmes pouvoirs que NEXUS** : elle peut lire et modifier toutes les données du poste. N'installer que celles dont l'auteur est connu.

## Écrire une extension

Deux fichiers suffisent. Compresser le dossier en `.zip` donne le fichier à installer.

`extension.json` la décrit :

```json
{
  "id": "bloc-du-jour",
  "name": "Bloc du jour",
  "version": "1.0.0",
  "author": "Votre nom",
  "description": "Une ligne à garder sous les yeux, et le nombre de tâches à faire.",
  "api": 1,
  "icon": "edit_note",
  "menu": "organisation",
  "scripts": ["bloc.js"],
  "styles": []
}
```

`bloc.js` la fait vivre :

```javascript
NexusAPI.extensions.register('bloc-du-jour', (nexus) => ({
  help: ['Le texte est enregistré dès que vous quittez le champ.'],

  async draw(root) {
    const text = await nexus.read('texte') || '';
    const { tasks } = await nexus.api.tasks.list();
    const open = tasks.filter(({ status }) => status !== 'termine').length;
    root.innerHTML = `<section class="panel home-block">
      <div class="home-block-head"><h2>Bloc du jour</h2></div>
      <input class="project-input" aria-label="À ne pas oublier" value="${nexus.escapeHtml(text)}">
      <p>${open} tâche(s) à faire</p>
    </section>`;
    root.querySelector('input').addEventListener('change', async ({ target }) => {
      await nexus.save('texte', target.value);
      nexus.notify('Enregistré');
    });
  }
}));
```

### Description

| Champ | Contenu |
|---|---|
| `id` | Minuscules, chiffres et tirets. C'est aussi le nom du dossier ; il ne change jamais, car il désigne les données enregistrées |
| `name`, `version` | Obligatoires. La version doit changer à chaque modification |
| `api` | `1` |
| `menu` | `documents`, `exchanges` (Échanges) ou `organisation` |
| `icon` | Nom d'une icône [Material Symbols](https://fonts.google.com/icons) |
| `startsOff` | `true` : fournie avec NEXUS mais coupée, jusqu'à ce que la personne l'active sur son poste. Facultatif |
| `scripts`, `styles` | Fichiers chargés, dans cet ordre |

Dans l'archive, les noms de fichiers n'ont ni espace ni accent. Sont acceptés : `.js`, `.css`, `.json`, `.md`, `.txt`, `.svg`, `.png`, `.jpg`, `.webp`, `.woff2` et `LICENSE`.

### Ce que renvoie l'extension

- `draw(root)` : dessine la rubrique dans `root`, à chaque ouverture ;
- ou `section(tools)` : une rubrique avec la recherche, le tri et les filtres communs de NEXUS. Voir `extensions/cartography/cartography.js` ;
- `help` : phrases ajoutées à l'aide, facultatives.

### Ce que NEXUS lui donne

| `nexus.…` | Rôle |
|---|---|
| `api` | NexusAPI : `tasks`, `projects`, `notes`, `documents`, `calendar`, `workflow`… avec les droits de la personne connectée. Voir `ARCHITECTURE.md` |
| `read(clé)`, `save(clé, valeur)` | Données propres à l'extension, chiffrées sur ce poste et comprises dans les sauvegardes. Elles ne sont pas partagées avec l'équipe |
| `sheet` | Fiche de droite : `addTypes`, `open`, `refresh`, `close` |
| `notify(texte)`, `offerUndo(texte, résultat, suite)` | Message à l'écran, bandeau « Annuler » |
| `escapeHtml(texte)` | À appliquer à toute valeur insérée dans du HTML |
| `matchesQuery(textes, recherche)`, `downloadFile(contenu, nom, type)` | Recherche sans accents, téléchargement |
| `load(...fichiers)` | Charge d'autres scripts du dossier de l'extension, au premier besoin |
| `open()`, `isShown()`, `openHelp()` | Ouvrir la rubrique, savoir si elle est affichée, ouvrir l'aide |

### Règles

- Lire et écrire les données de NEXUS par `nexus.api`, jamais directement en base : c'est ce qui applique les droits, le partage et l'annulation.
- La politique de sécurité de la page vaut aussi pour les extensions : pas de `onclick` dans le HTML, pas d'`eval`, pas de script distant, et des connexions limitées aux services listés dans `index.html`.
- Les noms de classes CSS commencent par un préfixe propre à l'extension.

# Architecture de NEXUS MDA

Document destiné aux personnes qui font évoluer l'application. Pour l'utiliser, voir le [README](README.md).

## Sommaire

- [Vue d'ensemble](#vue-densemble)
- [NexusAPI : l'accès aux données](#nexusapi--laccès-aux-données)
- [Base locale](#base-locale)
- [Synchronisation](#synchronisation)
- [Protocoles de sécurité](#protocoles-de-sécurité)
- [Extensions](#extensions)
- [Modules](#modules)

## Vue d'ensemble

| Couche | Choix |
|---|---|
| Interface | HTML, CSS et JavaScript sans framework ni étape de construction ; une seule page, `index.html`. Classes utilitaires de Tailwind dans `css/taskmda-utilities.css` |
| Données locales | IndexedDB, chiffrée |
| Partage | Fichiers dans un dossier commun, par la File System Access API |
| Chiffrement et signatures | Web Crypto API |
| Composants tiers | Dossier `vendor/` ; les plus lourds sont chargés au premier besoin |
| Extensions | Dossier `extensions/`, chargées après le déverrouillage |

Les modules de `js/` sont chargés par la page dans un ordre fixe. Les fichiers `taskmda-team-….js` partagent la même portée, `taskmda-team.js` relie les modules et `taskmda-team-start.js`, le dernier, démarre l'application. Chaque fichier JavaScript ou CSS porte un numéro `?v=` dans la page, à augmenter à chaque modification pour que les navigateurs prennent la nouvelle version.

**Bibliothèques lourdes** : `await loadLibrary('excel')` avant de s'en servir (Excel, Word, PDF, e-mail, export PDF, tableaux, zip). La liste est dans `taskmda-libraries.js`.

**Nouvelle classe Tailwind** : `css/taskmda-utilities.css` ne contient que les classes employées. Après en avoir ajouté une, relancer la commande ci-dessous (Node.js et accès à npm). `tests/organisation-code.test.js` signale un oubli.

```bash
npx tailwindcss@3.4.17 -c outils/tailwind.config.js -i outils/tailwind.css -o css/taskmda-utilities.css
```

Les projets reposent sur un journal d'événements : chaque changement est un événement, et l'état affiché s'obtient en les appliquant dans l'ordre.

## NexusAPI : l'accès aux données

`taskmda-api.js` est le point d'accès unique aux données. Il vérifie les droits, les verrous et le contenu, puis enregistre, partage et met à jour l'affichage.

**Règle** : aucune rubrique n'écrit directement en base ni ne publie elle-même un événement de projet.

| Domaine | Opérations |
|---|---|
| `projects` | `list`, `get`, `create`, `update`, `archive`, `restore`, `archiveForAll`, `restoreForAll`, `remove`, `removeLater`, `addTheme`, `removeTheme` |
| `members` | `add`, `setRole`, `listOpenTasks`, `remove`, `removeLater` |
| `groups` | `create`, `update`, `remove`, `join` |
| `epics` (chantiers) | `create`, `update`, `remove` |
| `features` (lots) | `create`, `update`, `move`, `remove`, `assignTask` |
| `invites` (invitations par e-mail) | `create`, `setStatus` |
| `tasks` | `list`, `create`, `update`, `setStatus`, `archive`, `restore`, `move`, `remove`, `removeLater`, `saveStandaloneRecord` |
| `notes` | `list`, `get`, `create`, `update`, `archive`, `restore`, `remove`, `removeLater` |
| `documents` | `list`, `get`, `create`, `update`, `move`, `remove`, `removeLater` ; pour un document de projet : `trash`, `restore`, `erase`, `hide`, `show`, `listSetAside` ; pour ses versions : `addVersion`, `restoreVersion`, `removeVersion` |
| `messages` | `list`, `send`, `update`, `react`, `remove`, `removeLater` |
| `posts` (fil d'info) | `list`, `get`, `create`, `update`, `remove`, `removeLater`, `saveRecord` (annonces automatiques) |
| `calendar` | `list`, `create`, `update`, `archive`, `restore`, `remove`, `removeLater` |
| `rgpd` | `list`, `create`, `update`, `remove`, `removeLater`, `listDismissed`, `dismiss` (propositions écartées sur ce poste) |
| `proposals` (propositions et avis) | `list`, `create`, `update`, `answer`, `remove`, `removeLater` |
| `workflow` (et versions de logiciels, évolutions métier) | `load`, `list`, `get`, `run`, `canEdit` |
| `extensions` | `register` |

- Écrivent encore directement, à dessein : la réception du dossier partagé, l'état des projets recalculé depuis leurs événements, les rattrapages d'anciennes données, le journal RGPD, et les réglages (`appSettings`), clés et notifications. `organisation-code.test.js` refuse toute autre écriture.
- `workflow.load(magasins)` relit seulement ces magasins ; sans argument, tous.
- `removeLater` : suppression annulable, effective et partagée seulement à la fin du délai.
- `NexusAPI.subscribe` signale les changements, y compris ceux d'un autre onglet.

## Base locale

Base IndexedDB `taskmda-team-standalone`, version de schéma `DB_VERSION = 24`, définie dans `taskmda-team-base.js`.

| Stores | Contenu |
|---|---|
| `events`, `processedEvents` | Événements des projets, et événements déjà traités |
| `localState` | État courant de chaque projet |
| `globalTasks`, `globalDocs`, `globalNotes`, `globalCalendarItems` | Tâches, documents, notes et événements hors projet |
| `globalMessages`, `globalPosts` | Messagerie et fil d'info |
| `globalThemes`, `globalGroups` | Thématiques et groupes |
| `workflow*`, `softwareVersions` | Workflow et versions de logiciels. `workflowSoftware.parentId` : socle d'un module ; `softwareVersions.needs` : version minimale demandée, par fiche logiciel |
| `workflowEvolutions` | Évolutions métier, nouveautés à trier ou sans effet, et dernière visite des sites suivis (champ `kind`) |
| `rgpd*` | Registre RGPD, modèles, liens et journal |
| `proposals`, `proposalAnswers` | Propositions, et avis : un par personne et par proposition. Un avis vaut pour le texte lu (`textAt`) et pour les validateurs `voices` |
| `fileWatchers`, `fileWatcherSnapshots`, `fileWatcherEvents` | Dossiers surveillés |
| `sharedOutbox` | Envois en attente vers le dossier partagé |
| `sharedKeys` | Clés des projets partagés |
| `users`, `directoryUsers`, `appSettings`, `handles` | Personnes, réglages et dossiers reliés |

## Synchronisation

1. **Écriture locale** immédiate.
2. **Envoi** par une file d'attente chiffrée, conservée sur le poste : une modification n'en sort qu'une fois écrite dans le dossier partagé.
3. **Lecture** du dossier à la connexion, puis toutes les 5 secondes tant que l'application est ouverte.
4. **Fusion champ par champ** : dans un projet ou une fiche Workflow, le changement le plus récent l'emporte sur tous les postes. Les listes (sous-tâches, pièces jointes, responsables, étiquettes) se fusionnent élément par élément.
5. **Textes ouverts à deux** : une note ou une description se fusionne paragraphe par paragraphe, à partir de la dernière version commune. Un paragraphe changé des deux côtés est gardé dans les deux versions. La description d'une tâche est en plus réservée pendant l'écriture.

### Contenu du dossier partagé

```text
projects/<projectId>/events/   événements d'un projet : <horodatage>_<identifiant>.json
global/
  messages/events/             messages hors projet ; ceux à une personne ou à un groupe sont chiffrés pour leurs participants
  feed/events/                 fil d'info
  workflow/events/             Workflow et référentiels
  people/events/               nom et clés publiques de chaque personne *
  items/events/                événements, notes, documents et fiches RGPD « Toute l'équipe », propositions et avis *
  invitations/events/          invitations aux projets, lisibles par la seule personne invitée *
config/
  app-branding.json            réglages communs et administrateur, signés
  team-key.json                clé d'équipe et clés d'avant, chiffrées par le mot de passe d'équipe
documents/                     fichiers joints
```

\* Seulement avec un mot de passe d'équipe.

## Protocoles de sécurité

Le modèle de confiance est décrit dans le [README](README.md#modèle-de-confiance), et les raisons des choix dans [`DECISIONS_SECURITE.md`](DECISIONS_SECURITE.md).

### Contenu piégé

- `index.html` porte une politique de sécurité (CSP) : aucun code en ligne (`onclick`, `<script>`), ni `eval`, ni script distant ; connexions limitées aux services de la carte. Pour une page ouverte sans serveur, `'self'` admet tout fichier du poste ou du réseau : une fois les scripts de la page lancés, `closeScripts` (`taskmda-libraries.js`) ajoute une seconde règle, et seul `loadScript` peut encore charger un script. Un nouveau service en ligne s'ajoute dans `connect-src` ou `img-src`.
- Un champ n'a rien à faire pour rester hors du disque (`keepFieldsOffDisk`). Un fichier montré dans un cadre passe par une adresse `blob:`, jamais `data:`.
- Un bouton écrit dans du HTML s'écrit avec `callAttrs('action', …)` ; l'action figure dans `PAGE_ACTIONS` (`taskmda-team-start.js`).
- Toute valeur insérée dans du HTML passe par `escapeHtml`, même une date ou un nombre : un collègue peut envoyer autre chose que ce que l'écran permet de saisir ; un texte mis en forme, par `sanitizeProjectDescriptionHtml`.
- Une page HTML jointe s'affiche dans un cadre `sandbox`, sans script. Les fichiers à risque sont décrits par `describeFileRisk` (`taskmda-core-utils.js`).

### Données du poste

- Tout secret nouveau passe par `explainWeakPassword` (règle de la CNIL, 80 bits).
- Une ligne en clair dans la base est refusée : toute page ouverte depuis le disque partage cette base. Les anciennes lignes sont reprises une seule fois (`encryptPlainRows`), ce que retient la configuration chiffrée.
- La clé maître vient du mot de passe (PBKDF2-SHA256, 600 000 itérations). Le sel et la configuration sont dans `localStorage`, et en double dans la base (ligne `key-config` de `appSettings`, jamais exportée).
- Changement de clé : les données rechiffrées et `key-config` entrent dans la base en une seule transaction, puis `localStorage` suit. Si l'application se ferme entre les deux, la configuration la plus récente est reprise au déverrouillage.
- Absence (`taskmda-team-absence.js`) : après le délai, les fenêtres se ferment, les fiches aussi sans poser de question, la saisie abandonnée (`typed`, donnée à `showUndo`) est chiffrée dans la ligne `unfinishedTyping` de `appSettings`, puis la session se ferme comme à la déconnexion. À l'ouverture suivante, le `resume` de la fiche la rouvre. Une nouvelle fiche qui peut contenir une saisie non enregistrée doit donner `typed` et `resume`.
- Notifications : ligne `notifications` de `appSettings`, chiffrée comme le reste.
- `putEncrypted` et `deleteFromStore` attendent la fin d'un changement de clé (verrou `taskmda-key`), et échouent si la session est verrouillée ou si un autre onglet a changé la clé.
- Clé de récupération : elle ouvre la clé maître du jour où elle a été créée. Si le chiffrement est renforcé ensuite, un maillon (`links`) mène de l'ancienne clé maître à la nouvelle.

### Projets

- Une clé AES-256 par projet partagé, au format `v1-e2e-encrypted`. Elle n'est jamais écrite en clair dans le dossier, et rien n'est partagé si elle est indisponible.
- Un événement en clair est refusé, sauf si ce poste l'avait déjà accepté ; il est alors rechiffré.
- Un ancien fichier `shared-key.json` est signalé sans être importé ; la notification permet de le marquer comme traité.
- Un projet peut aussi se rejoindre sans invitation, par une phrase secrète facultative (PBKDF2, 600 000 itérations).
- Avant janvier 2027, la phrase passait par 100 000 itérations. Elle ouvre encore ces projets, jusqu'à ce qu'un responsable, mot de passe d'équipe saisi, ouvre NEXUS : `retireFormerPassphraseKeys` remplace la clé par une clé tirée au hasard, puis `resealProjects` rechiffre en arrière-plan l'historique et les fichiers. Exceptions : un projet lisible par toute l'équipe, un fichier cité par deux projets, et l'annonce du départ d'un membre.

### Équipe et invitations

- Aucun élément ne s'écrit en clair : sans mot de passe d'équipe, `write` refuse et la file d'envoi garde l'élément, chiffré, sur le poste. Les éléments en clair d'avant 2027 se lisent encore, jusqu'à leur conversion.
- Le mot de passe d'équipe protège une clé AES-256 par PBKDF2 (600 000 itérations).
- Une invitation transmet la clé du projet, chiffrée pour la seule personne invitée (ECDH P-256, puis AES-256). Une clé de collègue qui change demande une confirmation.
- Au retrait d'un membre, une nouvelle clé de projet est transmise aux membres restants ; l'ancienne ne sert plus qu'à relire l'historique.

### Messages privés

- Avec un mot de passe d'équipe, un message à une personne ou à un groupe est chiffré par une clé AES-256 tirée au hasard, elle-même chiffrée pour chaque participant (ECDH P-256, avec les clés des invitations). Il est ensuite chiffré par la clé d'équipe, comme les autres.
- Un poste ne garde que les messages dont la personne est l'auteur ou un destinataire. Un ancien message encore lisible par l'équipe est rechiffré par le premier participant qui se connecte, et effacé des autres postes.
- Un destinataire dont la clé n'est pas encore connue reçoit le message quand il se connecte, après un nouvel envoi automatique.
- Non protégés : l'auteur de l'envoi, les participants, la date, et les fichiers joints, chiffrés avec la clé d'équipe.

### Signatures et droits

- Chaque personne a une clé de signature ECDSA P-256, gardée chiffrée sur son poste et incluse dans ses sauvegardes.
- Un changement dont la signature n'est pas valable est mis de côté et signalé. La première clé vue pour une personne est retenue.
- Les changements sans signature sont acceptés d'une personne qui n'a jamais signé, ou s'ils datent d'avant sa première signature. Dans un projet déjà suivi par le poste (`isLate`), un changement non signé qui arrive ensuite est mis de côté quelle que soit sa date, car une date se choisit.
- Ce qui est reçu ne dit jamais à qui il appartient : un changement de projet ne vaut que pour le dossier d'où il vient, l'identifiant d'un projet ne change pas, et l'auteur d'un élément d'équipe se lit sur ce poste (`KNOWN_TEAM_ITEMS`).
- Sans signature et d'une personne sans clé connue, un changement arrivé dans un projet déjà suivi doit au moins respecter les droits de celui qu'il nomme.
- Avant de recopier le fichier d'un document reçu, vérifier qu'il n'est pas chiffré pour un autre projet (`isSealedForOther`).
- Une nouvelle clé de projet n'est retenue que si elle vient d'un responsable du projet, ou d'un autre ordinateur de la même personne.
- Un enregistrement reçu dont une liste ou un texte est d'une autre nature est écarté (`isMalformed`) : il bloquerait toute la rubrique.
- Les droits de l'auteur d'un changement de projet sont vérifiés à la réception. Un dépassement n'est pas appliqué, et il est noté. Le Workflow n'est pas encore vérifié.
- Les droits sont jugés dans l'ordre des dates. Un changement est daté après ce dont il dépend, même si l'horloge d'un collègue avance. Quand un retardataire change ce qui a été décidé, le projet est relu en entier (`replayProject`).
- Un changement qui vise un élément encore inconnu est mis de côté jusqu'à l'arrivée de sa création.
- Le créateur d'un projet est celui que le poste connaît déjà, ou celui qu'indique l'invitation. Rien de ce qui est daté d'avant la création n'est appliqué.
- L'auteur d'un message, d'une note, d'une tâche ou d'un document ne change jamais après sa création, quel que soit le rôle de la personne. Une note ou un message ne peut pas être créé au nom d'un autre.
- Le contenu des fichiers joints n'est pas signé.

### Fichiers joints

- Projet partagé : contenu, nom et thématique chiffrés avec la clé du projet, 300 Mo au maximum par fichier. Ces fichiers s'ouvrent depuis l'application, pas depuis l'Explorateur Windows.
- Projet privé : même chiffrement, avec une clé propre au projet qui ne quitte pas le poste, sauf dans ses sauvegardes.
- Hors projet : chiffrés avec la clé d'équipe. Sans elle, une clé propre au poste la remplace ; dès que l'équipe a un mot de passe, `sealFilesForTeam` passe ces fichiers, et les anciens en clair, à la clé d'équipe.
- Fichiers ajoutés avant décembre 2026 : ils se chiffrent depuis `Réglages › Dossier partagé`, « Chiffrer les anciens fichiers », et gardent leur nom visible.

### Sauvegardes et exports

- Fichier `.enc.json` chiffré par un mot de passe propre (PBKDF2-SHA256, 600 000 itérations, AES-256-GCM). Il contient toutes les données et les clés des projets partagés.
- Pour la sauvegarde automatique, la clé dérivée est conservée dans la base locale, chiffrée comme les autres données.
- À l'import, un nombre d'itérations hors de la plage 100 000 à 1 000 000 est refusé, pour écarter un fichier modifié qui monopoliserait le processeur. Les anciens exports en clair restent importables.

## Extensions

Le guide d'écriture est dans [`extensions/LISEZMOI.md`](extensions/LISEZMOI.md). Fonctionnement :

1. `extensions/liste.js` décrit les extensions fournies : c'est la copie de leur `extension.json`, qu'une page ouverte sans serveur ne peut pas lire. `extensions/ajouts.js`, écrit par NEXUS, décrit celles ajoutées sur le poste. Ce fichier n'est ni livré ni publié.
2. Après le déverrouillage, et avant la lecture du menu, `startExtensions` charge les scripts des extensions actives. Chacun appelle `NexusAPI.extensions.register(id, setup)`.
3. `setup(nexus)` reçoit ce que NEXUS met à disposition (`createExtensionHost`) et renvoie sa rubrique. `connectExtension` crée l'onglet, la zone `global-<id>-section`, l'aide et la ligne de « Menu et rubriques ».

- Les données d'une extension sont des lignes `extension:<id>:<clé>` de `appSettings`, chiffrées comme les autres.
- Extensions coupées : `taskmda_extensions_off` de `localStorage`, où `on:<id>` note une extension activée alors qu'elle est coupée au départ (`startsOff`). Le choix du menu fait pour toute l'équipe est gardé pour une extension absente du poste.
- Le numéro de version de l'extension sert de `?v=` à ses fichiers : l'augmenter à chaque modification, dans `extension.json` et dans `liste.js`.
- `api` : version du contrat décrit dans le guide. Un changement qui casserait une extension existante demande d'augmenter `API_VERSION`.

## Modules

Tous les fichiers sont dans `js/`, avec le préfixe `taskmda-`.

### Socle

| Module | Rôle |
|---|---|
| `taskmda-team.js` | Assemblage : crée chaque module et lui donne ce dont il a besoin |
| `taskmda-libraries.js` | Chargement des bibliothèques lourdes au premier besoin |
| `taskmda-extensions.js` | Extensions : description contrôlée, chargement, activation, ajout et retrait |
| `taskmda-core-utils.js` | Fonctions utilitaires communes |
| `taskmda-api.js` | NexusAPI |
| `taskmda-crypto.js` | Chiffrement, mots de passe et clés |
| `taskmda-backup.js` | Sauvegarde automatique chiffrée |

### Application, par domaine

Dans l'ordre de chargement.

| Fichier | Rôle |
|---|---|
| `taskmda-team-base.js` | Démarrage : dépendances, identifiants de ce poste et base locale chiffrée (IndexedDB) |
| `taskmda-team-state.js` | État partagé de l'écran : projet ouvert, rubrique affichée, réglages d'affichage mémorisés sur ce poste |
| `taskmda-team-events.js` | Projets : fabrication des changements, application à l'état d'un projet et droits de lecture |
| `taskmda-team-identity.js` | Personnes : utilisateur courant, annuaire, rôles de projet, administrateurs et identité visuelle |
| `taskmda-team-folder.js` | Dossier partagé : liaison, clés de projet et chiffrement des fichiers joints |
| `taskmda-team-sync.js` | Synchronisation des projets avec le dossier partagé : envoi, lecture, relecture dans l'ordre |
| `taskmda-team-sharing.js` | Échanges d'équipe : file d'envoi, mot de passe d'équipe, signatures, droits, invitations et fichier de l'administrateur |
| `taskmda-team-views.js` | Affichage des rubriques : onglets visibles et largeur |
| `taskmda-team-ui.js` | Interface commune : chargement, thème, menu latéral, messages à l'écran, impression |
| `taskmda-team-transfer.js` | Sauvegarde, restauration et exports des données |
| `taskmda-team-catalogs.js` | Listes communes : thématiques, groupes, logiciels, liens rapides et réglages d'équipe |
| `taskmda-team-search.js` | Recherche de l'en-tête et palette de commandes |
| `taskmda-team-home.js` | Accueil : ma journée, projets, échanges et actualités |
| `taskmda-team-notifications.js` | Notifications et rappels |
| `taskmda-team-deadlines.js` | Verrous de modification, échéances, récurrences et dates |
| `taskmda-team-richtext.js` | Textes mis en forme : Markdown, nettoyage du HTML, éditeurs de description |
| `taskmda-team-rights.js` | Droits de la personne connectée dans un projet, et groupes |
| `taskmda-team-projects.js` | Projets : vues, membres, courriels et thématiques |
| `taskmda-team-project-page.js` | Page d'un projet : modification sur place, partage, statut, archivage, navigation principale |
| `taskmda-team-hierarchy.js` | Chantiers et lots d'un projet |
| `taskmda-team-notes.js` | Notes de projet et notes hors projet |
| `taskmda-team-docx.js` | Fabrication d'un fichier Word (.docx) sans bibliothèque |
| `taskmda-team-tasks.js` | Tâches : enregistrement, responsables, statuts, archivage automatique, conversion en projet ou en événement, corbeille |
| `taskmda-team-documents.js` | Documents : ouverture, aperçu, modification et rangement |
| `taskmda-team-messages.js` | Messagerie : conversations, lecture, réactions, réponses et brouillon |
| `taskmda-team-digest.js` | Reprise du contenu d'un PDF, d'un e-mail ou d'un document Word dans un texte |
| `taskmda-team-feed.js` | Fil d'info : mentions, destinataires, envoi et réception ; unités de Workflow et leurs membres, dont les validateurs des propositions |
| `taskmda-team-workflow.js` | Workflow et registre RGPD : enregistrement, partage et navigation des rubriques |
| `taskmda-team-accounts.js` | Compte : dossier, déconnexion, profil, mot de passe, mise à jour des noms |
| `taskmda-team-import.js` | Import de tâches (.json) |
| `taskmda-team-attachments.js` | Fichiers joints aux tâches et images dans les textes |
| `taskmda-team-extensions.js` | Ce que NEXUS donne aux extensions, et leur place dans la page |
| `taskmda-team-absence.js` | Verrouillage après une absence ; saisies gardées et rouvertes |
| `taskmda-team-start.js` | Dernier script : relie les boutons et les raccourcis, démarre l'application, ouvre et ferme la session |

### Partage

| Module | Rôle |
|---|---|
| `taskmda-outbox.js` | File d'attente des envois |
| `taskmda-team-exchange.js` | Lecture et écriture des échanges d'équipe, mot de passe d'équipe |
| `taskmda-shared-items.js` | Éléments « Toute l'équipe » : envoi, réception, retrait |
| `taskmda-invitations.js` | Clés personnelles, invitations aux projets et chiffrement des messages privés |
| `taskmda-signatures.js` | Signature, vérification et changements mis de côté |
| `taskmda-rights.js` | Droits de l'auteur d'un changement de projet reçu, et liste des refus |
| `taskmda-workflow-rights.js` | Droits de l'auteur d'un changement reçu de Workflow, de l'État du SI, d'une thématique ou d'un réglage d'équipe |
| `taskmda-event-order.js` | Ordre des changements d'un projet, et décision de le relire |
| `taskmda-admin-file.js` | Fichier signé de l'administrateur |
| `taskmda-list-merge.js`, `taskmda-record-merge.js` | Fusion des listes et des fiches |
| `taskmda-text-merge.js` | Fusion d'un texte écrit par deux personnes en même temps |
| `taskmda-document-storage.js` | Fichiers joints dans le dossier partagé |

### Interface commune

| Module | Rôle |
|---|---|
| `taskmda-team-shell.js` | Menu, navigation et thème clair ou sombre |
| `taskmda-ui.js` | Messages, bandeau « Annuler », fenêtres de question, enregistrement des champs |
| `taskmda-lists.js` | Barre d'outils et listes communes aux rubriques |
| `taskmda-side-sheet.js` | Fiche de droite commune (Propositions, RGPD, État du SI, Cartographie, dossiers surveillés, aide) |
| `taskmda-command-palette.js` | Recherche et commandes, `Ctrl + K` |
| `taskmda-quick-entry.js` | Saisie d'une tâche en une ligne |
| `taskmda-editor.js`, `taskmda-editor-tables.js` | Éditeur de texte enrichi (Quill), et ses tableaux |
| `taskmda-help.js` | Aide intégrée |

### Rubriques

| Module | Rôle |
|---|---|
| `taskmda-home.js`, `taskmda-my-day.js`, `taskmda-news.js` | Accueil, « Mes tâches » et « Actualités majeures » |
| `taskmda-project-screen.js`, `taskmda-project-sheet.js` | Écran et fiche d'un projet |
| `taskmda-project-members-domain.js` | Membres et rôles d'un projet |
| `taskmda-hierarchy.js` | Chantiers et lots |
| `taskmda-task-sheet.js` | Fiche d'une tâche |
| `taskmda-recurrence.js` | Tâches répétées |
| `taskmda-task-export.js`, `taskmda-tasks.js` | Exports des tâches, et export annuel Excel |
| `taskmda-agenda.js` | Calendrier |
| `taskmda-library.js` | Documents et Notes |
| `taskmda-document-versions.js` | Liste des versions d'un document : ajout, limite, suivi du fichier |
| `taskmda-items.js`, `taskmda-item-sheet.js` | Lien avec NexusAPI, et fiche d'un événement, d'un document ou d'une note |
| `taskmda-note-export.js` | Exports des notes |
| `taskmda-team-preview.js`, `taskmda-doc-editor.js`, `taskmda-document-trash.js` | Aperçu, modification du contenu, corbeille |
| `taskmda-reader.js` | Cadre de lecture commun : numéro de page, zoom, recherche, plein écran. Son zoom sert aussi au texte d'une information |
| `taskmda-pdf-reader.js`, `taskmda-word-reader.js` | Pages d'un PDF (dessinées à l'approche, texte à copier) et d'un document Word, dans ce cadre |
| `taskmda-messenger.js` | Messagerie |
| `taskmda-feed.js`, `taskmda-feed-sheet.js` | Fil d'info |
| `taskmda-proposals.js` | Propositions : règles de décision, rubrique, fiche et annonces |
| `taskmda-feed-digest-mime.js`, `taskmda-feed-digest-pdf.js` | Lecture d'un e-mail et d'un PDF, pour les reprendre dans un texte |
| `taskmda-workflow.js`, `taskmda-workflow-screen.js`, `taskmda-workflow-sheet.js` | Règles, rubrique et fiche du Workflow |
| `taskmda-workflow-exports.js`, `taskmda-workflow-sample.js` | Exports et jeu d'exemple du Workflow |
| `taskmda-si.js` | État du SI |
| `taskmda-evolutions.js` | Évolutions métier et nouveautés à trier : deux présentations d'État du SI |
| `taskmda-rgpd.js` | Registre RGPD et détection |

### Réglages et outils

| Module | Rôle |
|---|---|
| `taskmda-settings.js` | Pages des Réglages |
| `taskmda-email-generator.js` | E-mails types |
| `taskmda-file-watcher.js` | Dossiers surveillés |

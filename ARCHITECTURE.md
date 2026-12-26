# Architecture de NEXUS MDA

Document destiné aux personnes qui font évoluer l'application. Pour l'utiliser, voir le [README](README.md).

## Sommaire

- [Vue d'ensemble](#vue-densemble)
- [NexusAPI : l'accès aux données](#nexusapi--laccès-aux-données)
- [Base locale](#base-locale)
- [Synchronisation](#synchronisation)
- [Protocoles de sécurité](#protocoles-de-sécurité)
- [Modules](#modules)

## Vue d'ensemble

| Couche | Choix |
|---|---|
| Interface | HTML, CSS et JavaScript sans framework ni étape de construction ; une seule page, `taskmda-team.html` |
| Données locales | IndexedDB, chiffrée |
| Partage | Fichiers dans un dossier commun, par la File System Access API |
| Chiffrement et signatures | Web Crypto API |
| Composants tiers | Dossier `vendor/` |

Les modules de `js/` sont chargés par la page dans un ordre fixe, et `taskmda-team.js` les relie. Chaque fichier JavaScript ou CSS porte un numéro `?v=` dans la page, à augmenter à chaque modification pour que les navigateurs prennent la nouvelle version.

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
| `tasks` | `list`, `create`, `update`, `setStatus`, `archive`, `restore`, `remove`, `removeLater`, `saveStandaloneRecord` |
| `notes` | `list`, `get`, `create`, `update`, `archive`, `restore`, `remove`, `removeLater` |
| `documents` | `list`, `get`, `create`, `update`, `move`, `remove`, `removeLater` ; pour un document de projet : `trash`, `restore`, `erase`, `hide`, `show`, `listSetAside` |
| `messages` | `list`, `send`, `update`, `react`, `remove`, `removeLater` |
| `posts` (fil d'info) | `list`, `get`, `create`, `update`, `remove`, `removeLater`, `saveRecord` (annonces automatiques) |
| `calendar` | `list`, `create`, `update`, `archive`, `restore`, `remove`, `removeLater` |
| `rgpd` | `list`, `create`, `update`, `remove`, `removeLater` |
| `workflow` (et versions de logiciels) | `load`, `list`, `get`, `run`, `canEdit` |

- `removeLater` : suppression annulable, effective et partagée seulement à la fin du délai.
- `NexusAPI.subscribe` signale les changements, y compris ceux d'un autre onglet.

## Base locale

Base IndexedDB `taskmda-team-standalone`, version de schéma `DB_VERSION = 22`, définie dans `taskmda-team.js`.

| Stores | Contenu |
|---|---|
| `events`, `processedEvents` | Événements des projets, et événements déjà traités |
| `localState` | État courant de chaque projet |
| `snapshots` | Instantanés de projets |
| `globalTasks`, `globalDocs`, `globalNotes`, `globalCalendarItems` | Tâches, documents, notes et événements hors projet |
| `globalMessages`, `globalPosts` | Messagerie et fil d'info |
| `globalThemes`, `globalGroups` | Thématiques et groupes |
| `workflow*`, `softwareVersions` | Workflow et versions de logiciels |
| `rgpd*` | Registre RGPD, modèles, liens et journal |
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
  items/events/                événements, notes, documents et fiches RGPD « Toute l'équipe » *
  invitations/events/          invitations aux projets, lisibles par la seule personne invitée *
config/
  app-branding.json            réglages communs et administrateur, signés
  team-key.json                clé d'équipe, chiffrée par le mot de passe d'équipe
backups/users/<userId>/        copie des données de la personne, chiffrée par la clé de son poste
documents/                     fichiers joints
```

\* Seulement avec un mot de passe d'équipe.

## Protocoles de sécurité

Le modèle de confiance est décrit dans le [README](README.md#modèle-de-confiance), et les raisons des choix dans [`DECISIONS_SECURITE.md`](DECISIONS_SECURITE.md).

### Projets

- Une clé AES-256 par projet partagé, au format `v1-e2e-encrypted`. Elle n'est jamais écrite en clair dans le dossier, et rien n'est partagé si elle est indisponible.
- Un événement en clair est refusé dans un projet chiffré. Il reste accepté pour les anciens projets sans clé ; un ancien événement en clair déjà accepté par un poste est rechiffré.
- Un ancien fichier `shared-key.json` est signalé sans être importé ; la notification permet de le marquer comme traité.
- Un projet peut aussi se rejoindre sans invitation, par une phrase secrète facultative (PBKDF2, 100 000 itérations).

### Équipe et invitations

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
- Les changements sans signature sont acceptés d'une personne qui n'a jamais signé, ou s'ils datent d'avant sa première signature.
- Les droits de l'auteur d'un changement de projet sont vérifiés à la réception. Un dépassement n'est pas appliqué, et il est noté. Le Workflow et le remplacement de la clé d'un projet ne sont pas encore vérifiés.
- Les droits sont jugés dans l'ordre des dates. Un changement est daté après ce dont il dépend, même si l'horloge d'un collègue avance. Quand un retardataire change ce qui a été décidé, le projet est relu en entier (`replayProject`).
- Un changement qui vise un élément encore inconnu est mis de côté jusqu'à l'arrivée de sa création.
- Le créateur d'un projet est celui que le poste connaît déjà, ou celui qu'indique l'invitation. Rien de ce qui est daté d'avant la création n'est appliqué.
- Le contenu des fichiers joints n'est pas signé.

### Fichiers joints

- Projet partagé : contenu, nom et thématique chiffrés avec la clé du projet, 300 Mo au maximum par fichier. Ces fichiers s'ouvrent depuis l'application, pas depuis l'Explorateur Windows.
- Projet privé : même chiffrement, avec une clé propre au projet qui ne quitte pas le poste, sauf dans ses sauvegardes.
- Hors projet : chiffrés avec la clé d'équipe si elle existe, en clair sinon.
- Fichiers ajoutés avant décembre 2026 : ils se chiffrent depuis `Réglages › Dossier partagé`, « Chiffrer les anciens fichiers », et gardent leur nom visible.

### Sauvegardes et exports

- Fichier `.enc.json` chiffré par un mot de passe propre (PBKDF2-SHA256, 600 000 itérations, AES-256-GCM). Il contient toutes les données et les clés des projets partagés.
- Pour la sauvegarde automatique, la clé dérivée est conservée dans la base locale, chiffrée comme les autres données.
- À l'import, un nombre d'itérations hors de la plage 100 000 à 1 000 000 est refusé, pour écarter un fichier modifié qui monopoliserait le processeur. Les anciens exports en clair restent importables.

## Modules

Tous les fichiers sont dans `js/`, avec le préfixe `taskmda-`.

### Socle

| Module | Rôle |
|---|---|
| `taskmda-team.js` | Orchestrateur : base, synchronisation, projets et liaison des modules |
| `taskmda-app-init.js` | Démarrage et ouverture de session |
| `taskmda-runtime-contract.js` | Vérification des modules requis au démarrage |
| `taskmda-core-utils.js` | Fonctions utilitaires communes |
| `taskmda-api.js` | NexusAPI |
| `taskmda-crypto.js` | Chiffrement, mots de passe et clés |
| `taskmda-backup.js` | Sauvegarde automatique chiffrée |

### Partage

| Module | Rôle |
|---|---|
| `taskmda-outbox.js` | File d'attente des envois |
| `taskmda-team-exchange.js` | Lecture et écriture des échanges d'équipe, mot de passe d'équipe |
| `taskmda-shared-items.js` | Éléments « Toute l'équipe » : envoi, réception, retrait |
| `taskmda-invitations.js` | Clés personnelles, invitations aux projets et chiffrement des messages privés |
| `taskmda-signatures.js` | Signature, vérification et changements mis de côté |
| `taskmda-rights.js` | Droits de l'auteur d'un changement reçu, et liste des refus |
| `taskmda-event-order.js` | Ordre des changements d'un projet, et décision de le relire |
| `taskmda-admin-file.js` | Fichier signé de l'administrateur |
| `taskmda-list-merge.js`, `taskmda-record-merge.js` | Fusion des listes et des fiches |
| `taskmda-text-merge.js` | Fusion d'un texte écrit par deux personnes en même temps |
| `taskmda-document-storage.js` | Fichiers joints dans le dossier partagé |

### Interface commune

| Module | Rôle |
|---|---|
| `taskmda-shell.js` | Menu et navigation |
| `taskmda-ui.js` | Messages, bandeau « Annuler », fenêtres de question |
| `taskmda-theme.js` | Thème clair ou sombre |
| `taskmda-action-ui-harmonizer.js` | Boutons d'action et infobulles |
| `taskmda-lists.js` | Barre d'outils et listes communes aux rubriques |
| `taskmda-side-sheet.js` | Fiche de droite commune (RGPD, État du SI, Cartographie, dossiers surveillés, aide) |
| `taskmda-command-palette.js` | Recherche et commandes, `Ctrl + K` |
| `taskmda-quick-entry.js` | Saisie d'une tâche en une ligne |
| `taskmda-notifications.js` | Centre de notifications |
| `taskmda-editor.js`, `taskmda-editor-interop.js` | Éditeur de texte enrichi, et insertion de contenus repris |
| `taskmda-help.js` | Aide intégrée |

### Rubriques

| Module | Rôle |
|---|---|
| `taskmda-home.js`, `taskmda-my-day.js` | Accueil et « Mes tâches » |
| `taskmda-project-screen.js`, `taskmda-project-sheet.js`, `taskmda-project.js` | Écran, fiche et domaine d'un projet |
| `taskmda-project-members-domain.js` | Membres et rôles d'un projet |
| `taskmda-hierarchy.js` | Chantiers et lots |
| `taskmda-task-sheet.js`, `taskmda-task-lifecycle-domain.js` | Fiche et cycle de vie d'une tâche |
| `taskmda-recurrence.js` | Tâches répétées |
| `taskmda-task-export.js`, `taskmda-tasks.js` | Exports des tâches, et export annuel Excel |
| `taskmda-agenda.js` | Calendrier |
| `taskmda-library.js` | Documents et Notes |
| `taskmda-items.js`, `taskmda-item-sheet.js` | Lien avec NexusAPI, et fiche d'un événement, d'un document ou d'une note |
| `taskmda-note-export.js` | Exports des notes |
| `taskmda-doc.js`, `taskmda-doc-editor.js`, `taskmda-document-trash.js` | Versement et aperçu, modification du contenu, corbeille |
| `taskmda-messenger.js`, `taskmda-global.js` | Messagerie, réactions et documents cités |
| `taskmda-feed.js`, `taskmda-feed-sheet.js` | Fil d'info |
| `taskmda-feed-digest-ui.js`, `taskmda-feed-digest-editor.js`, `taskmda-feed-digest-content.js`, `taskmda-feed-digest-mime.js`, `taskmda-feed-digest-pdf.js` | Reprise du contenu d'un fichier ou d'un e-mail dans un texte |
| `taskmda-global-doc-ref-utils.js` | Références de documents dans un texte |
| `taskmda-comms-ui.js` | Accès aux rubriques de communication |
| `taskmda-workflow.js`, `taskmda-workflow-screen.js`, `taskmda-workflow-sheet.js` | Règles, rubrique et fiche du Workflow |
| `taskmda-workflow-exports.js`, `taskmda-workflow-sample.js` | Exports et jeu d'exemple du Workflow |
| `taskmda-si.js` | État du SI |
| `taskmda-cartography.js`, `taskmda-cartography-data.js` | Cartographie, et accès aux services publics |
| `taskmda-rgpd.js` | Registre RGPD et détection |

### Réglages et outils

| Module | Rôle |
|---|---|
| `taskmda-settings.js` | Pages des Réglages |
| `taskmda-admin-ui.js` | Accès aux rubriques d'administration |
| `taskmda-email-generator.js` | E-mails types |
| `taskmda-file-watcher.js` | Dossiers surveillés |
| `taskmda-via-annuaire.js` | Établissements et adresses |

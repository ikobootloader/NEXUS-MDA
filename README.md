# NEXUS MDA

> Application web de gestion de projets et de tâches collaborative et locale, sans serveur requis.

[![Version](https://img.shields.io/badge/version-3.0-blue.svg)]()
[![License](https://img.shields.io/badge/license-MIT-green.svg)]()
[![Platform](https://img.shields.io/badge/platform-Web-brightgreen.svg)]()
[![Author](https://img.shields.io/badge/author-Frédérick%20MURAT-blue.svg)]()

---

## 📋 Table des matières

- [Présentation](#-présentation)
- [Démarrage rapide](#-démarrage-rapide)
- [Fonctionnalités principales](#-fonctionnalités-principales)
- [Architecture technique](#-architecture-technique)
- [Nouveautés récentes](#-nouveautés-récentes)
- [Documentation](#-documentation)
- [Support](#-support)

---

## 🎯 Présentation

**NEXUS MDA** est une solution complète de gestion de projets, de tâches et de workflows organisationnels, conçue pour fonctionner en mode autonome ou collaboratif sans infrastructure serveur. L'application s'exécute entièrement dans le navigateur avec persistance locale et synchronisation collaborative optionnelle via dossier partagé.

### Caractéristiques distinctives

- ✅ **Aucun serveur requis** - Architecture 100% client
- 🔒 **Sécurité renforcée** - Chiffrement local AES-256-GCM
- 🤝 **Collaboration simplifiée** - Synchronisation via dossier partagé
- 📱 **Responsive** - Interface adaptative mobile/tablette/desktop
- 🎨 **Personnalisable** - Thèmes et configurations utilisateur

---

## 🚀 Démarrage rapide

### Prérequis

- Navigateur moderne : **Google Chrome** ou **Microsoft Edge** (recommandé)
- Espace de stockage local disponible (IndexedDB)
- Les dépendances frontend sont embarquées localement dans `vendor/` (pas de serveur applicatif, pas de npm)
- *(Optionnel)* Dossier partagé réseau pour collaboration

### Installation

1. **Télécharger** ou cloner le projet dans un répertoire local
2. **Ouvrir** le fichier [`taskmda-team.html`](./taskmda-team.html) dans votre navigateur
3. **Créer** votre mot de passe local lors de la première utilisation
4. *(Optionnel)* **Configurer** un dossier partagé pour activer la synchronisation

### Configuration collaborative (optionnelle)

1. Dans l'en-tête, cliquer sur **Non connecté** → **Lier un dossier**
2. Sélectionner un dossier accessible par les membres de l'équipe
3. Autoriser l'accès (File System Access API)
4. La synchronisation automatique est activée

> **Note** : La liaison au dossier est persistante et se reconnecte automatiquement au démarrage si les permissions sont valides.

---

## ⚡ Fonctionnalités principales

### 📊 Gestion de projets

- **Création** de projets solo ou collaboratifs
- **Épinglage** d'un projet en tête de la page d'accueil (personnel)
- **Cinq présentations des tâches** : tableau, liste, cartes, planning, calendrier
- **Éditeur enrichi** : insertion d'images, titres hiérarchiques (H1/H2/H3)
- **Gestion documentaire** : versionnement et association aux tâches
- **Discussion** et fil d'activité par projet

### ✅ Gestion des tâches

- **CRUD complet** avec sous-tâches et progression
- **Tâches récurrentes** : hebdomadaire, mensuelle, annuelle
- **Archivage** et restauration avec historique
- **Conversion** tâche → projet en un clic
- **Vues transverses** : consolidation multi-projets
- **Réalisée par un tiers** : dans la fiche de tâche, « Ajouter une information », avec nom du tiers optionnel (suggestions des tiers déjà utilisés), badge `Tiers : Nom` et filtre dédié pour suivre les actions portées par d'autres (échéances suivies normalement)
- **Tâches terminées** masquées, sauf dans le tableau ; le filtre `Terminées` les affiche

### 🗂️ Organisation

#### Workflow organisationnel

Vue complète de l'organisation avec :
- **Organisation** : organigramme, arbre, agents et liens d'un élément avec les autres
- **Processus** : schéma où l'on ajoute, relie et modifie les étapes ; branches, conditions, modèles et variantes
- **Tâches** : liste groupée, tableau et calendrier, avec échéances ; ajout en une ligne
- **Référentiels** : procédures, logiciels, postes, rôles et plans de contingence (gestion de crise, exercices, revues)
- **Suivi** : « À traiter » (validations, accès, fiches incomplètes), chiffres cliquables, accès aux logiciels et journal
- **Validation** : plusieurs niveaux, rôles et nombre d'accords par niveau
- **Une fiche unique**, à droite, enregistrée au fil de la saisie, avec « Annuler »

#### Cartographie

Carte interactive des structures d'accompagnement par département :
- **Sélection** d'un ou plusieurs départements sur la carte (Ctrl + clic pour en ajouter) ou dans la liste
- **Sources en direct** : guichets publics (Annuaire de l'administration) et établissements ayant un n° FINESS (API Recherche d'entreprises, complétée par le répertoire FINESS d'Opendatasoft : catégorie, téléphone, établissements sans SIRET actif) et, pour les IME, ITEP, etc., leur courriel (Annuaire de l'éducation) ; CCAS, insertion et médiation numérique (data·inclusion)
- **Dix thématiques** filtrables, plus « Autres » (panneau repliable, `Tout désélectionner`) ; nombre de structures trouvées ; recherche par nom, commune, gestionnaire ou n° FINESS
- **Fiche détaillée** : coordonnées, horaires, FINESS, SIRET, liens ViaTrajectoire (handicap), Service-public, Annuaire des entreprises, itinéraire
- **Fonds de carte** : Plan IGN, fond épuré (cours d'eau, bâti et noms de lieux, sans routes), photographies aériennes, OpenStreetMap (nécessite WebGL, sinon non proposé), axes routiers superposables
- **Import Excel ou CSV** (bouton `Données…`) avec correspondance des colonnes : ajouter des structures (géocodage des adresses) ou **compléter les fiches existantes** par n° FINESS (courriel, téléphone, site) ; **export GeoJSON**
- **Contacts des établissements pour personnes âgées** : ouvrir le lien CNSA de la fenêtre `Données…`, enregistrer la page (Ctrl + S), puis importer le fichier `.json`
- **Sous-rubrique `Base Adresse Nationale`** : recherche d'adresses, de rues, de lieux-dits et de communes (un département ou toute la France) sur la même carte ; un clic sur la carte donne l'adresse la plus proche
- **Trajet optimisé** (même sous-rubrique) : un départ et jusqu'à 15 destinations ; NEXUS calcule l'ordre de passage le plus rapide ou le plus court, avec retour au départ en option, et affiche le tracé, les étapes numérotées, les distances et les durées (hors trafic). Le trajet n'est pas enregistré
- **Coût du carburant** d'un trajet : prix moyen en temps réel des stations du département de départ, carburant et consommation modifiables (par défaut, moyenne des voitures en circulation)
- **Structures à proximité** : depuis la fiche d'une adresse, l'onglet `Structures` n'affiche que celles situées dans un rayon de 1 à 20 km (à vol d'oiseau), de la plus proche à la plus éloignée, avec les filtres par thématique ; les départements voisins touchés par le rayon sont chargés
- **Plein écran** : la rubrique occupe tout l'écran, sans en-tête ni menu ; sortie par le même bouton ou la touche Échap
- Limites : répertoire FINESS d'Opendatasoft arrêté à mai 2026 (les fiches dont le SIRET est fermé portent la mention « À vérifier ») ; contours d'outre-mer non dessinés

#### Réglages

- **Onze pages** en trois groupes : pour moi, pour l'équipe, outils ; une **recherche** mène directement à un réglage
- **Thématiques** réutilisables, partagées entre postes (création ouverte à tous, modification et suppression réservées à l'Admin application) ; les **groupes** sont ceux de Workflow › Organisation (communautés, services, groupes), partagés entre postes et utilisés pour les tâches, la messagerie et les groupes de projet
- **Versions logicielles** : registre centralisé (environnement et date d'effectivité)
- **État du SI** : rubrique dédiée présentant, pour chaque logiciel, la version en vigueur en production, recette et test, les prochaines mises en production et les évolutions en validation, les tâches ouvertes rattachées à chaque logiciel, les documents de chaque version (fichiers, liens, notes de travail), avec export PDF
- **Annuaire ESMS** : recherche PA/PH via FINESS
- **Générateur d'emails** : templates personnalisables
- **Surveillance de fichiers** : monitoring automatique

### 🔐 RGPD

- **Registre des traitements** : création, validation, archivage
- **Détection automatique** depuis contenus métier
- **Contrôles** et audits de conformité
- **Liaisons contextuelles** : projet, tâche, workflow
- **Exports** JSON/CSV pour reporting

### 📝 Collaboration

- **Membres** et invitations utilisateurs
- **Groupes** métier et utilisateurs
- **RBAC** : owner, manager, member
- **Rôles globaux** : admin application, manager workflow
- **Super-administrateur** : le compte désigné par un Admin application dans `Réglages › Personnes et droits` (reconnu par son compte, plus par son nom affiché) dispose de tous les droits sur toutes les données présentes sur son poste, y compris celles des autres utilisateurs
- **Messagerie** : personnes, groupes, toute l'équipe et discussions de projets
- **Fil d'info** : posts collaboratifs avec mentions ; diffusion ciblée vers des unités du Workflow (communautés, services, groupes), filtre « Pour mon unité », transmission d'une information d'un service à un autre avec trace de l'origine

### 📄 Gestion documentaire

- **Stockage hybride** : local (IndexedDB) ou disque partagé, chiffré pour les projets et, avec un mot de passe d'équipe, hors projet
- **Éditeur intégré** : texte, HTML, Markdown, tableur
- **Aperçu** : images, PDF, Office, texte
- **Versionnement** et métadonnées enrichies
- **Drag & drop** généralisé

### 🔔 Notifications

- **Centre de notifications** intégré
- **Alertes proactives** : mentions, affectations, validations
- **Surveillance de fichiers** : changements détectés en temps réel

---

## 🏗️ Architecture technique

### Stack technologique

- **Frontend** : HTML5, CSS3, JavaScript ES6+
- **Persistance** : IndexedDB (event-sourcing)
- **Synchronisation** : File System Access API
- **Sécurité** : Web Crypto API (AES-256-GCM)
- **Éditeur** : Quill.js
- **Graphiques** : Charting intégré
- **Tableur** : Tabulator + SheetJS

### Architecture modulaire

L'application est structurée en modules spécialisés :

#### Modules métier
- `taskmda-project.js` - Domaine projets
  - Projet notes: wrappers `escapeHtml`/`normalizeSearch` harmonises avec `taskmda-core-utils.js` (Lot 2)
- `taskmda-lists.js` - Listes Projets et Tâches, et barre commune à Calendrier, Documents, Notes, Messagerie et Fil d'info : présentations, filtres, modification sur place, action sur plusieurs éléments
- `taskmda-agenda.js` - Rubrique Calendrier : mois, semaine, année, liste et journée choisie
- `taskmda-library.js` - Rubriques Documents et Notes : listes, cartes, groupes et dépôt de fichiers
- `taskmda-item-sheet.js` - Fiche d'un événement, d'un document ou d'une note : lecture, création et modification
- `taskmda-items.js` - Lien entre `NexusAPI`, ces trois rubriques et leur fiche
- `taskmda-note-export.js` - Export des notes : page web, PDF, Word, texte
- `taskmda-project-sheet.js` - Fiche de projet : création et modification, à côté de la liste
- `taskmda-project-screen.js` - Écran projet : onglets, présentations des tâches, documents et notes, journal
- `taskmda-task-sheet.js` - Fiche de tâche : lecture, création et modification, à côté de la liste
- `taskmda-project-members-domain.js` - Domaine membres projet et RBAC projet
- `taskmda-task-lifecycle-domain.js` - Cycle de vie des tâches
- `taskmda-workflow.js` - Workflow : règles, liens, validation, accès et plans de contingence
- `taskmda-workflow-screen.js` - Rubrique Workflow : cinq parties, listes, organigramme, tâches et suivi
- `taskmda-workflow-sheet.js` - Fiche Workflow : lecture, création et modification, schéma d'un processus
- `taskmda-workflow-exports.js` - Exports Workflow : PDF, tableur et JSON
- `taskmda-workflow-sample.js` - Jeu d'exemple de Workflow
- `taskmda-messenger.js` - Messagerie : conversations, messages, recherche et brouillons
- `taskmda-feed.js` - Rubrique Fil d'info : publications, activité regroupée et filtres
- `taskmda-feed-sheet.js` - Fiche d'une information : lecture, rédaction et modification
- `taskmda-global.js` - Réactions aux messages de projet et ouverture des documents cités dans un texte
- `taskmda-global-doc-ref-utils.js` - Utilitaires refs documents inline (feed/notes)
- `taskmda-feed-digest-ui.js` - Utilitaires UI digest (mode compact/complet, resume)
- `taskmda-feed-digest-editor.js` - Import digest vers editeurs riches (notes/feed)
- `taskmda-feed-digest-mime.js` - Parsing MIME/email (EML/MSG) pour digest
- `taskmda-feed-digest-pdf.js` - Structuration/rendu digest PDF (pages, liens, markdown, extraction pdf2md)
- `taskmda-feed-digest-content.js` - Construction du rendu digest (email/pdf/autres)
- `taskmda-doc.js` - Gestion documentaire complète
- `taskmda-hierarchy.js` - Chantiers et lots d’un projet

#### Modules fonctionnels
- `taskmda-crypto.js` - Chiffrement et sécurité
- `taskmda-recurrence.js` - Tâches récurrentes
- `taskmda-notifications.js` - Centre de notifications
- `taskmda-tasks.js` - Export annuel des tâches accomplies
  - Export annuel: `formatExportDateTag` harmonise avec `taskmda-core-utils.js` (Lot 2)
- `taskmda-comms-ui.js` - Accès aux rubriques de communication
- `taskmda-admin-ui.js` - UI administration et habilitations
- `taskmda-notes-shared.js` - Composants de notes partagées
- `taskmda-via-annuaire.js` - Annuaire ESMS
- `taskmda-cartography.js` - Cartographie des structures (carte, API publiques, import de fichiers) ; réglages en tête de fichier (`CFG`, `THEMES`, `PIVOT`, `FINESS_CAT`, `NAF`, `RESEAUX`, `PRODUCTEURS`)
- `taskmda-email-generator.js` - Générateur emails
- `taskmda-file-watcher.js` - Surveillance fichiers
- `taskmda-document-storage.js` - Stockage documents

#### Modules infrastructure
- `taskmda-quick-entry.js` - Saisie d'une tâche en une ligne : lecture de la phrase et barre de saisie
- `taskmda-command-palette.js` - Palette Ctrl + K : fenêtre, liste et clavier
- `taskmda-task-export.js` - Export des tâches : agenda (ICS), tableur (CSV), JSON
- `taskmda-document-trash.js` - Retrait des documents de projet : fenêtre de choix, corbeille et documents masqués
- `taskmda-home.js` - Accueil : résumé du jour, agenda, échanges et projets
- `taskmda-my-day.js` - « Mes tâches » sur l'accueil, et rappel du jour
- `taskmda-outbox.js` - File d'attente des envois vers le dossier partagé
- `taskmda-team-exchange.js` - Messages, fil d'info et Workflow dans le dossier partagé : lecture, écriture, mot de passe d'équipe
- `taskmda-shared-items.js` - Événements, notes et documents hors projet « Toute l'équipe » : envoi, réception, retrait
- `taskmda-invitations.js` - Invitations aux projets partagés : clés personnelles, envoi, réponse
- `taskmda-list-merge.js` - Fusion des listes élément par élément
- `taskmda-record-merge.js` - Fusion champ par champ des fiches Workflow, des versions logicielles et des thématiques
- `taskmda-api.js` - **NexusAPI**, point d'accès unique aux données (projets, calendrier, fil d'info, et tâches, notes, documents et messages, de projet et hors projet) : droits, verrous, validation, enregistrement, partage et lecture en mémoire
  - `NexusAPI.tasks` : `list`, `create`, `update`, `setStatus`, `archive`, `restore`, `remove`, `removeLater` (suppression annulable) ; `NexusAPI.subscribe` signale les changements, y compris ceux d'un autre onglet
  - `NexusAPI.notes` : `list`, `get`, `create`, `update`, `archive`, `restore`, `remove`, `removeLater`
  - `NexusAPI.documents` : `list`, `get`, `create`, `update`, `move`, `remove`, `removeLater` ; pour un document de projet, `trash`, `restore`, `erase` (corbeille), `hide`, `show` (pour soi seul) et `listSetAside`
  - `NexusAPI.messages` : `list` (hors projet), `send`, `update`, `react`, `remove`, `removeLater`
  - `NexusAPI.posts` (fil d'info) : `list`, `get`, `create`, `update`, `remove`, `removeLater` ; `saveRecord` pour les annonces automatiques
  - `NexusAPI.calendar` : `list`, `create`, `update`, `archive`, `restore`, `remove`, `removeLater`
  - `NexusAPI.members` : `add`, `setRole`, `listOpenTasks`, `remove`, `removeLater` (membres d'un projet)
  - `NexusAPI.projects` : `list`, `get`, `create`, `update`, `archive`, `restore`, `remove`, `removeLater` ; `archiveForAll` et `restoreForAll` valent pour tous les membres ; `addTheme`, `removeTheme`
  - Règle : aucune rubrique n'écrit une tâche directement en base ni ne publie elle-même `CREATE_TASK`, `UPDATE_TASK` ou `DELETE_TASK`
- `taskmda-core-utils.js` - Utilitaires purs
  - Centralise aussi `matchesQuery`, `sanitizeFilenameSegment` (Lot 2)
  - Utilise aussi par `taskmda-file-watcher.js` et `taskmda-notes-shared.js` pour `escapeHtml` / `formatFileSize`
  - Centralise aussi `formatDate` pour l orchestrateur principal
  - Centralise aussi `formatDateTime(dateValue, emptyLabel)` pour projet-notes et file-watcher
  - Ajoute `createStateAccessors(state)` pour mutualiser les accesseurs d etat des modules domaine
- `taskmda-runtime-contract.js` - Contrat d'orchestration
- `taskmda-shell.js` - Shell transverse
- `taskmda-app-init.js` - Initialisation
- `taskmda-settings.js` - Écran des Réglages : pages, recherche, enregistrement immédiat
- `taskmda-backup.js` - Sauvegarde automatique chiffrée
- `taskmda-read-modal-zoom.js` - Accessibilité zoom de lecture
- `taskmda-ui.js` - Composants UI : messages, bandeau « Annuler », fenêtre de question (`ask`, `askConfirm`, `askDelete`, `tell`)
- `taskmda-theme.js` - Gestion des thèmes
- `taskmda-editor.js` - Éditeur Quill
- `taskmda-team.js` - Orchestrateur principal

### Base de données

**Nom** : `taskmda-team-standalone`
**Version du schéma** : `DB_VERSION = 22`

#### Stores principaux

| Store | Description |
|-------|-------------|
| `events` | Event-sourcing projets |
| `snapshots` | États projetés |
| `globalTasks` | Tâches transverses |
| `globalDocs` | Documents transverses |
| `globalNotes` | Notes collaboratives |
| `globalPosts` | Fil d'information |
| `workflowProcesses` | Processus métier |
| `workflowAgents` | Agents organisationnels |
| `rgpdActivities` | Registre RGPD |
| `fileWatchers` | Surveillance fichiers |

*Voir section complète dans le fichier pour liste exhaustive (40+ stores)*

### Synchronisation collaborative

#### Mécanisme

1. **Écriture locale immédiate** (IndexedDB)
2. **Réplication asynchrone** vers dossier partagé, par une file d'attente chiffrée conservée sur le poste : une modification n'en sort qu'une fois écrite dans le dossier. L'indicateur affiche le nombre de modifications en attente.
3. **Détection des changements** à l'ouverture
4. **Fusion champ par champ** : dans un projet ou une fiche Workflow, le changement le plus récent l'emporte sur tous les postes. Les listes (sous-tâches, pièces jointes, responsables, étiquettes) se fusionnent élément par élément.
5. **Projets créés avant la liaison** : l'application propose de les partager au moment de relier un dossier

#### Structure du dossier partagé

```
projects/
  <projectId>/
    events/
      <timestamp>.json
global/
  messages/events/   messages hors projet
  feed/events/       fil d'info
  workflow/events/   données Workflow et référentiels
  people/events/     nom et clé publique de chaque collègue (avec mot de passe d'équipe)
  items/events/      événements, notes et documents « Toute l'équipe » (avec mot de passe d'équipe)
  invitations/events/ invitations aux projets, lisibles par la seule personne invitée
config/
  app-branding.json
  team-key.json      clé d'équipe, chiffrée par le mot de passe d'équipe
```

#### Sécurité

- Clé partagée AES-256 par projet
- Mot de passe d'équipe facultatif (Réglages › Dossier partagé, administrateur) : messages hors projet, fil d'info et Workflow chiffrés en AES-256, clé protégée par PBKDF2 (600 000 itérations). Sans lui, ces échanges sont en clair ; les événements, notes et documents « Toute l'équipe » attendent qu'il soit choisi pour partir.
- Fichiers joints des projets partagés : contenu, nom et thématique chiffrés avec la clé du projet (AES-256, 300 Mo maximum par fichier). Ils s'ouvrent depuis l'application, pas depuis l'Explorateur Windows. Ceux ajoutés avant décembre 2026 se chiffrent depuis Réglages › Dossier partagé, « Chiffrer les anciens fichiers », et gardent leur nom visible
- Fichiers des projets privés : chiffrés de la même façon, avec une clé propre au projet qui ne quitte pas le poste, sauf dans ses sauvegardes
- Fichiers hors projet : chiffrés avec la clé d'équipe si un mot de passe d'équipe est choisi, en clair sinon
- Double chiffrement : local + transport
- Format `v1-e2e-encrypted`
- Événements en JSON clair acceptés uniquement pour les anciens projets sans clé partagée ; refusés dans un projet chiffré (un ancien événement clair déjà accepté par un poste y est re-chiffré automatiquement)
- Aucune clé partagée persistée en clair dans le dossier partagé
- Écriture partagée refusée si la clé partagée est indisponible (pas de fallback JSON en clair)
- Détection automatique des anciens fichiers `shared-key.json` avec alerte explicite, sans import de clé en clair
- Action utilisateur disponible dans les notifications: `Marquer comme traité` pour mémoriser localement les projets legacy déjà audités
- Invitations : la clé d'un projet est chiffrée pour la seule personne invitée (échange de clés ECDH P-256, puis AES-256), à l'intérieur des échanges déjà protégés par le mot de passe d'équipe, sans lequel elles sont indisponibles. Une clé de collègue qui change demande une confirmation
- Départ d'un membre : le projet passe à une nouvelle clé, transmise aux seuls membres restants ; l'ancienne ne sert plus qu'à relire l'historique. Conditions : mot de passe d'équipe choisi, projet non ouvert à tous en lecture
- Phrase secrète de projet facultative, pour rejoindre un projet sans invitation (Réglages › Dossier partagé, « Rejoindre avec une phrase secrète »)

---

## 🆕 Nouveautés récentes

### Décembre 2026

#### ✅ Projets et Tâches : même barre, même fiche
- **Une seule barre d'outils** : chercher, filtres rapides, « Filtrer », présentations, grouper et trier.
- **Dans la liste** : statut d'un projet, statut et échéance d'une tâche se changent sur place, avec « Annuler ». Glisser une tâche vers un autre jour du calendrier change son échéance.
- **Grouper** les tâches par échéance, projet, personne ou statut ; les filtrer par projet ou par personne.
- **Choisir plusieurs** (menu « … ») : changer le statut, archiver ou supprimer en une fois.
- **Fiche de projet** : elle s'ouvre à droite pour créer ou modifier. Le nom suffit ; les collègues choisis reçoivent leur invitation aussitôt.

#### ✅ Messagerie et Fil d'info
- **Messagerie** : les conversations sont à gauche, avec le dernier message, l'heure et les non lus. Les discussions de projets y figurent aussi.
- **Écrire** : Entrée envoie, Maj + Entrée va à la ligne, Ctrl + Entrée marche toujours. Chaque conversation garde son brouillon sur le poste, chiffré.
- **Retrouver** : la recherche couvre les personnes et tous les messages ; repères de jour et « Nouveaux messages » ; conversations non lues d'un clic ; conversations masquées à revoir.
- **Depuis un message** : répondre, réagir, modifier, supprimer ou créer une tâche.
- **Fil d'info** : les publications sont en blocs, l'activité automatique est regroupée en lignes. Une fiche à droite sert à lire, écrire et modifier. Rien ne part avant « Publier » ; le brouillon est gardé.
- **Filtrer le fil** par projet, tâche, personne ou destinataire. Supprimer une information s'annule pendant 8 secondes.
- **Corrections du fil** : une modification ou une suppression arrive chez les collègues, une information supprimée ne réapparaît plus, et les fichiers joints restent liés à l'information.

#### ✅ Calendrier, Documents et Notes : même barre, une seule fiche
- Même barre que Projets et Tâches : chercher, filtres rapides, « Filtrer », présentations, grouper et trier.
- **Calendrier** : mois, semaine, année ou liste, avec la journée choisie à côté. Un événement ou une échéance se glisse vers un autre jour. Un événement archivé se retrouve en bas de page et se restaure.
- **Documents** : un fichier se dépose n'importe où sur la page. Thématique modifiable dans la liste ; plusieurs documents à la fois se rangent, se téléchargent ou se suppriment.
- **Notes** : on lit et on écrit au même endroit, et tout est enregistré pendant la frappe. Les favorites restent en tête.
- **Fiche** : elle s'ouvre à droite. Chaque champ est enregistré aussitôt, avec « Annuler ».
- **Pour qui ?** « Moi seulement » ou « Toute l'équipe ». Ce qui est pour toute l'équipe passe par le dossier partagé, chiffré avec le mot de passe d'équipe ; seuls l'auteur et l'administrateur le modifient.

#### ✅ Réglages en onze pages
- **Pour moi** : profil, affichage, mot de passe et sauvegarde. **Pour l'équipe** : nom et couleurs, personnes et droits, dossier partagé, listes et règles, menu et rubriques. **Outils** : e-mails types, dossiers surveillés, établissements et adresses.
- **Recherche** : un mot courant suffit (« sombre », « excel », « clé »).
- Chaque changement est enregistré aussitôt, avec « Annuler » ; il n'y a plus de bouton « Enregistrer » à chercher.
- Les accès rapides, le menu et la durée d'archivage choisis par l'administrateur arrivent sur tous les postes reliés au dossier partagé. Les autres personnes les voient sans pouvoir les modifier, avec le nom de l'administrateur.
- Thème, largeur des pages, boutons d'action, résumés et filtre des mots grossiers sont propres à chacun.

#### ✅ Une seule fiche de tâche
- La fiche s'ouvre à droite de la liste, qui reste visible, et sert à lire, créer et modifier. Un champ changé est enregistré aussitôt ; « Annuler » suit les changements importants.
- **Créer** : le titre suffit, puis Entrée. Le projet se choisit dans la fiche. Une création abandonnée se récupère avec « Annuler ».
- **Responsables** : un seul champ accepte un membre, un agent, un groupe, un e-mail ou un nom libre.
- **Ajouter une information** : répétition, tiers, logiciel, référence interne et fiche RGPD n'apparaissent que s'ils sont remplis.
- Les flèches de la fiche passent à la tâche précédente ou suivante de la liste. Échap ferme la fiche.
- À plusieurs, seule la description est réservée pendant qu'un collègue l'écrit ; le reste de la tâche se modifie en même temps.

#### ✅ Nouvel écran projet
- Cinq onglets : Aperçu, Tâches, Documents et notes, Discussion, Équipe et réglages. L'avancement, l'échéance et « Nouvelle tâche » restent en haut ; les autres actions sont dans le menu « … ».
- **Tâches** : tableau, liste, cartes, planning ou calendrier. Une case termine la tâche, une liste change son statut, et les cartes se glissent d'une colonne à l'autre du tableau. Quatre filtres rapides, les autres sous « Filtrer ».
- **Documents et notes** : une seule liste, avec recherche, type, thématique et tri.
- **Journal** : depuis l'aperçu, l'activité du projet en phrases, par type, auteur ou période.
- Les « epics » et « features » s'appellent maintenant « chantiers » et « lots ».

#### ✅ Nouvel accueil et menu plus court
- Le menu compte huit entrées. Documents, Échanges et Organisation regroupent les autres rubriques sous des onglets et rouvrent le dernier utilisé.
- **Nouveau** crée une tâche, un projet, une note, un événement ou un message depuis n'importe quel écran.
- L'accueil résume la journée en une phrase, puis affiche mes tâches, l'agenda du jour, les derniers échanges et mes projets.
- L'en-tête garde l'essentiel : recherche, état du dossier partagé, notifications et compte. Le profil, le thème, l'aide et la déconnexion sont dans le menu du compte.

#### ✅ Départ d'un membre : la clé du projet change
- Une personne retirée d'un projet partagé ne peut plus lire ce qui y est ajouté ensuite. Les autres membres reçoivent la nouvelle clé sans rien faire.
- Un poste absent à ce moment-là demande la clé à son retour ; elle lui est envoyée dès qu'un responsable du projet est connecté.
- À prévoir : mettre tous les postes à jour avant de retirer un membre. Un poste ancien ne sait pas recevoir la nouvelle clé : l'étiquette « Application à mettre à jour » le signale dans la liste des membres, et l'application pose la question avant le retrait.
- Les fichiers ajoutés ensuite lui sont illisibles aussi. Les anciens restent à sa portée tant qu'elle a accès au dossier Windows : retirez-lui cet accès si nécessaire.

#### ✅ Rejoindre un projet partagé en un clic
- Ajouter un collègue dans les membres d'un projet partagé lui envoie une invitation, affichée en haut de tous ses écrans : « Rejoindre » ou « Décliner ». Le responsable est prévenu de la réponse.
- Condition : l'administrateur a choisi un mot de passe d'équipe (Réglages › Dossier partagé).

#### ✅ Créer une tâche en une ligne
- Barre de saisie dans la vue Tâches (tâche privée hors projet) et dans l'onglet Tâches d'un projet : `Appeler la CAF demain #droits`, puis Entrée.
- Reconnus, avec aperçu pendant la frappe ; le reste forme le titre :
  - échéance, en début ou en fin de phrase : `aujourd'hui`, `demain`, `vendredi`, `dans 3 jours`, `12/01`, `12 janvier 2027` ;
  - `#thématique` (`_` pour une espace), `@responsable`, `!urgent`, `!basse`.
- **Détails** ouvre la fiche de tâche, préremplie.

#### ✅ Tâches : retour immédiat et bouton « Annuler »
- Une tâche déplacée, réalisée, archivée ou supprimée change à l'écran sans attendre la fin de l'enregistrement. Si l'enregistrement échoue, elle revient à sa place et un message l'indique.
- Le bandeau **Annuler** (8 secondes, suspendues au survol) remplace la demande de confirmation pour archiver ou supprimer une tâche. Supprimer des projets demande toujours confirmation.
- Une suppression n'est effectuée et partagée qu'à la fin de ce délai : fermer ou recharger l'application avant conserve la tâche.
- L'import de tâches reconnaît les statuts accentués (« Terminé », « Réalisé »).

#### ✅ Projets : archiver pour soi ou pour tous
- Un projet partagé s'archive pour vous seul, ou pour tous si vous en êtes propriétaire ou manager ; les membres sont alors prévenus, avec une raison facultative. Un propriétaire ou un manager peut le restaurer.
- Un projet archivé pour tous est en lecture seule jusqu'à sa restauration. Un projet archivé pour vous seul reste modifiable.
- Les tâches d'un projet archivé sont masquées dans Tâches, « Ma journée », le calendrier et l'export, et n'envoient plus de rappel ; elles restent visibles dans le projet, et la recherche les trouve avec la mention « Projet archivé ».

#### ✅ Documents de projet : retirer sans effacer
- **Retirer de ma vue** masque un document pour vous seul. **Retirer pour tous**, réservé à son auteur et aux responsables du projet, le met à la corbeille et prévient les membres, avec une raison facultative.
- **Documents retirés**, dans la vue Documents, permet de l'ouvrir, le télécharger, le restaurer ou le réafficher.
- **Effacer définitivement** le supprime pour tous avec son fichier. Une copie déjà téléchargée par un collègue n'est pas effacée.

#### ✅ Membres d'un projet
- Un propriétaire change le rôle des autres membres dans l'onglet Équipe et réglages. Un manager peut retirer un simple membre. Le projet garde toujours au moins un propriétaire.
- Une personne retirée est prévenue et ne voit plus le projet dans l'application. Ce qu'elle a déjà téléchargé lui reste.
- Si elle a des tâches en cours dans le projet, l'application propose de les confier à un autre membre.
- Une habilitation personnalisée (Réglages) s'attribue comme un rôle. Ses droits sont ceux qu'elle avait au moment de l'attribution.

#### ✅ Messagerie et calendrier
- Supprimer ou modifier un message, archiver ou supprimer une information de calendrier : effet immédiat, avec **Annuler** pendant 8 secondes, sans confirmation.
- **Vider la conversation** la retire de votre seule vue. Vous pouvez aussi supprimer pour tous les messages que vous avez écrits.

#### ✅ NexusAPI : un seul chemin pour lire et modifier les données

- Droits, verrous et contenu vérifiés à chaque enregistrement, d'où que vienne la modification ; un refus est signalé.
- Affichage plus rapide des tâches et des compteurs ; deux onglets ouverts restent à jour l'un par rapport à l'autre.
- Accueil lisible en mode sombre et sur téléphone ; accents rétablis dans les messages et les rubriques.

#### ✅ Sauvegarde automatique restaurable

- À activer dans `Réglages › Mot de passe et sauvegarde` : choisir un mot de passe et un dossier, de préférence un lecteur réseau lui-même sauvegardé, distinct du dossier partagé.
- Une copie chiffrée par jour, mise à jour environ toutes les heures ; les 7 dernières sont conservées, puis 1 par semaine sur 4 semaines.
- Une alerte s'affiche dans l'en-tête si la copie n'a pas pu être faite ; un clic relance la sauvegarde ou l'autorisation.
- Sur un poste neuf ou un navigateur vidé : `Restaurer une sauvegarde` dès l'écran de création du mot de passe, puis choisir le fichier `nexus-mda_AAAA-MM-JJ.enc.json` le plus récent.

#### ✅ Ergonomie : clavier, menu et indicateurs

- Toutes les rubriques sont visibles dans le menu d'un poste neuf ; l'Admin peut en retirer dans `Réglages › Menu et rubriques`.
- Ctrl + K, depuis n'importe quel écran : chercher (projets, tâches, documents, notes, messages, calendrier, fil d'info), ouvrir une rubrique ou créer. Une phrase comme `Appeler la CAF demain #droits` propose directement la tâche ; Ctrl + Entrée la crée dans tous les cas. Dans un éditeur de texte, Ctrl + K garde sa fonction de lien, et Tab permet d'en sortir.
- `Réglages › Mon profil` liste les identités que le poste reconnaît comme les vôtres, s'il y en a plusieurs : retirez celles d'un collègue.
- L'accueil affiche « Mes tâches » : celles en retard, du jour, des 7 prochains jours et sans échéance, à cocher ou à ouvrir sur place. Une tâche de projet sans responsable y figure chez son auteur ; les tâches suspendues n'y figurent pas.
- Un seul rappel par jour résume mes tâches en retard, du jour et du lendemain, dans les notifications ; il ouvre l'accueil.
- Rubrique Tâches, bouton « Exporter » : les tâches affichées ou les miennes, vers un agenda (`.ics`), un tableur (`.csv`) ou un autre logiciel (`.json`). Le fichier n'est pas chiffré.
- L'avancement d'un projet correspond à la part de ses tâches terminées ; le planning et le calendrier du projet distinguent les tâches terminées des retards.

#### ✅ Rubrique « Cartographie »

- L'application autonome `carto-structures-mda` est intégrée nativement : entrée `Cartographie` dans la navigation, mêmes fonctionnalités, thème clair/sombre et affichage mobile de NEXUS.
- Les structures importées par CSV sont conservées dans la base chiffrée du poste et incluses dans l'export JSON. Elles ne sont pas partagées entre postes.
- Les imports déjà présents dans l'ancienne application sont repris à la première ouverture, si le navigateur est le même.
- Rubrique à placer dans le menu, ou à masquer, dans `Réglages › Menu et rubriques`.

#### ✅ Workflow : droits, liens et rapidité

- Toute écriture est vérifiée au même endroit : sans droit d'édition, rien n'est modifié. Exception prévue : un approbateur désigné peut valider un processus.
- Le droit de modifier Workflow et l'État du SI se donne par la case « Peut modifier Workflow et l'État du SI » de la fiche agent (rubrique Droits), cochée par une personne qui a déjà ce droit. L'intitulé du poste ne donne aucun droit. Les fiches plus anciennes gardent celui qu'elles avaient, à retirer en décochant la case. Dans la liste des agents, l'étiquette « Peut modifier Workflow » signale les fiches concernées.
- Supprimer un élément demande confirmation, annonce ce qui sera supprimé en même temps et retire les liens vers lui.
- Deux personnes peuvent modifier la même fiche : leurs changements sont réunis, même si la fiche était restée ouverte.
- Un changement de statut (tâche, modèle, processus) s'affiche aussitôt et peut être annulé pendant 8 secondes, sauf si l'élément a été modifié entre-temps.
- Déclencher ou clore une crise est inscrit au journal du plan de contingence.
- Une demande d'habilitation se crée en brouillon ou soumise ; le bénéficiaire se choisit par son nom.
- Les données Workflow partagées, dont les coordonnées des agents, sont écrites non chiffrées dans le dossier partagé, sauf si un mot de passe d'équipe est choisi.

#### ✅ Workflow : statuts en français, Journal lisible

- Statuts, priorités, criticités et validations s'affichent en français dans toutes les vues, fiches et exports PDF du Workflow (processus, modèles, tâches, Kanban, Gouvernance, Contingence). Les données enregistrées sont inchangées.
- Dans les fiches, Statut, Criticité et Priorité se choisissent dans une liste au lieu d'une saisie libre ; une ancienne valeur saisie librement reste proposée.
- Journal : action en clair, nom de l'élément concerné et de l'auteur, sans identifiant technique ni JSON.
- Postes par défaut : ils ne sont plus créés en double, et les doublons déjà présents sont supprimés automatiquement à l'ouverture du Workflow (les agents concernés sont rattachés au poste conservé ; les postes saisis à la main ne sont jamais touchés).

#### ✅ Sécurité : export chiffré, super-admin par compte, projets chiffrés protégés

- L'export JSON est chiffré par un mot de passe d'export (fichier `…enc.json`) ; l'import le demande et ne modifie rien en cas d'erreur ou d'annulation.
- Le super-admin est désigné par compte dans `Réglages › Personnes et droits` (liste d'utilisateurs) ; se renommer ne donne plus aucun droit. Migration automatique pour l'Admin application qui portait le nom de super-admin configuré.
- Un événement en JSON clair déposé dans le dossier d'un projet chiffré est ignoré.

#### ✅ Fil d'info : diffusion ciblée par unité et transmission entre services

- Les unités de diffusion sont les communautés, services et groupes de `Workflow › Organisation` ; un utilisateur en est membre via sa fiche agent (lien utilisateur ou nom identique au handle).
- Champ `Destinataires` dans l'éditeur du fil : sans unité, l'information est publique ; avec des unités, elle n'apparaît qu'à leurs membres (unités incluses comprises : cibler une communauté touche tous ses services et groupes), à l'auteur, aux personnes mentionnées et au super-admin.
- Filtre « Pour mon unité » ; notification à la réception d'une information adressée à l'une de ses unités.
- Bouton `Transmettre` : republie l'information vers d'autres unités, avec un commentaire facultatif et la mention « Transmis par … — information d'origine : … ».
- Important : il s'agit d'un filtre d'affichage, pas d'une confidentialité (les fichiers du dossier partagé restent lisibles). Une publication modifiée après envoi n'est pas resynchronisée sur les autres postes.

#### ✅ Rubrique « État du SI »

- Nouvelle entrée `État du SI` dans la navigation : vue synthétique des versions logicielles pour un public non technique.
- Indicateurs clés (logiciels suivis, en production, mises en production sous 30 jours, évolutions en validation) et tableau `Logiciel × Production / Recette / Test` avec version en vigueur, date d'effectivité et version à venir.
- Saisie (modale `Nouvelle version`) réservée aux Admins application et managers Workflow ; consultation pour tous.
- Mêmes données que Workflow › Référentiels › Logiciels, désormais enrichies de l'environnement et de la date d'effectivité.
- Tâches rattachées : information `Logiciel concerné` (optionnelle, avec suggestions) dans la fiche de tâche, pour les tâches projet comme hors projet. Chaque ligne logiciel affiche ses tâches ouvertes (ni suspendues, ni terminées, ni archivées), cliquables, et un bouton `+ Tâche` qui crée une tâche hors projet déjà rattachée.
- Documents de version : chaque version (case Production / Recette / Test ou ligne de l'historique) peut recevoir des fichiers (versés dans la rubrique `Documents`, thème `État du SI`), des liens web et des notes de travail datées. Ajout et retrait par les mêmes profils que la saisie des versions ; consultation et téléchargement pour tous. Retirer un fichier ou supprimer une version ne supprime pas le fichier de `Documents`.
- Bouton `Export PDF` : document A4 paysage de l'état global (indicateurs, tous les logiciels quels que soient la recherche et le filtre, versions par environnement, versions à venir, tâches ouvertes), via la fenêtre d'impression du navigateur (`Enregistrer en PDF`).

#### ✅ Accès rapides sur la page d'accueil

- Les liens d'accès rapide paramétrés dans `Réglages` apparaissent sur l'accueil.
- 6 liens visibles au maximum, bouton `+N autres` pour afficher le reste ; rangée masquée s'il n'y a aucun lien.
- Ouverture dans un nouvel onglet ; catégorie et description en infobulle.

#### ✅ Fichiers glissés-déposés dans le texte d'une tâche

- Un fichier déposé dans la description d'une tâche devient une pièce jointe de la tâche et reste visible dans le texte après réouverture : image affichée, autre document sous forme de lien `📎 nom`.
- Le lien ouvre le fichier, et le bloc « Documents » de la fiche liste toutes les pièces jointes, même si leur lien a été retiré du texte.
- Un fichier déposé ailleurs sur la fiche est joint sans modifier le texte.
- Nécessite un dossier partagé lié pour les documents (sans dossier, seules les images sont insérées dans le texte).

#### ✅ Calendrier : tâches étalées sur toute leur période

- Une tâche dont l'échéance est une période (début → fin) apparaît sur chaque case du calendrier entre ces deux dates, avec les mêmes informations et couleurs que le jour d'échéance.
- S'applique au calendrier transverse (vues Mois, Liste, Année) et au calendrier des projets (Tâches › Calendrier, y compris le filtre par jour).
- Les échéances au mois/à l'année et les tâches récurrentes restent affichées sur leur date d'échéance.

#### ✅ Projet épinglé en tête de l'accueil

- Icône punaise sur les cartes de la liste Projets, et bouton `Épingler` dans l'en-tête d'un projet.
- Le projet épinglé s'affiche en premier dans « Mes projets », sur l'accueil, même s'il ne fait pas partie des plus récents.
- Un seul projet épinglé à la fois ; épinglage personnel, conservé dans l'export JSON.

#### ✅ Tâches réalisées par un tiers

- Case `Réalisée par un tiers` dans la création/édition d'une tâche (projet ou hors projet).
- Champ optionnel `Tiers` (saisie libre) proposé quand la case est cochée, avec suggestions des tiers déjà utilisés ; le nom est trouvable via la recherche des tâches.
- Badge `Tiers : Nom` (ou `Tiers`) sur les cartes, la liste, le tableau et la fiche de la tâche.
- Filtre `Réalisation` (par l'équipe ou par un tiers), sous « Filtrer », dans Tâches et dans les projets.
- Indépendant du statut : l'avancement du tiers reste suivi (À faire, En cours, Suspendu, Terminé), et les échéances déclenchent rappels et relances comme pour toute tâche.

#### ✅ Identité du super-admin configurable

- Le super-administrateur se choisit dans `Réglages › Personnes et droits` (réservé aux Admins application).
- Le nom est enregistré dans la configuration applicative : poste local, export JSON et dossier partagé (appliqué à tous les postes connectés).
- Repli sur `Frédérick MURAT` si aucune configuration n'est disponible.
- Correctif : sur un poste neuf, la configuration partagée existante n'est plus écrasée par la configuration générée par défaut.

#### ✅ Super-administrateur natif

- L'utilisateur dont le nom affiché est `Frédérick MURAT` (casse/accents ignorés) est reconnu super-administrateur sans dépendre de l'identifiant admin enregistré.
- Droits recouvrés automatiquement après perte des données navigateur et rechargement d'un export JSON.
- Il est admin application et propriétaire de fait de tous les projets locaux ; il peut modifier/supprimer tâches, notes (y compris privées), documents, messages et posts des autres utilisateurs, ainsi que le workflow et le RGPD.
- Limites : uniquement les données présentes et déchiffrables sur son poste ; les verrous d'édition concurrente restent respectés.
- ⚠️ Identification par nom affiché : tout utilisateur qui se renomme ainsi obtient ces droits sur son poste.

### Juin 2026

#### ✅ Statuts de présence mieux différenciés

- `En ligne` reste en vert.
- `Actif récemment` est désormais affiché avec une teinte ambre distincte.

#### ✅ Intitulé de la liste discussion projet clarifié

- Le panneau latéral affiche désormais `Membres du projet` au lieu de `Membres actifs`.

#### ✅ Libellés de présence clarifiés dans la discussion projet

- L'utilisateur courant reste marqué `En ligne`.
- Les autres membres sont affichés `Actif récemment` quand leur statut provient de l'activité du fil.

#### ✅ Présence cohérente dans la discussion projet

- L'utilisateur actuellement connecté apparaît désormais `En ligne` dans la liste des membres actifs du projet.

#### ✅ Alignement visuel du bouton projet `Réalisé`

- Le bouton `Réalisé` des cartes projet reprend désormais la même palette visuelle que celui des cartes tâche.

#### ✅ Pagination du Fil d'info transverse

- Le Fil d'info dispose maintenant d'une pagination dédiée sous la liste.
- La page revient automatiquement au début lors d'une recherche, d'un tri ou d'un changement de filtre.

#### ✅ Correctif encodage badge de visibilité

- `js/taskmda-core-utils.js` corrige le libellé du badge `Privée` et les textes associés de visibilité.
- Impact utilisateur : le badge de visibilité des cartes de tâche ne présente plus de mojibake.

### Mai 2026

#### ✅ Refactor accessors d etat mutualises (phase 1)

- Ajout de `createStateAccessors(state)` dans `js/taskmda-core-utils.js`.
- Delegation des wrappers dupliques `getCurrentUser` / `getCurrentProjectId` / `getCurrentProjectState` dans:
  - `js/taskmda-project-members-domain.js`
  - `js/taskmda-task-lifecycle-domain.js`
  - `js/taskmda-app-init.js`
  - `js/taskmda-doc.js`
- Aucun changement fonctionnel attendu: appelants inchanges, fallback local conserve.

#### ✅ Refactor normalisation workflow harmonisee

- `js/taskmda-workflow.js`:
  - `normalizeText(...)` (graph) et `normalize(...)` (module principal) deleguent vers `TaskMDACoreUtils.normalizeSearch(...)`.
  - fallback local conserve pour eviter toute regression liee a l ordre de chargement.

#### ✅ Refactor thematiques notes projet/global factorisees

- `js/taskmda-team.js`:
  - ajout de `getNoteThemeLabels(note)` comme helper local unique.
  - `getProjectNoteThemeLabels(...)` et `getGlobalNoteThemeLabels(...)` reutilisent ce helper (aucun changement d appelants).

#### ✅ Refactor caret inline notes unifie

- `js/taskmda-team.js`:
  - `placeCaretAtEnd(...)` reutilise `placeCaretAtEndOfElement(...)`.
  - `placeCaretAtEndOfElement(...)` delegue au runtime notes inline quand disponible, avec fallback local conserve.

#### ✅ Refactor bindGlobalNav mutualise admin/comms

- `js/taskmda-admin-ui.js`:
  - expose `bindGlobalNavWithOptions(options, buttonId, view)` pour la navigation globale.
- `js/taskmda-comms-ui.js`:
  - reutilise ce helper quand disponible, avec fallback local pour robustesse.

#### ✅ Refactor setActivityPage runtime mutualise

- `js/taskmda-team.js`:
  - extraction d un setter unique `setActivityPageState(value)`.
  - reutilisation dans les runtimes navigation projet et filtres activite.

#### ✅ Refactor setGlobalNotesPage runtime mutualise

- `js/taskmda-team.js`:
  - extraction d un setter unique `setGlobalNotesPageState(value)`.
  - reutilisation dans les runtimes filtres notes globales (`setGlobalNotesPage`) et notes globales (`setPage`).

#### ✅ Refactor focus notes runtime mutualise

- `js/taskmda-team.js`:
  - extraction de `setGlobalNotesFocusNoteIdState(value)` et `setProjectNotesFocusNoteIdState(value)`.
  - reutilisation dans les runtimes notes (`setGlobalNotesFocusNoteId`, `setFocusNoteId`, `setProjectNotesFocusNoteId`).

#### ✅ Refactor feed filter mode runtime mutualise

- `js/taskmda-team.js`:
  - extraction de `setGlobalFeedFilterModeState(value)` pour normaliser le filtre feed.
  - reutilisation dans les runtimes feed/comms (`setGlobalFeedFilterMode`, `setFeedFilterMode`).

#### ✅ Refactor feed sort mode runtime normalise

- `js/taskmda-team.js`:
  - ajout de `setGlobalFeedSortModeState(value)` pour contraindre le tri feed a `asc`/`desc`.
  - reutilisation dans le runtime comms (`setFeedSortMode`).

#### ✅ Refactor feed focus runtime mutualise

- `js/taskmda-team.js`:
  - extraction de `setGlobalFeedFocusPostIdState(value)`.
  - reutilisation dans le runtime `TaskMDAGlobalFeed` (`setGlobalFeedFocusPostId`).

#### ✅ Refactor recherche globale runtime mutualisee

- `js/taskmda-team.js`:
  - extraction de `setGlobalSearchQueryState(value)`.
  - reutilisation dans `TaskMDAHeaderSearch` (`setGlobalSearchQuery`) et dans les resets de session/navigation.
  - correctif de regression applique: setter converti en fonction hoistee pour eviter une erreur d initialisation au chargement.

#### ✅ Refactor filtres notes projet runtime mutualises

- `js/taskmda-team.js`:
  - extraction de `setProjectNotesSearchQueryState(value)` et `setProjectNotesFilterModeState(value)`.
  - reutilisation dans `TaskMDAProjectNotesFiltersUI` (`setProjectNotesSearchQuery`, `setProjectNotesFilterMode`).

#### ✅ Refactor setters tableur runtime mutualises

- `js/taskmda-team.js`:
  - extraction de `setDocSpreadsheetColumnsState(value)` et `setDocSpreadsheetSheetNameState(value)`.
  - reutilisation dans `TaskMDADocEditorUI` (`setSpreadsheetColumns`, `setSpreadsheetSheetName`).

#### ✅ Refactor focus modal note globale mutualise

- `js/taskmda-team.js`:
  - extraction de `setGlobalReadModalNoteIdState(value)`.
  - reutilisation dans `TaskMDAGlobalNotesReadModalContent` (`setGlobalReadModalNoteId`).

#### ✅ Refactor filtre thematique notes globales mutualise

- `js/taskmda-team.js`:
  - extraction de `setGlobalNotesThemeFilterState(value)`.
  - reutilisation dans `TaskMDAGlobalNotesFiltersUI` (`setGlobalNotesThemeFilter`).

#### ✅ Refactor etat feed runtime mutualise

- `js/taskmda-team.js`:
  - extraction de `setGlobalFeedMentionCatalogCacheState(value)`.
  - reutilisation dans `TaskMDAGlobalFeed` (`setGlobalFeedMentionCatalogCache`).
  - simplification de `setGlobalFeedFilterMode` en reference directe vers `setGlobalFeedFilterModeState`.

#### ✅ Refactor setters reactions messages mutualises

- `js/taskmda-team.js`:
  - extraction de `setProjectReactionPickerMessageIdState(value)` et `setGlobalReactionPickerMessageIdState(value)`.
  - reutilisation dans `TaskMDAMessageReactionsOutsideUI` (`setProjectReactionPickerMessageId`, `setGlobalReactionPickerMessageId`).

#### ✅ Refactor setters calendrier global mutualises

- `js/taskmda-team.js`:
  - extraction des setters d etat `selectedDay/selectedMonth/viewMode/controlsExpanded/editingItemId`.
  - reutilisation dans `TaskMDAGlobalCalendar` (state runtime).

#### ✅ Refactor setters docs globales mutualises

- `js/taskmda-team.js`:
  - extraction de `setDocBindingInlineSavingState(value)`, `setCurrentDocBindingContextState(value)` et `setCurrentDocBindingCanEditState(value)`.
  - reutilisation dans `TaskMDAGlobalDocs` (state runtime).

#### ✅ UI notes: fond bloc documents lies

- `js/taskmda-global-notes-card-builder.js`:
  - ajout de la classe `note-linked-docs-block` sur le bloc "Documents lies".
- `css/taskmda-team.css`:
  - ajout d un background + bordure + radius pour ce bloc (clair/sombre).
  - meme habillage applique en lecture modale sur `#project-note-read-links` et `#global-read-links` (uniquement quand non vides).

#### ✅ Refactor setActivityPage unifie complet

- `js/taskmda-team.js`:
  - `setActivityPage(page)` delegue desormais a `setActivityPageState(page)`.
  - `setActivityPageState` est defini en fonction hoistee pour garantir un appel robuste.

#### ✅ Refactor filtres notes globales mutualises

- `js/taskmda-team.js`:
  - extraction des setters dedies `scope/origin/sort/tab` pour les notes globales.
  - reutilisation dans le runtime `TaskMDAGlobalNotes` pour eviter les affectations inline dupliquees.

#### ✅ Refactor recherche notes globales mutualisee

- `js/taskmda-team.js`:
  - extraction de `setGlobalNotesSearchQueryState(value)`.
  - reutilisation dans le runtime `TaskMDAGlobalNotes` (`setSearchQuery`).

#### ✅ Refactor selection multiple notes globales mutualisee

- `js/taskmda-team.js`:
  - extraction des helpers d etat de selection multiple (mode + add/remove/clear).
  - reutilisation dans le runtime `TaskMDAGlobalNotes` pour remplacer les lambdas inline.

#### ✅ Revue de code: suppression d un doublon d orchestration

- Suppression de definitions dupliquees de `discoverAndLoadExistingProjects` et `renderProjectGroups` dans `js/taskmda-team.js`.
- Conservation de la version robuste (chargement avec stats, gestion legacy et reconstruction locale).
- Effet attendu: moins d entropie et moins de risque de divergence comportementale.

#### ✅ Refactor Lot 1: orchestrateur aminci (groupes projet)

- Déplacement du rendu des groupes projet (`renderProjectGroups`) dans le module domaine `js/taskmda-project-members-domain.js`.
- `js/taskmda-team.js` conserve une délégation légère vers le runtime domaine.
- Déplacement du rendu des groupes utilisateurs projet (`renderProjectUserGroups`) dans le même module domaine.
- Déplacement du rendu des invitations projet (`renderProjectInvitations`) dans le même module domaine.
- Déplacement du rendu des membres projet (`renderProjectMembers`) dans le même module domaine.
- Déplacement du rendu des thématiques projet (`renderProjectThemes`) dans le même module domaine.
- Déplacement du rendu de la matrice des droits projet (`renderProjectPermissionMatrix`) dans le même module domaine.
- Déplacement du rendu des sélecteurs de rôles projet (`renderProjectRoleSelectors`) dans le même module domaine.
- Déplacement de l’autocomplétion annuaire des membres (`renderMemberDirectoryAutocomplete`) dans le même module domaine.
- Déplacement de l’action de bascule du détail des droits (`toggleProjectPermissionDetails`) dans le même module domaine.
- Déplacement des listeners DOM de collaboration projet dans `bindDom()` du même module domaine.
- Déplacement des listeners d’onglets de réglages projet (`overview/members/collab/themes/permissions/structure`) dans `bindDom()` du même module domaine.
- Déplacement de la logique `setProjectSettingsTab` dans le même module domaine (avec délégation/fallback côté orchestrateur).
- Déplacement de la logique d’attribution des rôles assignables (`getAssignableProjectRolesForUser`) dans le même module domaine.
- Réduction des wrappers globaux pass-through restants (`removeProjectMember`, `selectUserGroup`, `deleteUserGroup`) en délégations directes runtime.
- Suppression des wrappers pass-through `invitations/groupes/thématiques` côté orchestrateur avec délégation runtime directe et exposition `window.*` minimale.
- Suppression de doublons consécutifs d’appels `refreshLinkedPendingSummaries()` dans l’orchestrateur.
- Suppression d’un doublon d’appel `populateProjectDeadlineForm('project', null)` dans l’ouverture de la modale nouveau projet.
- Suppression des derniers wrappers de rendu collaboration restants (`renderProjectRoleSelectors`, `renderProjectMembers`, `renderProjectUserGroups`, `renderProjectPermissionMatrix`) au profit d’appels runtime directs.
- Correctif de compatibilité: ré-exposition `window.deleteProjectGroup` pour les actions inline `onclick` des cartes de groupes.
- Factorisation du rendu collaboration projet via un helper unique `renderProjectCollaborationPanels(...)` pour éviter les blocs de délégation répétés.
- Suppression de wrappers one-liner morts côté orchestrateur dans le périmètre notes globales (bulk/favoris), avec conservation des points d’entrée `window.*` actifs.
- Suppression du wrapper local `closeGlobalNotesBulkExportModal` avec délégation runtime directe.
- Suppression des wrappers locaux `openGlobalFeedReference` / `openGlobalFeedPost` au profit d’appels runtime directs (incluant `window.*`).
- Suppression de wrappers feed non utilisés (`refreshGlobalFeedFilterButtons`, `renderGlobalFeedSummary`) et inline de `publishGlobalFeedPost` dans le binding `TaskMDACommsUI`.
- Suppression du wrapper local `openGlobalFeedPostReadModal` avec exposition `window.*` directement branchée au runtime.
- Suppression de wrappers notes/fédération non utilisés (`buildGlobalNoteCardHtml`, `buildGlobalHubProjectNoteRef`, `parseGlobalHubProjectNoteRef`, wrapper local `openGlobalHubAggregatedNoteRead`) avec exposition runtime directe conservée.
- Suppression du wrapper one-liner local `publishGlobalFeedDigestFromFiles`; délégation inline directement dans le binding `TaskMDACommsUI`.
- Suppression du wrapper mort `resolveLinkedDocsForFeedPost` et remplacement de `window.openGlobalFeedReference` / `window.openGlobalFeedPost` par des fonctions nommées locales réutilisables (scope dépendances fiabilisé).
- Harmonisation de `window.openGlobalFeedPostReadModal` et `window.openGlobalHubAggregatedNoteRead` vers des fonctions nommées locales (même stratégie de délégation runtime).
- Factorisation des expositions `window.*` pass-through (notes/feed/actions lecture projet/calendrier/docs) via un helper unique `exposeRuntimeActionsToWindow(...)` pour réduire le volume répétitif côté orchestrateur.
- Harmonisation Lot 2: `normalizeSearch` du module projet-notes (`js/taskmda-project.js`) délègue désormais à `TaskMDACoreUtils.normalizeSearch` (avec fallback local et `trim` conservé).
- Harmonisation Lot 2: `escapeHtml` du module projet-notes (`js/taskmda-project.js`) délègue désormais à `TaskMDACoreUtils.escapeHtml` (avec fallback local conservé).
- Micro-factorisation Lot 2: simplification de `buildUnifiedCardHtml` (module projet-notes) avec variable locale `noteIdRaw` pour éviter les conversions répétées.
- Micro-factorisation Lot 2: simplification de `defaultProjectActionsRenderer` avec `noteIdRaw` centralisé avant échappement.
- Micro-factorisation Lot 2: simplification de `buildUnifiedCardHtml` avec variable locale `createdByRaw` pour éviter les conversions répétées de l’auteur.
- Micro-factorisation Lot 2: pré-normalisation locale des IDs de tâches liées (`linkedTaskIdsNormalized`) dans `buildUnifiedCardHtml`.
- Micro-factorisation Lot 2: extraction de `authorLabel` et `createdAtLabel` dans `buildUnifiedCardHtml` pour alléger le template.
- Micro-factorisation Lot 2: extraction de la logique de blob de recherche vers `buildNoteSearchBlob(...)` dans `renderUnifiedNotesList`.
- Lot 3 (phase 1): optimisation du rendu des notes projet (`js/taskmda-team.js`) avec `rerenderProjectNotesViewIfActive(...)` pour éviter les rerenders complets quand l’onglet actif n’est pas `notes`.
- Lot 3 (phase 2): `toggleProjectNoteFeedPublish` applique un patch incrémental d’une seule carte quand les filtres le permettent, avec fallback automatique sur rerender complet.
- Lot 3 (phase 3): `renderProjectNotes(...)` diffère le rendu complet quand l’onglet actif n’est pas `notes`, tout en conservant la mise à jour des options de liaison.
- Lot 3 (phase 4): consolidation des gardes de rendu via helper commun `isProjectNotesViewActive()` pour fiabiliser la logique incrémentale.
- Lot 3 (phase 5): factorisation du contexte de rendu des notes dans `buildProjectNotesRenderContext(...)` pour mutualiser les calculs entre rendu complet et patch carte.
- Lot 3 (phase 6): micro-optimisation de `renderProjectNotes(...)` en retardant la construction du contexte tant que le renderer Notes n’est pas confirmé disponible.
- Lot 3 (phase 7): le patch incrémental de carte réutilise le contexte de la vue filtrée (`visibleNotes`) pour limiter les recalculs et éviter les divergences.
- Lot 3 (phase 8): extraction du helper `filterVisibleProjectNotes(...)` pour unifier le filtrage thématique entre rendu complet et patch incrémental.
- Lot 3 (phase 9): suppression d’une lecture redondante des notes dans le patch incrémental (`notesAll` réutilisé pour recherche + filtrage).

#### ✅ Annuaire ESMS: recherche par numéro FINESS dans le champ texte

- Le champ de recherche ESMS accepte explicitement un numéro FINESS (ex: `010780521`).
- Une recherche directe FINESS (`nofinesset` / `nofinessej`) complète le filtrage départemental pour fiabiliser la remontée de l'établissement ciblé.

#### ✅ Bouton général projet contextuel

- Le bouton `Nouvelle tâche` dans un projet s'adapte à l'onglet actif:
- `Notes` ouvre `Nouvelle note`, `Documents` ouvre l'ajout de document, `Discussion` place le focus sur le composeur, sinon création de tâche.

#### ✅ Fil d'info: fallback de titre intelligent

- Si un post du fil n'a pas de titre, l'UI affiche en priorité le titre de la tâche référencée, sinon celui du projet référencé.

#### ✅ Référence interne (projets et tâches)

- Ajout du champ `Référence interne` dans les modales de création/édition des projets.
- Ajout du champ `Référence interne` dans la modale de création/édition des tâches.
- Persistance de la valeur dans les données projet/tâche pour index métier personnalisé.

#### ✅ Export annuel des tâches accomplies (Excel)

- Rubrique `Tâches` : ajout d un bouton `Export accomplies (Excel)`
- Export `.xlsx` annuel des tâches accomplies (projets + hors projet)
- Filtrage par année saisie (`YYYY`) et feuille tableur prête pour exploitation

### Avril 2026

#### 🗂️ Surveillance de fichiers

Nouveau module complet de monitoring automatique :
- Observateurs configurables par dossier
- Polling automatique (30s à 1h)
- Détection création/modification/suppression
- Support multi-formats (Excel, Word, PDF, CSV, images)
- Mode récursif pour sous-dossiers
- Notifications temps réel
- Historique complet avec filtres

#### 📧 Générateur d'emails

Templates personnalisables avec :
- Variables dynamiques (`{{app_name}}`, `{{user_name}}`, etc.)
- Éditeur riche HTML
- Export HTML/texte
- Ouverture `mailto:` pré-remplie

#### 📝 Notes collaboratives

Rubrique dédiée avec :
- Notes privées vs transverses
- Éditeur riche (Quill)
- Favoris et export HTML/ZIP
- Publication dans le fil d'info
- Sélection multiple et actions groupées

#### 📊 Suivi du Workflow

- Tâches, processus et plans de contingence en chiffres ; un clic ouvre la liste correspondante
- Répartitions par statut, priorité, service et personne (8 premières)
- Passages à surveiller entre les étapes, évolution sur une semaine
- Export des validations, des accès et de la synthèse des processus pour tableur

#### 🎨 Harmonisation UX

- Mode d'affichage boutons (icône/texte/mixte)
- Infobulles harmonisées
- Fermeture modale au clic externe
- Édition inline généralisée
- Couleur chrome personnalisable

---

## 📚 Documentation

| Document | Description |
|----------|-------------|
| [`CHANGELOG.md`](CHANGELOG.md) | Historique des versions |
| [`DECISIONS_SECURITE.md`](DECISIONS_SECURITE.md) | Décisions de sécurité et leurs raisons |
| [`CONNEXIONS_RUBRIQUES.md`](CONNEXIONS_RUBRIQUES.md) | Liens entre rubriques : état des lieux et plan |

---

## 🔒 Sécurité

### Chiffrement

- **Algorithme** : AES-256-GCM
- **Dérivation clés** : PBKDF2-SHA256, 600 000 itérations (comptes existants migrés au déverrouillage)
- **Mot de passe** : 8 caractères minimum pour tout nouveau mot de passe
- **Zero-knowledge** : données chiffrées en transit et au repos

### Modèle de confiance (dossier partagé)

- Tout membre qui se connecte au dossier partagé peut y écrire : la sécurité de la collaboration repose sur les droits d'accès à ce dossier.
- Les projets sont chiffrés par une clé partagée entre leurs membres ; un membre peut techniquement écrire au nom d'un autre (pas de signature individuelle).
- Retirer un membre ferme le projet dans son application et change la clé du projet (conditions : voir « Départ d'un membre », plus haut) ; ce qu'il a déjà reçu lui reste lisible. Pour couper réellement l'accès, retirer aussi ses droits sur le dossier.
- Fil d'info, messagerie, Workflow, versions de l'État du SI et thématiques sont chiffrés dans le dossier si un mot de passe d'équipe est choisi, en clair sinon ; la diffusion ciblée du fil est un filtre d'affichage, pas une confidentialité.
- Décisions et évolutions envisagées : voir [`DECISIONS_SECURITE.md`](DECISIONS_SECURITE.md).

### Sauvegardes

- L'export JSON (profil utilisateur) est chiffré par un mot de passe d'export saisi à l'export (PBKDF2-SHA256, 600 000 itérations, AES-256-GCM) : il contient toutes les données et les clés des projets partagés.
- La sauvegarde automatique utilise le même format, avec son propre mot de passe. La clé dérivée est conservée dans la base locale, chiffrée comme les autres données.
- Sans ce mot de passe, la sauvegarde est irrécupérable. Les anciens exports en clair restent importables.
- À l'import, un fichier dont le nombre d'itérations sort de la plage 100 000 – 1 000 000 est refusé (protection contre un fichier modifié qui monopoliserait le processeur).

### Confidentialité

- Aucune donnée métier (projets, tâches, notes, messages, RGPD) transmise à des tiers
- La rubrique `Cartographie` interroge des services publics en ligne : le département choisi (API Annuaire de l'administration, Recherche d'entreprises, Annuaire de l'éducation, Opendatasoft pour le répertoire FINESS et data.gouv.fr pour data·inclusion), les adresses recherchées ou les points cliqués dans `Base Adresse Nationale` (Géoplateforme, IGN), les coordonnées des étapes d'un trajet (sans nom ni libellé, même service), le département de départ d'un trajet (prix des carburants, `data.economie.gouv.fr`), la zone affichée (tuiles IGN, ou OpenFreeMap pour le fond OpenStreetMap) et, pour un import CSV sans coordonnées, les adresses à géocoder (Base Adresse Nationale, Géoplateforme). Ne pas importer d'adresses de particuliers sans latitude/longitude.
- Stockage 100% local ou réseau partagé
- Clé de session en mémoire uniquement (jamais sur disque)
- Verrouillage par mot de passe utilisateur

### Récupération

- Clé de récupération générée automatiquement
- Affichée une seule fois ; renouvelable dans `Réglages › Mot de passe et sauvegarde`
- Restauration d'accès en cas d'oubli

---

## 🧪 Tests recommandés

### Checklist fonctionnelle

- ✅ Navigation : dashboard, projets, tâches, calendrier, documents
- ✅ CRUD : projet, tâche, document, calendrier
- ✅ Récurrence : création et affichage des tâches récurrentes
- ✅ Workflow : fiches, schéma d'un processus, modèles, tâches, validations
- ✅ Collaboration : membres, invitations, groupes, permissions
- ✅ Communication : notifications, emails, fil d'info
- ✅ Responsive : mobile, tablette, desktop
- ✅ Persistance : refresh, cohérence IndexedDB

### Tests automatisés

Sans navigateur, en moins de deux secondes : `node --test tests/equipe.test.js tests/fusion.test.js tests/fichiers.test.js tests/saisie.test.js`. Suite complète : `node --experimental-websocket --test --test-concurrency=1 tests/` (un seul Chrome à la fois, sans carte graphique et en basse priorité, pour ménager le poste ; Node 20 ou plus récent, Google Chrome installé ; chemin modifiable par la variable `CHROME_PATH`).
Les tests ouvrent l'application dans un Chrome sans fenêtre, avec un profil temporaire et des données fictives, réseau coupé : les données du poste ne sont pas touchées.

---

## ⚠️ Limites connues

| Limitation | Description |
|------------|-------------|
| **SMTP** | Pas d'envoi email natif (utilisation `mailto:`) |
| **Authentification** | Pas d'authentification centralisée (application locale) |
| **Collaboration** | Dépendante du dossier partagé et permissions poste |
| **Navigateur** | Optimisé pour Chrome/Edge (File System Access API) |
| **Sauvegarde automatique** | Seulement quand l'application est ouverte ; fichiers joints du dossier partagé non inclus. Elle contient les clés des projets : sans elles, les fichiers chiffrés sont irrécupérables |

---

## 💡 Débogage

### Mode debug

Activer les logs console :

```javascript
localStorage.setItem('taskmda_debug', '1')
```

Désactiver :

```javascript
localStorage.removeItem('taskmda_debug')
```

### Indicateur de synchronisation

L'icône dans le header indique l'état de synchronisation :
- 🔄 Rotation : synchronisation en cours
- ⏳ En attente : fichiers en file
- ❌ Erreur : échec de synchronisation

---

## 🤝 Support

Pour toute question ou problème :

1. Consulter la [documentation](#-documentation)
2. Vérifier les [limites connues](#️-limites-connues)
3. Activer le [mode debug](#-débogage)
4. Contacter l'équipe de support interne

---

## 📦 Composants et données de la Cartographie

- Leaflet 1.9.4 (BSD-2-Clause) et Leaflet.markercluster 1.5.3 (MIT)
- MapLibre GL JS 5.24.2 (BSD-3-Clause) et maplibre-gl-leaflet 0.1.4 (ISC), pour le fond OpenStreetMap servi par [OpenFreeMap](https://openfreemap.org/)
- Contours des départements : [france-geojson](https://github.com/gregoiredavid/france-geojson), d'après IGN ADMIN EXPRESS
- Données : Service-Public.gouv.fr / DILA, API Recherche d'entreprises (DINUM), [répertoire FINESS](https://data.opendatasoft.com/explore/dataset/healthref-france-finess%40public/) (ministère chargé de la Santé, via Opendatasoft, Licence Ouverte), [data·inclusion](https://www.data.gouv.fr/datasets/referentiel-de-loffre-dinsertion-liste-des-structures-et-services-dinsertion/) (Licence Ouverte), [Annuaire de l'éducation](https://www.data.gouv.fr/datasets/annuaire-de-leducation/), Base Adresse Nationale, itinéraires de la Géoplateforme (IGN, BD TOPO), [prix des carburants](https://data.economie.gouv.fr/explore/dataset/prix-des-carburants-en-france-flux-instantane-v2/) (ministère chargé de l'Économie) ; fonds de carte IGN et OpenStreetMap

---

## 📄 Licence

MIT License

Copyright (c) 2026 Frédérick MURAT

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

---

## 🎯 Feuille de route

### Évolutions envisagées

- Export/import de clés (fichier .key)
- Interface de gestion des clés partagées
- Rotation automatique des clés
- Notifications temps réel (WebSocket/SSE)

---

<p align="center">
  <strong>NEXUS MDA</strong> - Gestion de projets collaborative sans serveur<br>
  Version 3.0 - Décembre 2026<br>
  <br>
  Créé par <strong>Frédérick MURAT</strong><br>
  Licence MIT © 2026
</p>

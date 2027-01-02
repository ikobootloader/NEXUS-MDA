# NEXUS MDA

![Version](https://img.shields.io/badge/version-3.0-blue.svg)
[![Licence MIT](https://img.shields.io/badge/licence-MIT-green.svg)](LICENSE)

Application web de gestion de projets, de tâches et d'organisation, pour une personne ou une équipe. Elle fonctionne dans le navigateur, sans serveur ni installation : les données sont chiffrées sur le poste, et l'équipe se synchronise par un simple dossier partagé.

## Sommaire

- [Démarrage rapide](#démarrage-rapide)
- [Travailler à plusieurs](#travailler-à-plusieurs)
- [Fonctionnalités](#fonctionnalités)
- [Sauvegarde et récupération](#sauvegarde-et-récupération)
- [Sécurité](#sécurité)
- [Confidentialité](#confidentialité)
- [Limites connues](#limites-connues)
- [Dépannage](#dépannage)
- [Développement](#développement)
- [Documentation](#documentation)
- [Composants et données tiers](#composants-et-données-tiers)
- [Licence](#licence)

## Démarrage rapide

**Prérequis** : Google Chrome ou Microsoft Edge, à jour. Pour travailler à plusieurs, un dossier partagé du réseau, accessible en écriture à toute l'équipe.

1. Télécharger ou cloner le projet dans un dossier du poste.
2. Ouvrir [`index.html`](index.html) dans le navigateur.
3. Créer son mot de passe : 12 caractères avec majuscule, minuscule, chiffre et signe ; 14 sans signe ; ou une phrase de 20 caractères.
4. Noter la clé de récupération, affichée une seule fois, et la garder hors de l'ordinateur.
5. Activer la sauvegarde automatique : voir [Sauvegarde et récupération](#sauvegarde-et-récupération).

L'aide intégrée, dans le menu du compte, détaille chaque rubrique.

## Travailler à plusieurs

1. Dans l'en-tête, cliquer sur **Non connecté**, puis **Lier un dossier**, et choisir le dossier partagé de l'équipe. Si des projets existent déjà sur le poste, l'application propose de les partager.
2. L'administrateur choisit un **mot de passe d'équipe** (même règle) dans `Réglages › Dossier partagé`. Chaque collègue le saisit une fois.
3. À la première connexion d'un collègue, l'administrateur reçoit une notification : il lui demande son code de vive voix et le compare. Ce code s'affiche chez le collègue dans `Réglages › Personnes et droits`.
4. Ajouter un collègue aux membres d'un projet lui envoie une invitation, qu'il accepte avec **Rejoindre**.

Sans mot de passe d'équipe, les invitations sont indisponibles, les notes, événements, documents hors projet et fiches RGPD « Toute l'équipe » ainsi que les propositions ne partent pas, et les messages, le fil d'info et le Workflow attendent, chiffrés, sur le poste de leur auteur. Rien ne s'écrit en clair dans le dossier.

**Mises à jour** : installer la même version sur tous les postes. C'est indispensable avant de retirer un membre d'un projet, car un poste ancien ne sait pas recevoir la nouvelle clé.

### Rôles et droits

| Rôle | Portée |
|---|---|
| Propriétaire, manager, membre | Un projet. Des habilitations personnalisées se créent dans les Réglages |
| Administrateur de l'application | Réglages communs, personnes et droits, dossier partagé |
| Super-administrateur | Tous les droits sur les données présentes sur son poste ; désigné par compte dans `Réglages › Personnes et droits` |
| « Peut modifier Workflow et l'État du SI » | Case de la fiche agent, reliée à un compte NEXUS, cochée par une personne qui a déjà ce droit |

### Départ d'un membre

Retirer une personne d'un projet partagé change la clé du projet : elle ne peut plus lire ce qui y est ajouté ensuite, et les autres membres reçoivent la nouvelle clé sans rien faire. Il faut un mot de passe d'équipe, et un projet qui n'est pas ouvert à tous en lecture.

Quand une personne quitte l'équipe :

1. la retirer de chaque projet partagé, et décocher « Peut modifier Workflow » dans sa fiche agent ;
2. changer le mot de passe d'équipe (`Réglages › Dossier partagé`), en gardant NEXUS ouvert jusqu'à la fin. Tous les échanges de l'équipe passent à une nouvelle clé. Chaque collègue saisit le nouveau mot de passe une fois ; d'ici là, ses messages attendent sur son poste ;
3. demander au service informatique de lui fermer le dossier partagé.

Ce que la personne a déjà reçu ou copié lui reste lisible.

## Fonctionnalités

### Accueil et navigation

- Résumé de la journée, tâches à faire, agenda du jour, derniers échanges, projets et liens d'accès rapide.
- Actualités majeures : ce qu'il reste à lire du Fil d'info, classé selon ce qui concerne chacun, avec la raison. Une actualité lue laisse sa place ; elle revient quand sa date approche, ou si elle est corrigée.
- `Ctrl + K` : chercher dans toute l'application, ouvrir une rubrique ou créer un élément. Chaque mot est cherché séparément.
- La plupart des changements sont enregistrés aussitôt et s'annulent pendant 8 secondes.
- La fiche de droite s'élargit ou se resserre en tirant son bord gauche ; un double-clic rend la taille d'origine.
- Thème clair ou sombre, affichage adapté au téléphone et à la tablette.

### Projets

- Tâches en tableau, liste, cartes, planning ou calendrier ; chantiers et lots ; documents, notes, discussion et journal.
- Archivage pour soi seul, ou pour tous les membres par un propriétaire ou un manager. Un projet archivé pour tous est en lecture seule.
- Projet épinglé en tête de l'accueil, propre à chacun.
- Document retiré de sa seule vue, ou mis à la corbeille pour tous, puis restauré ou effacé.

### Tâches

- Sous-tâches, pièces jointes, répétition hebdomadaire, mensuelle ou annuelle, conversion en projet.
- Depuis une fiche modifiable, déplacer une tâche vers un autre projet ou la détacher pour la laisser hors projet ; ses pièces jointes sont conservées et le déplacement peut être annulé.
- Tâche réalisée par un tiers, avec suivi et filtre dédiés.
- Changement de statut, archivage ou suppression de plusieurs tâches à la fois.
- Exports vers un agenda (`.ics`), un tableur (`.csv`) ou un autre logiciel (`.json`), et export annuel Excel des tâches accomplies. Ces fichiers ne sont pas chiffrés.
- Création en une ligne, dans Tâches, dans un projet ou avec `Ctrl + K` :

| Saisie | Effet |
|---|---|
| `Appeler la CAF demain` | Échéance : `demain`, `vendredi`, `dans 3 jours`, `12/01`, `12 janvier 2027` |
| `#droits` | Thématique (`_` remplace une espace) |
| `@responsable` | Personne responsable |
| `!urgent`, `!basse` | Priorité |

### Calendrier, Documents et Notes

- Calendrier par mois, semaine, année ou liste ; un événement ou une échéance se glisse vers un autre jour.
- Une tâche se convertit en événement depuis ses actions ; elle est ensuite archivée, supprimée ou gardée, au choix.
- Note ou description écrite à deux : chacun voit le texte de l'autre, et les changements sont réunis paragraphe par paragraphe.
- Documents déposés n'importe où sur la page, avec aperçu ; textes, CSS, CSV et classeurs Excel modifiables sur place.
- Versions d'un document : **Déposer une nouvelle version** depuis sa fiche, avec un commentaire ; les 10 dernières restent consultables, se rétablissent ou s'effacent définitivement. Un contenu modifié dans NEXUS crée aussi une version, une seule par heure et par personne.
- Information du fil ou note inscrite au calendrier en deux clics, à la date lue dans son texte.
- Fil d'info qui distingue les informations internes de celles qui viennent de l'extérieur, avec leur source.
- Texte d'une information agrandi jusqu'à 200 % dans sa fiche, par qui la lit, sans changer le fil ; le choix est gardé sur son poste.
- Aperçu des PDF, des fichiers Word `.docx` et des présentations PowerPoint `.pptx` dans leur fiche ; le rendu Office peut différer de l'original. Les anciens formats `.doc` et `.ppt` restent téléchargeables sans aperçu.
- Aperçu des fichiers `.eml` avec en-têtes, corps du message et pièces jointes téléchargeables.
- PDF et Word se lisent dans le même cadre : navigation par page, zoom qui garde la page lue, recherche à partir de la page affichée (`Ctrl + F`) et plein écran.
- Dans les lecteurs PDF et Word, `Ctrl` + molette règle le zoom ; la molette seule fait défiler les pages.
- Tableaux dans les textes : collés depuis Excel, Word ou un message, ou créés et modifiés sur place.
- PDF lus en défilement continu, avec numéro de page, zoom, recherche, plein écran et texte à copier.
- Notes enregistrées pendant la frappe, exportables en page web, PDF, Word ou texte.
- Notes, informations du Fil d'info et propositions : niveau d'importance **Normale**, **Importante** ou **Urgente** ; les deux derniers sont signalés dans leur fiche et leur liste, qui se filtre aussi par importance.
- La section **Documents** est la même dans une tâche, une note, un projet, une information, une version de logiciel et une proposition. Chaque bouton y dit ce qu'il fait :
  - **Joindre des fichiers** : NEXUS en garde une copie. Il est aussi possible de glisser-déposer les fichiers n'importe où dans la fiche ;
  - **Lier un fichier de ce poste** : sans copie, le fichier s'ouvre dans sa dernière version, mais seulement sur le poste où il a été lié. Son nom est suivi de la personne qui l'a ;
  - **Lier un document du projet** : dans une tâche ou une note de projet, un document déjà rangé, sans le copier.
- Événements, notes et documents hors projet : pour soi seul, ou pour toute l'équipe.

### Messagerie et Fil d'info

- Messages à une personne, un groupe, toute l'équipe ou un projet, avec recherche et brouillons.
- Informations adressées à toute l'équipe ou à des unités du Workflow, et transmission d'un service à un autre.

### Propositions

- Évolution métier, fonctionnelle ou autre, proposée par un agent et validée par les agents, personnes, groupes, services ou communautés qu'il choisit.
- Accord, demande de précision ou refus motivé ; tous doivent être d'accord, ou un seul accord suffit.
- Une proposition acceptée devient une tâche, un projet ou une information du Fil d'info.

### Workflow

- Organigramme, agents, services et postes ; procédures, logiciels, rôles et plans de contingence.
- Tâches Workflow attribuables à un agent, un groupe, un service ou une communauté ; l'entité qui attribue la tâche est conservée.
- Processus dessinés sur leur schéma, avec branches, conditions, modèles, variantes et validation à plusieurs niveaux.
- Suivi : validations à donner, accès aux logiciels à revoir, fiches incomplètes, chiffres et journal.
- Et si ? : étapes bloquées par la panne d'un logiciel, de toute l'informatique ou par une absence, selon la durée. Solutions prévues, étapes sans solution, personnes à prévenir, plan de contingence et pages à garder sur papier.
- Importer une organisation depuis un fichier JSON, avec aperçu et annulation ; l'export JSON de Workflow donne un fichier de même format.

### État du SI

- Pour chaque logiciel, versions en production, en recette et en test, versions à venir et tâches liées.
- Fichiers, liens et notes joints à chaque version ; export PDF.
- Modules rattachés à un logiciel (SOLIS et ses modules métiers, par exemple), avec leurs propres versions et l'alerte quand un module et son socle ne sont pas compatibles.
- Suppression d'un logiciel avec sa fiche Workflow et ses versions, sauf si une tâche ouverte le cite ou s'il a des modules.
- Évolutions métier : ce qu'un texte réglementaire, la CNSA ou l'éditeur change dans le travail, pour qui, depuis quand, et si le logiciel suit. Consigne en attendant, procédures à réviser, annonce dans le Fil d'info, export PDF de la liste ou d'une fiche.
- À trier : les actualités de la CNSA se relèvent, ici ou depuis le Fil d'info, par copier-coller de sa page de données ; celles qui citent les MDPH sont gardées, sans jamais proposer deux fois la même. NEXUS ne se connecte pas au site de la CNSA.

### Cartographie

Fournie comme extension : elle se coupe dans `Réglages › Extensions`.

- Structures d'accompagnement par département : guichets publics, établissements FINESS, insertion et médiation numérique.
- Lien vers la fiche ViaTrajectoire : établissements pour personnes handicapées, EHPAD et unités de soins de longue durée.
- Recherche d'adresses, structures à proximité, et trajet optimisé jusqu'à 15 destinations avec distance, durée et coût du carburant.
- Import Excel ou CSV, export GeoJSON.

### Correcteur

Fourni comme extension, **coupé par défaut** : il s'active sur chaque poste dans `Réglages › Extensions`.

- Orthographe seule, orthographe et reformulation, ou rédaction selon une demande.
- L'IA intégrée à Chrome travaille sur le poste. Chrome 149 ou plus récent la télécharge une fois, à la demande : 22 Go libres, et 16 Go de mémoire ou une carte graphique de plus de 4 Go.
- Texte affiché à mesure qu'il s'écrit ; seuls les paragraphes modifiés sont retraités.
- Changements surlignés, nombres et sigles modifiés signalés, données personnelles reconnaissables repérées. **Ne pas y saisir de données personnelles ou sensibles, et relire chaque proposition.**

### RGPD

- Registre des traitements partagé avec l'équipe ; chaque fiche indique ce qui lui manque et garde son historique.
- Six modèles, et détection de données personnelles qui propose sans rien créer.
- Impression, exports CSV et JSON.

### Extensions

- Des rubriques en plus, chacune dans son dossier ; la Cartographie et le Correcteur sont fournis.
- Activées ou coupées sur chaque poste ; ajoutées depuis un fichier `.zip`, mises à jour ou retirées par l'administrateur, dans `Réglages › Extensions`.
- Écrire la sienne demande deux fichiers : voir [`extensions/LISEZMOI.md`](extensions/LISEZMOI.md).

### Outils

E-mails types avec variables et dossiers surveillés, dans les Réglages.

## Sauvegarde et récupération

Les données vivent dans le navigateur de chaque poste : effacer les données de navigation les supprime. **Une sauvegarde régulière est indispensable**, en particulier pour l'administrateur, car elle contient aussi sa clé de signature.

- **Sauvegarde automatique** : à activer dans `Réglages › Mot de passe et sauvegarde`, avec un mot de passe et un dossier distinct du dossier partagé, de préférence sur un lecteur réseau lui-même sauvegardé. Les copies sont compressées avant chiffrement ; un poste resté sur une version antérieure au 31 décembre 2026 ne peut pas les restaurer. Une copie par jour, mise à jour environ toutes les heures quand l'application est ouverte ; les 7 dernières sont conservées, puis une par semaine sur 4 semaines.
- **Restauration sur un poste neuf** : sur l'écran de création du mot de passe, choisir **Restaurer une sauvegarde**, puis le fichier `nexus-mda_AAAA-MM-JJ.enc.json` le plus récent.
- **Mot de passe oublié** : la clé de récupération rouvre les données du poste. Elle se renouvelle dans la même page des Réglages.

Une sauvegarde est chiffrée par son propre mot de passe : sans lui, elle est irrécupérable. Les fichiers joints rangés dans le dossier partagé n'y figurent pas.

## Sécurité

| Élément | Protection |
|---|---|
| Données du poste | AES-256-GCM, clé dérivée du mot de passe (PBKDF2-SHA256, 600 000 itérations) et gardée en mémoire seulement |
| Mot de passe du poste | Règle de la CNIL pour un mot de passe seul ; effacé de la page dès l'ouverture de la session. Un ancien mot de passe trop faible est signalé |
| Absence | Session verrouillée après 30 minutes sans activité (15 minutes à 2 heures, dans `Réglages › Mot de passe et sauvegarde`). La fiche ou le message en cours est gardé, chiffré, et rouvert ensuite |
| Traces du navigateur sur le poste | Chrome n'écrit en clair ni les champs affichés ni les fichiers ouverts en aperçu ; la déconnexion recharge la page ; les notifications de Windows ne citent aucun contenu |
| Projets partagés et leurs fichiers | AES-256-GCM, une clé par projet |
| Messages, fil d'info, Workflow, État du SI, thématiques et fichiers hors projet | Chiffrés avec le mot de passe d'équipe, **de poste à poste** ; tant qu'il n'est pas choisi, rien ne part, et les fichiers sont chiffrés par une clé propre au poste |
| Notes, événements, documents hors projet, registre RGPD et propositions partagés | Toujours chiffrés : ils ne partent qu'avec un mot de passe d'équipe |
| Messages à une personne ou à un groupe | Avec un mot de passe d'équipe : chiffrés pour leurs seuls participants, et absents des autres postes |
| Changements partagés | Signés par leur auteur (ECDSA P-256) et vérifiés à la réception |
| Contenu piégé (texte, page, fichier reçu) | Affiché comme du texte ; la politique de sécurité de la page (CSP) interdit tout code que NEXUS ne charge pas lui-même, et tout envoi hors des services listés |
| Fichiers joints | Programmes (`.exe`, `.bat`, `.js`, `.lnk`…) ni joints ni téléchargés ; confirmation pour un fichier à macros ou une page HTML |

### Installation sûre

- **Ne jamais ranger l'application dans le dossier partagé, ni dans un dossier modifiable par tous** : un seul poste infecté pourrait la modifier pour toute l'équipe. Une copie par poste, ou un dossier réseau en lecture seule que seul l'administrateur modifie. NEXUS prévient s'il se trouve dans le dossier relié.
- Choisir le **mot de passe d'équipe** avant le premier échange : sans lui, messages, fil d'info et Workflow ne partent pas.
- N'ajouter que des **extensions** dont l'auteur est connu, et dont le fichier vient directement de lui : une extension peut lire et modifier toutes les données du poste, comme NEXUS.
- Limiter les droits d'accès au dossier partagé aux seuls membres de l'équipe, et en garder une sauvegarde hors ligne : aucun logiciel n'empêche un rançongiciel de chiffrer un dossier où le poste peut écrire.
- Garder Chrome ou Edge à jour, et refermer sa session en quittant le poste.
- Laisser la vérification orthographique de Chrome sur « de base » (`chrome://settings/languages`) : la version avancée envoie à Google ce qui est tapé.

### Un Chrome réservé à NEXUS

Chrome range au même endroit les données de **toutes** les pages ouvertes depuis le disque. Une page HTML reçue par e-mail et ouverte d'un double-clic peut donc copier la base chiffrée de NEXUS, l'abîmer et, tant que NEXUS est ouvert, lire le dossier partagé. NEXUS ne peut pas l'empêcher ; un profil Chrome à part, si. Un site Internet ordinaire, lui, n'y a pas accès.

| Ce que cette page pourrait faire | Gravité |
|---|---|
| Copier la base de NEXUS, ou lire le dossier partagé | Limitée : le contenu est chiffré. Un mot de passe faible finirait toutefois par être trouvé, car les essais se font sans limite sur une copie |
| Effacer ou abîmer la base, et peut-être le dossier partagé (non essayé) | La plus sérieuse : le chiffrement ne protège pas d'une destruction |

Une extension de Chrome autorisée à accéder aux fichiers du poste (réglage désactivé par défaut) peut, elle, lire NEXUS en clair. L'espace réservé n'en contient aucune.

**En attendant de le mettre en place** : n'ouvrir aucune pièce jointe `.html` ou `.htm`, et garder une sauvegarde récente hors du dossier partagé.

**Le plus simple** : utiliser NEXUS dans le navigateur qui n'ouvre pas les fichiers par défaut, et ne rien ouvrir d'autre dedans. Si les pièces jointes s'ouvrent dans Chrome, prendre Edge : leurs données sont séparées.

**Avec Chrome seulement** :

Il n'y a ni cache à vider ni réinstallation à faire : Chrome reste tel quel, et un raccourci ouvre NEXUS avec un second espace de données, séparé du premier. Clic droit sur le Bureau, **Nouveau › Raccourci**, puis cette cible, en adaptant le nom d'utilisateur et le chemin de NEXUS. N'ouvrir NEXUS que par ce raccourci :

```text
"C:\Program Files\Google\Chrome\Application\chrome.exe" --user-data-dir="C:\Users\prenom.nom\NEXUS-Chrome" --app="file:///C:/NEXUS-MDA/index.html"
```

Dans les deux cas, cet espace est vide au départ : faire d'abord une sauvegarde dans l'ancien NEXUS, puis **Restaurer une sauvegarde** dans le nouveau, et relier de nouveau le dossier partagé. Sur un poste de travail, demander l'accord du service informatique.

### Modèle de confiance

- Toute personne qui a accès au dossier partagé peut y écrire ou y effacer des fichiers. **La sécurité de la collaboration repose d'abord sur les droits d'accès à ce dossier.**
- Un changement écrit au nom d'un collègue, ou modifié dans le dossier, est mis de côté et signalé. Les changements d'une personne dont le poste n'a jamais été mis à jour restent acceptés sans signature. Ceux d'une personne qui signe ne le sont plus, même datés d'avant, dans un projet que le poste suit déjà.
- Les droits de l'auteur d'un changement de projet, de Workflow ou de l'État du SI sont vérifiés à la réception : un dépassement n'est pas appliqué, et il est noté dans `Réglages › Dossier partagé`. Tous les postes doivent avoir la même version de l'application.
- Une personne nouvelle ne reçoit ni clé de projet ni message privé avant que l'administrateur l'ait confirmée. Ses messages à toute l'équipe et ses informations, eux, s'affichent déjà : jusque-là, le nom affiché ne prouve rien. Un responsable de projet qui l'invite sans attendre compare lui-même le code.
- La nouvelle clé d'une personne (réinstallation, second ordinateur) s'accepte depuis la notification : une fois par l'administrateur pour toute l'équipe, ou par chacun sur son poste.
- Le fichier qui désigne l'administrateur est signé : modifié par quelqu'un d'autre, il est ignoré et signalé. Un poste neuf fait confiance au premier fichier signé qu'il lit.
- Un administrateur qui a perdu sa clé et sa sauvegarde utilise **Reprendre l'administration**, dans `Réglages › Personnes et droits`, avec l'accord de chaque collègue ou de l'autre responsable. Pour administrer depuis deux ordinateurs, restaurer la même sauvegarde sur les deux.
- Les destinataires d'une information du fil sont un filtre d'affichage, pas une confidentialité.
- Le fil d'info n'annonce à toute l'équipe que les projets « Lisible par toute l'équipe ». Les autres ne sont annoncés qu'à leurs membres.
- Un message privé cache son contenu, pas son existence : une personne qui a le mot de passe d'équipe peut savoir qui écrit à qui, et ouvrir les fichiers joints dans le dossier partagé.

Le détail des protocoles est dans [`ARCHITECTURE.md`](ARCHITECTURE.md#protocoles-de-sécurité), et les raisons des choix dans [`DECISIONS_SECURITE.md`](DECISIONS_SECURITE.md).

## Confidentialité

Les projets, tâches, notes, messages et le registre RGPD ne sont transmis à aucun service en ligne. Le code de l'application et ses composants sont tous fournis avec elle. Certaines fonctions interrogent des services en ligne :

| Fonction | Ce qui est transmis | Destinataire |
|---|---|---|
| Cartographie : structures | Département choisi | Annuaire de l'administration, Recherche d'entreprises, Annuaire de l'éducation, Opendatasoft (FINESS), data.gouv.fr (data·inclusion) |
| Cartographie : adresses et trajets | Adresses recherchées ou importées sans coordonnées, points cliqués ou position du navigateur demandée, coordonnées des étapes sans nom ni libellé | Géoplateforme (IGN), Base Adresse Nationale |
| Cartographie : coût du carburant | Département de départ | data.economie.gouv.fr |
| Cartographie : fond de carte | Zone affichée | IGN, ou OpenFreeMap pour le fond OpenStreetMap |
| Correcteur : téléchargement de l'IA, une fois | Aucun texte ; le navigateur demande le fichier à son éditeur | Google, pour Chrome |
| Vidéo insérée dans un texte | Lecture de la vidéo, dans un cadre séparé de l'application | YouTube, Vimeo, Dailymotion ou Loom |

Ne pas importer dans la Cartographie d'adresses de particuliers sans latitude ni longitude : elles seraient envoyées au service de géocodage.

## Limites connues

- **Navigateur** : le dossier partagé, la sauvegarde automatique et les dossiers surveillés demandent Chrome ou Edge.
- **Application ouverte** : synchronisation, sauvegarde automatique, rappels et surveillance de dossiers s'arrêtent quand elle est fermée.
- **E-mails** : l'application prépare un message dans le logiciel de messagerie du poste, elle ne l'envoie pas.
- **Comptes** : il n'y a pas d'authentification centralisée ; chaque poste a son mot de passe.
- **Fichiers joints** : 300 Mo au maximum pour un fichier chiffré.
- **Cartographie** : le répertoire FINESS d'Opendatasoft s'arrête à mai 2026 ; les fiches dont le SIRET est fermé portent la mention « À vérifier ». Le fond OpenStreetMap nécessite WebGL. Les imports ne sont pas partagés entre postes.

## Dépannage

| Constat | Que faire |
|---|---|
| « Non connecté » dans l'en-tête | Cliquer dessus et relier le dossier, ou autoriser de nouveau l'accès si le navigateur le demande |
| « À rouvrir » dans l'en-tête | Cliquer dessus, puis **Rouvrir le dossier**, et autoriser l'accès. S'il est introuvable, NEXUS propose de le choisir à son nouvel emplacement |
| « Dossier non supporté » | Ouvrir l'application dans Chrome ou Edge |
| Un nombre s'affiche sur l'indicateur de partage | Des modifications attendent d'être écrites dans le dossier ; l'envoi reprend tout seul dès qu'il est accessible |
| « Mot de passe d'équipe » à saisir de nouveau | L'administrateur l'a changé : lui demander le nouveau |
| Un collègue ajouté à un projet ne reçoit pas d'invitation | Sa première connexion reste à confirmer par l'administrateur, dans `Réglages › Personnes et droits` |
| Notification « Changements mis de côté » | Vérifier avec la personne citée qu'elle a réinstallé l'application ou changé d'ordinateur avant de choisir **Accepter** |
| Alerte de sauvegarde dans l'en-tête | Cliquer dessus pour relancer la sauvegarde ou autoriser de nouveau le dossier |

Pour afficher le détail des opérations dans la console du navigateur (`F12`), y saisir la première ligne puis recharger la page ; la seconde rétablit le fonctionnement normal.

```javascript
localStorage.setItem('taskmda_debug', '1');
localStorage.removeItem('taskmda_debug');
```

## Développement

L'application est écrite en HTML, CSS et JavaScript, sans étape de construction : modifier un fichier et recharger la page suffit (seule une nouvelle classe Tailwind demande une commande, voir `ARCHITECTURE.md`). L'organisation du code, la base de données et les échanges sont décrits dans [`ARCHITECTURE.md`](ARCHITECTURE.md).

Les tests demandent Node.js 20 ou plus récent, sans autre dépendance.

```bash
# Contrôles rapides, sans navigateur
node --test tests/administrateur.test.js tests/signatures.test.js tests/droits-observes.test.js tests/equipe.test.js tests/fusion.test.js tests/fichiers.test.js tests/saisie.test.js tests/reprise-fichiers.test.js tests/organisation-code.test.js

# Suite complète, avec Google Chrome
node --experimental-websocket --test --test-concurrency=1 tests/*.test.js
```

La suite complète ouvre un seul Chrome à la fois, sans fenêtre et réseau coupé, avec un profil temporaire et des données fictives : les données du poste ne sont pas touchées. La variable `CHROME_PATH` indique un autre emplacement de Chrome.

## Documentation

| Document | Contenu |
|---|---|
| [`CHANGELOG.md`](CHANGELOG.md) | Historique des modifications |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Modules, accès aux données, base locale, synchronisation, protocoles de sécurité |
| [`DECISIONS_SECURITE.md`](DECISIONS_SECURITE.md) | Décisions de sécurité et leurs raisons |
| [`extensions/LISEZMOI.md`](extensions/LISEZMOI.md) | Installer et écrire une extension |
| [`CONNEXIONS_RUBRIQUES.md`](CONNEXIONS_RUBRIQUES.md) | Liens entre les rubriques |
| [`recommandations_techniques_optimisation_itineraires.md`](recommandations_techniques_optimisation_itineraires.md) | Note de conception des trajets optimisés |

## Composants et données tiers

Tous les composants sont fournis dans le dossier `vendor/`, et ceux de la carte dans `extensions/cartography/vendor/` ; `tests/securite.test.js` vérifie qu'aucun n'a été modifié. PDF.js, html2pdf.js et Mammoth sont assemblés avec des dépendances à jour par `outils/assembler-bibliotheques.mjs`.

- **Interface et documents** : Quill, Tabulator, SheetJS, PDF.js 6.5.438 (Apache 2.0), pdf2md 0.2.2 (MIT), docx-preview 0.4.1 (Apache 2.0), JSZip 3.10.2 (MIT), PPTXjs 2.0.0 (MIT, `@meshesha/pptxjs`), postal-mime 2.4.4 (MIT-0), Mammoth 1.13.1, Marked, html2pdf.js 0.14.0 (avec html2canvas 1.0.0, jsPDF 4.2.1 et DOMPurify 3.5.2), idb, Tailwind CSS ; polices Inter, Manrope et Material Symbols.
- **Carte** : Leaflet 1.9.4 (BSD-2-Clause), Leaflet.markercluster 1.5.3 (MIT), MapLibre GL JS 5.24.2 (BSD-3-Clause), maplibre-gl-leaflet 0.1.4 (ISC).
- **Contours des départements** : [france-geojson](https://github.com/gregoiredavid/france-geojson), d'après IGN ADMIN EXPRESS.
- **Fonds de carte** : IGN ; OpenStreetMap, servi par [OpenFreeMap](https://openfreemap.org/).
- **Données** :
  - Annuaire de l'administration (Service-Public.gouv.fr / DILA) ;
  - API Recherche d'entreprises (DINUM) ;
  - [répertoire FINESS](https://data.opendatasoft.com/explore/dataset/healthref-france-finess%40public/) (ministère chargé de la Santé, via Opendatasoft, Licence Ouverte) ;
  - [data·inclusion](https://www.data.gouv.fr/datasets/referentiel-de-loffre-dinsertion-liste-des-structures-et-services-dinsertion/) (Licence Ouverte) ;
  - [Annuaire de l'éducation](https://www.data.gouv.fr/datasets/annuaire-de-leducation/) ;
  - Base Adresse Nationale et itinéraires de la Géoplateforme (IGN, BD TOPO) ;
  - [prix des carburants](https://data.economie.gouv.fr/explore/dataset/prix-des-carburants-en-france-flux-instantane-v2/) (ministère chargé de l'Économie).

## Licence

Distribué sous [licence MIT](LICENSE). © 2026 Frédérick MURAT.

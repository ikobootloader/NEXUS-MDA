# Changelog - TaskMDA Team

## Mise à jour incrémentale - Janvier 2027 (« Rouvrir le dossier » ne reste plus muet)

- **Corrigé** : si le dossier partagé avait été déplacé, renommé ou supprimé, ou si le navigateur en bloquait l'accès, « Rouvrir le dossier » ne faisait rien de visible. NEXUS dit maintenant pourquoi le dossier reste fermé, et propose de le choisir à son nouvel emplacement.
- L'avis « Dossier partagé : il ne répond pas » disparaît aussi quand le dossier est choisi de nouveau à la main.
- `robustesse.test.js` : un contrôle de plus.

## Mise à jour incrémentale - Janvier 2027 (droits du Workflow, départ d'un collègue, nouvelles personnes)

- **Workflow et État du SI : les droits de l'auteur sont vérifiés à la réception**, comme pour les projets. Un changement refusé est mis de côté et noté dans `Réglages › Dossier partagé`. Il s'applique de lui-même si son auteur reçoit ensuite le droit. Ce qu'une personne a fait tant qu'elle avait ce droit reste valable.
- **Changer le mot de passe d'équipe change aussi la clé** : tous les échanges et les fichiers hors projet sont chiffrés de nouveau, et l'ancienne clé n'ouvre plus rien de ce qui reste dans le dossier. Chaque collègue saisit le nouveau mot de passe une fois.
- **Nouvelle personne** : l'administrateur la confirme une fois, en comparant de vive voix un code de douze caractères affiché dans `Réglages › Personnes et droits`. D'ici là, aucune clé de projet ne lui est envoyée, et les messages privés qui lui sont destinés l'attendent. Les personnes déjà connues n'ont rien à faire.
- **À savoir** : le droit de modifier Workflow demande une fiche d'agent reliée à un compte NEXUS ; porter le même nom ne suffit plus. Un rôle d'administrateur ne se confie plus à une personne qui ne s'est jamais connectée au dossier.
- **À faire** : installer cette version sur tous les postes avant de changer le mot de passe d'équipe.
- **Aide** : rubrique « Sécurité », sur les pièces jointes `.html` et le navigateur réservé à NEXUS. README complété sur le même sujet.
- Technique : nouveau module `taskmda-workflow-rights.js`. `failles.test.js` : douze contrôles de plus. Détail et restes dans `DECISIONS_SECURITE.md`.

## Mise à jour incrémentale - Janvier 2027 (seconde revue de sécurité)

- **Corrigé, failles graves** : un membre d'un projet, en écrivant à la main dans le dossier partagé, pouvait s'en nommer propriétaire ou le supprimer, agir sur les autres projets de ses collègues, même privés, et se faire envoyer la clé d'un autre projet.
- **Corrigé** : un document piégé pouvait faire recopier le fichier d'un autre projet, lisible par les membres du premier.
- **Corrigé** : un collègue pouvait effacer ou réécrire l'information, l'événement, la note, le document ou le message d'un autre, voter à sa place, et changer les liens de l'équipe.
- **Corrigé** : porter le nom d'un gestionnaire de Workflow ne donne plus ses droits, si sa fiche est reliée à son compte.
- Un très ancien projet jamais chiffré n'est plus relu depuis le dossier par un poste qui ne le connaît pas.
- `failles.test.js` : dix attaques de plus. Détail et restes dans `DECISIONS_SECURITE.md`.

## Mise à jour incrémentale - Janvier 2027 (plus aucun échange en clair)

- **Messages, fil d'info, Workflow, État du SI et thématiques ne s'écrivent plus jamais en clair** dans le dossier partagé. Sans mot de passe d'équipe, ils attendent, chiffrés, sur le poste, et partent dès qu'il est choisi. La messagerie, les fiches et les Réglages le disent.
- **Fichiers hors projet** : toujours chiffrés. Sans mot de passe d'équipe, par une clé propre au poste ; ils passent à la clé d'équipe dès qu'elle existe, avec les anciens fichiers en clair de l'administrateur.
- Les éléments en clair d'une version précédente restent lisibles, et sont chiffrés quand l'administrateur choisit le mot de passe.
- **À faire avant la mise à jour** : si l'équipe n'a pas de mot de passe, en choisir un, sinon ses échanges s'arrêtent.

## Mise à jour incrémentale - Janvier 2027 (verrouillage après une absence)

- **NEXUS se verrouille seul après 30 minutes sans activité.** Délai de 15 minutes à 2 heures dans `Réglages › Mot de passe et sauvegarde`. Pendant le verrouillage, pas de notification ni de sauvegarde automatique.
- **Ce qui était en cours d'écriture est rouvert** : fiche pas encore créée, correction d'une information ou d'un document, message de projet. Les fichiers choisis mais pas encore enregistrés sont à joindre de nouveau.
- **Travail dans un autre logiciel** : avec l'autorisation de Chrome, à donner une fois dans la même page, il ne compte plus comme une absence.
- README : « Un Chrome réservé à NEXUS » réécrit. Nouveau module `taskmda-team-absence.js`, nouveau test `absence.test.js`.

## Mise à jour incrémentale - Janvier 2027 (revue de sécurité du 2 janvier)

- **Corrigé, faille grave** : ouvrir une tâche répétée, envoyée par une personne malveillante ayant accès au projet ou par son poste infecté, pouvait lancer du code dans NEXUS, session ouverte. Trois défauts s'enchaînaient, tous corrigés : une échéance reçue était affichée sans contrôle, la politique de la page admettait tout script du poste ou du réseau, et le mot de passe restait dans la page après l'ouverture de la session.
- **Corrigé** : un membre d'un projet pouvait s'en nommer responsable, ou le supprimer, par un changement antidaté et non signé écrit au nom d'un responsable.
- **Corrigé** : un simple membre pouvait remplacer la clé d'un projet chez les autres.
- **Corrigé** : si la vérification orthographique avancée de Chrome était activée, le mot de passe affiché avec l'œil pouvait partir chez Google.
- **Corrigé** : une ligne en clair déposée dans la base par une autre page du poste était prise pour une donnée de NEXUS.
- **Corrigé** : un enregistrement mal formé d'un collègue pouvait bloquer toute une rubrique.
- **Mots de passe** : règle de la CNIL pour tout nouveau secret (session, sauvegarde, équipe, phrase d'un projet). Les mots de passe actuels ouvrent toujours ; un mot de passe trop faible est signalé.
- **Notifications de Windows** : elles ne citent plus ni tâche, ni projet, ni personne, car elles s'affichent écran verrouillé. Le détail est dans NEXUS.
- **Fichiers joints** : la liste des programmes refusés suit celle d'Outlook (`.rdp`, `.search-ms`, `.theme`, `.py`…), et le téléchargement d'une page web explique son risque.
- README : **un Chrome réservé à NEXUS**, à mettre en place. Nouveau test : `failles.test.js`. Détail dans `DECISIONS_SECURITE.md`.

## Mise à jour incrémentale - Janvier 2027 (Correcteur 1.1.1, barre de progression)

- **Corrigé** : la barre restait grise pendant le travail de l'IA. Elle se remplit à mesure que le texte est traité ; un reflet la parcourt quand la durée n'est pas connue (préparation de l'IA, rédaction d'un texte).

## Mise à jour incrémentale - Janvier 2027 (Correcteur 1.1.0, plus rapide)

- **L'IA reste prête** d'une proposition à l'autre, au lieu d'être préparée à chaque clic. Elle occupe de la mémoire : elle est rendue après cinq minutes sans travail.
- **Seuls les paragraphes modifiés sont retraités**, y compris après « Remplacer mon texte » ou un arrêt en cours de route. Relancer sans rien changer refait tout, pour obtenir une autre proposition.
- **Le texte s'affiche à mesure que l'IA l'écrit** ; les changements surlignés viennent à la fin.
- Ces passages sont gardés en mémoire seulement, et effacés avec « Effacer » ou à la déconnexion.

## Mise à jour incrémentale - Janvier 2027 (Correcteur coupé par défaut)

- **Le Correcteur (1.0.2) n'est plus actif d'office** : il n'apparaît pas et rien n'en est chargé tant qu'on ne l'active pas dans `Réglages › Extensions`, sur chaque poste. Le vocabulaire déjà enregistré est gardé.
- Une extension peut demander à être fournie coupée : `startsOff`, dans `extension.json`.

## Mise à jour incrémentale - Janvier 2027 (rien en clair sur le poste)

- **Corrigé** : pour pouvoir rouvrir un onglet, Chrome écrivait en clair sur le disque le contenu de tous les champs affichés : titre d'une tâche ou d'une note, message en cours, recherche, **et le mot de passe de NEXUS si on l'affichait avec l'œil**. Chaque champ de NEXUS et de ses extensions l'interdit désormais.
- **Corrigé** : l'aperçu d'une page HTML jointe, ou d'un PDF illisible par NEXUS, y écrivait tout le fichier.
- **Corrigé** : après la déconnexion, le texte déchiffré restait dans la page. Elle est maintenant rechargée, une fois les fiches ouvertes enregistrées. Chrome peut redemander l'accès au dossier partagé à la connexion suivante.
- La base de données, elle, était bien chiffrée. Détail dans `DECISIONS_SECURITE.md`. Nouveau test : `traces.test.js`.

## Mise à jour incrémentale - Janvier 2027 (Correcteur 1.0.1, revue de sécurité)

- **Corrigé** : si la vérification orthographique avancée de Chrome était activée, elle pouvait envoyer le texte du Correcteur à Google. Elle y est coupée.
- **Corrigé** : l'IA pouvait inventer un passage à la place d'une ligne vide, dans un texte long ; une réponse vide pouvait remplacer le texte ; la mémoire de l'IA n'était pas rendue après une panne.
- Données personnelles : IBAN, téléphones écrits avec des barres et dates de naissance sans jour sont repérés ; le destinataire est contrôlé aussi.

## Mise à jour incrémentale - Janvier 2027 (Correcteur)

- **Nouvelle extension, `Documents › Correcteur`** : corriger l'orthographe, corriger et reformuler, ou rédiger un texte selon une demande (destinataire, ton, longueur). Elle se coupe dans `Réglages › Extensions`.
- **L'IA est celle de Chrome et travaille sur le poste** : aucun texte n'est envoyé ni enregistré, sans compte ni clé. Chrome la télécharge une seule fois, au clic sur **Préparer l'IA** : il faut Chrome 149 et 22 Go libres sur le disque.
- Un rappel permanent demande de ne saisir aucune donnée personnelle ou sensible. Numéros de sécurité sociale, téléphones, e-mails et dates de naissance sont repérés et se masquent d'un clic ; les noms et la santé ne peuvent pas l'être.
- Les changements sont surlignés, et rien n'est remplacé sans accord. Un nombre ou un sigle modifié par l'IA est signalé.
- Le vocabulaire du service (« PCH : prestation de compensation du handicap ») se complète sur chaque poste.
- Nouveau test : `correcteur.test.js`, avec une IA fictive. La qualité des corrections est à juger avec la vraie.

## Mise à jour incrémentale - Janvier 2027 (période d'une tâche)

- **Corrigé** : dans la liste des tâches, une échéance sur une période passait sous le statut. Elle s'écrit maintenant en court (« 23 → 31 déc. ») dans une colonne plus large ; les dates complètes restent au survol. De même dans un projet et dans la liste des projets.

## Mise à jour incrémentale - Janvier 2027 (phrase secrète des projets)

- **Nouveaux projets** : la phrase secrète est six fois plus longue à deviner (600 000 calculs au lieu de 100 000, comme le mot de passe du poste).
- **Projets déjà partagés avec une phrase** : ils reçoivent une clé tirée au hasard, et leur historique comme leurs fichiers sont rechiffrés en arrière-plan. Les membres n'ont rien à faire. **L'ancienne phrase ne sert plus** : ajoutez la personne aux membres du projet pour l'inviter.
- Cela se fait quand un responsable du projet ouvre NEXUS, si l'équipe a un mot de passe et si tous les membres ont ouvert une version récente. Sinon, une notification nomme les personnes attendues.
- Un projet lisible par toute l'équipe garde sa clé. Un poste pas encore à jour ne peut pas rejoindre un **nouveau** projet par sa phrase ; une invitation fonctionne.
- **Corrigé** : une personne qui a deux ordinateurs reçoit sur les deux la nouvelle clé d'un projet.
- Nouveaux tests dans `cle-projet.test.js`. Détail dans `DECISIONS_SECURITE.md`.

## Mise à jour incrémentale - Janvier 2027 (revue du code)

- **Corrigé** : la notification d'un message du canal général ou d'un groupe ouvrait la conversation privée de son auteur. Elle ouvre la bonne.
- **Sécurité** : un fichier contenu dans un message n'est plus un lien ; le clic droit et le clic du milieu ne contournent plus le refus des programmes. Détail des autres points dans `DECISIONS_SECURITE.md`.
- **Code** : 3 250 lignes de moins (JavaScript et styles), sans fonction retirée. Formats des données et du chiffrement inchangés : un poste à jour et un poste qui ne l'est pas se lisent.
- **Styles** : thème clair et thème sombre sont réunis par `light-dark()` quand c'est possible. Il faut Chrome ou Edge 123 ou plus récent ; les menus de NEXUS en demandaient déjà la version 125.
- Nouveaux fichiers : `js/taskmda-team-shell.js` et `js/taskmda-team-preview.js`.
- Fichiers à supprimer sur un poste déjà installé : `js/taskmda-app-init.js`, `taskmda-doc.js`, `taskmda-project.js`, `taskmda-shell.js`, `taskmda-task-lifecycle-domain.js` et `taskmda-theme.js`. Ils ne sont plus chargés.
- Nouveaux tests dans `messagerie-fil.test.js`. `messages-prives.test.js` appelait une mauvaise fonction pour former un groupe : corrigé.

## Mise à jour incrémentale - Janvier 2027 (section « Documents » des fiches)

- **Même section partout** : tâche, note, projet, information, version de logiciel et proposition ont les mêmes boutons et la même liste. Sous chaque bouton, une phrase dit ce qu'il fait ; de même dans les menus **Ajouter un document**.
- **Lier un fichier de ce poste** est aussi proposé dans une information, une version de logiciel et une proposition ; **Lier un document du projet**, dans une note de projet.
- **Un fichier lié se reconnaît** : une icône, et « Fichier lié, sur le poste de … », dans les fiches et dans la rubrique Documents. Un fichier lié avant cette mise à jour n'indique pas de nom.
- **Corrigé** : un fichier Word ou Excel lié ne s'ouvrait pas depuis la fiche d'une tâche.
- **Corrigé** : après la fermeture de Chrome, NEXUS redemande l'accord de lire un fichier lié, au lieu d'afficher « Fichier illisible ».
- Un fichier lié qui ne s'ouvre pas dit pourquoi : il est sur un autre poste, déplacé, ou l'accord a été refusé.
- Code : une seule section (`fileRows` et `fileActions`, dans `taskmda-library.js`) remplace quatre présentations. Nouveau test : `fichiers-lies.test.js`.

## Mise à jour incrémentale - Janvier 2027 (taille du texte : la fiche seulement)

- **Fil d'info** : agrandir le texte dans la fiche d'une information ne change plus la taille du texte dans le fil, ni sur l'accueil. Le choix reste gardé d'une fiche à l'autre.

## Mise à jour incrémentale - Janvier 2027 (ViaTrajectoire pour les personnes âgées)

- **Cartographie (1.0.2)** : la fiche d'un EHPAD ou d'une unité de soins de longue durée ouvre sa fiche ViaTrajectoire, comme pour le handicap.
- Adresse vérifiée sur le site le 1er janvier 2027 : dans l'Orne, 52 des 53 établissements classés EHPAD et les 2 unités de soins de longue durée ont une fiche. L'exception est l'accueil de jour L'Intermède, classé EHPAD dans FINESS.
- Pas de lien pour les résidences autonomie, les accueils de jour et les EHPA : ceux de l'Orne qui ont été essayés (18, 3 et 1) n'ont pas de fiche dans ViaTrajectoire.

## Mise à jour incrémentale - Janvier 2027 (« Établissements et adresses » retirée)

- **La page `Réglages › Établissements et adresses` est retirée** : la Cartographie cherche désormais les structures et les adresses.
- Partent avec elle le contrôle des fiches FINESS, les e-mails de l'Annuaire Santé et leur clé d'accès, effacée de chaque poste à l'ouverture. NEXUS n'interroge plus l'API de l'Agence du numérique en santé.
- Départements et catégories FINESS retournent dans l'extension Cartographie (1.0.1), seule à s'en servir.
- Fichiers à supprimer sur un poste déjà installé : `js/taskmda-via-annuaire.js` et `js/taskmda-finess.js`. Ils ne sont plus chargés.

## Mise à jour incrémentale - Janvier 2027 (taille du texte)

- **Lire plus gros** : en haut d'une information du Fil d'info ouverte, deux boutons agrandissent le texte jusqu'à 200 % ; `Ctrl` + molette aussi. Le choix vaut pour toutes les informations, dans la liste et sur l'accueil. Il est gardé sur le poste, et ne change rien pour les collègues.
- Ce zoom est celui des lecteurs PDF et Word, désormais commun (`TaskMDAReader.createZoom`). Les réglages d'affichage s'enregistrent par une seule fonction (`saveDisplay`).
- **Taille d'un passage, pour qui écrit** : Petite, Taille normale, Grande ou Très grande, dans la barre de l'éditeur. Le choix est visible d'emblée dans le Fil d'info ; il sert aussi aux notes, aux tâches, aux projets et aux procédures, qui ont le même éditeur.
- La taille est gardée à l'affichage et dans les exports d'une note ou d'une information (page web, PDF, Word).
- **Corrigé** : en thème sombre, les listes de la barre (titres, tailles) étaient écrites en clair sur blanc.

## Mise à jour incrémentale - Décembre 2026 (extensions)

- **Extensions** : des rubriques peuvent s'ajouter à NEXUS sans toucher à son code, chacune dans son dossier, `extensions/<identifiant>/`. Elles se déclarent par `NexusAPI.extensions.register`. Guide et exemple complet dans `extensions/LISEZMOI.md`.
- **Réglages › Extensions** : activer ou couper une extension sur ce poste, sans recharger ; l'administrateur en ajoute une depuis un fichier `.zip`, la met à jour ou la retire. NEXUS contrôle l'archive et prévient qu'une extension peut lire toutes les données.
- **La Cartographie devient la première extension** : code, styles, aide et bibliothèques de carte sont dans `extensions/cartography/`. Rien ne change à l'usage, sauf son onglet, placé après RGPD. Les fichiers déjà importés sont repris.
- NEXUS s'ouvre sans rien charger d'une extension coupée ; une extension en panne n'empêche pas l'ouverture, et le motif s'affiche dans les Réglages.
- `Réglages › Établissements et adresses` ne dépend plus de la Cartographie : départements et catégories FINESS sont dans `taskmda-finess.js`.
- **Corrigé** : en thème sombre, un interrupteur activé des Réglages ressemblait à un interrupteur coupé.
- Tests : `extensions.test.js`, qui installe l'exemple du guide.

## Mise à jour incrémentale - Décembre 2026 (revue de code)

- **Faille corrigée** : un document piégé, publié par un membre d'un projet, pouvait faire effacer ou réécrire par le poste d'un collègue un fichier du dossier partagé qui n'est pas un document (fichier de l'administrateur, par exemple). NEXUS ne touche plus qu'au contenu de `documents/`.
- **Versions des documents** : rétablir une version d'un autre format redonne au document la bonne extension ; un historique abîmé ou piégé, reçu d'un autre poste, ne bloque plus la rubrique Documents et n'insère rien dans la fiche.
- **Fiche de tâche** : renoncer à changer une tâche de projet réaffiche son vrai projet ; une date abîmée n'empêche plus d'ouvrir la fiche.
- **Code allégé, sans fonction retirée** : 2 154 lignes de JavaScript en moins (44 889 → 42 735). Les quinze fichiers les plus anciens en perdent 27 % : contrôles répétés, replis jamais utilisés, étapes intermédiaires. Les fiches partagent leur mécanique d'affichage (`TaskMDAUI.createDrawer`).
- Tests : versions piégées, chemins hors de `documents/`, déplacement refusé, date abîmée, e-mails types et tâche terminée ajoutés. Ancien et nouveau code comparés sur 145 000 cas tirés au hasard.

## Mise à jour incrémentale - Décembre 2026 (versions des documents)

- **Déposer une nouvelle version** depuis la fiche d'un document, quel que soit son format, avec un commentaire facultatif. Le document garde son nom, ses liens et son partage.
- La fiche liste les 10 dernières versions : date, auteur, taille, commentaire. Chacune s'ouvre et se télécharge ; elle peut redevenir l'actuelle, ou être effacée définitivement avec son fichier.
- Modifier un texte ou un classeur dans NEXUS, ou remplacer un fichier Word, garde aussi le contenu précédent. Il était effacé jusqu'ici.
- Effacer un document de la corbeille efface toutes ses versions. Les pièces jointes des tâches n'ont pas de versions.
- Tous les postes doivent être à jour : une version antérieure de NEXUS efface le fichier qu'elle remplace s'il n'a pas encore d'historique.

## Mise à jour incrémentale - Décembre 2026 (importance dans les Actualités majeures)

- Sur l'accueil, une information **Importante** ou **Urgente** porte maintenant son étiquette, comme dans le Fil d'info : dans **Actualités majeures**, et dans **Échanges** pour la dernière publiée. Dans les listes, elle suit le titre.
- L'orange des étiquettes (« Importante », « En validation », « À préciser », risque moyen) est plus soutenu, et leur texte aussi.

## Mise à jour incrémentale - Décembre 2026 (tâche convertie en événement)

- **Convertir en événement**, dans les actions d'une tâche (fiche, listes, projet) : la date de la tâche est proposée, l'horaire peut être ajouté ; la description, les sous-tâches et les responsables passent dans les précisions de l'événement. La tâche est archivée, supprimée ou gardée, au choix. « Annuler » défait le tout.

## Mise à jour incrémentale - Décembre 2026 (alerte « NEXUS dans le dossier partagé »)

- Elle revenait, non lue, à chaque connexion. Elle n'apparaît plus qu'une fois par emplacement, qu'elle indique.

## Mise à jour incrémentale - Décembre 2026 (images des documents Word)

- Le lecteur Word affiche les images placées devant ou derrière le texte (logo d'en-tête, filigrane, cachet), les images groupées, celles qui remplissent une forme et les objets Office. Elles manquaient sans avertissement.
- Une image qu'un navigateur ne sait pas lire (EMF, WMF, TIFF), ou qui n'est pas enregistrée dans le document, laisse un cadre qui l'explique.
- Graphiques, SmartArt et textes placés dans un groupe d'images ne sont toujours pas affichés.

## Mise à jour incrémentale - Décembre 2026 (contrôle de sécurité)

- **Failles corrigées** : un texte piégé reçu d'un collègue ou d'un poste infecté pouvait exécuter du code depuis l'heure d'un événement, l'icône d'une communauté, la date d'un exercice, la version d'un modèle, le titre d'un agent ou une description Workflow.
- **Barrière générale** : politique de sécurité de la page (CSP). Aucun code hors des fichiers de l'application, aucun envoi hors des services listés. Les boutons écrits en HTML passent par `callAttrs` ; `jsArg` est retiré.
- **Fichiers** : un programme (`.exe`, `.bat`, `.js`, `.lnk`…) n'est ni joint ni téléchargé, même déguisé ; un fichier à macros ou une page HTML demande une confirmation. Une page HTML jointe s'affiche sans ses scripts.
- **Bibliothèques** : PDF.js 6.5.438, html2pdf.js 0.14.0 (jsPDF 4.2.1, DOMPurify 3.5.2) et Mammoth 1.13.1 (underscore 1.13.9) remplacent des versions aux failles publiées. Elles s'assemblent avec `outils/assembler-bibliotheques.mjs`. `vendor/pdf.worker.min.js` ne sert plus : à supprimer. Les autres ont été comparées aux paquets d'origine.
- **Éditeur de texte** : tout HTML est lu à part et débarrassé de ce qui pourrait s'exécuter avant d'entrer dans Quill, ce qui ferme la CVE-2021-3163, sans version corrigée.
- **Installation** : NEXUS prévient s'il est rangé dans le dossier partagé. Photo de profil distante ignorée ; Annuaire Santé limité aux adresses `https://` en `.gouv.fr`.
- Tests : `securite.test.js` (contenus piégés, politique de la page, empreinte de chaque bibliothèque). Constats et risques restants dans `DECISIONS_SECURITE.md`.

## Mise à jour incrémentale - Décembre 2026 (harmonisation des nouveautés)

- **Lecteurs PDF et Word** : un seul cadre (`taskmda-reader.js`), chaque format ne fournissant que ses pages. Dans un document Word, agrandir garde désormais la page lue, la recherche part de la page affichée et ne bloque plus la frappe, et `Ctrl + F` ne s'ouvre plus derrière une question.
- **Déplacement d'une tâche** : passe par `NexusAPI.tasks.move`, comme celui d'un document. Droits et pièces jointes sont vérifiés avant toute écriture.
- **Workflow, tâches** : la liste et le tableau montrent de nouveau la pastille d'un agent, et le nom d'un groupe, d'un service ou d'une communauté. « Les miennes » comprend les tâches de mes groupes et de mes services.
- **Importance** : filtre ajouté dans Notes, Fil d'info et Propositions ; étiquettes au même style que les statuts.
- **Accueil** : une tâche récurrente due aujourd'hui n'est plus répétée dans l'agenda ; elle reste dans « Mes tâches ».
- Doublons retirés : dates d'e-mail, position dans la cartographie, rattachement des comptes aux agents, normalisation de l'importance, responsable de secours dans Workflow.
- README : docx-preview, JSZip et PPTXjs ajoutés aux bibliothèques, avec leur version.

## Mise à jour incrémentale - Décembre 2026 (corrections après revue de code)

- **Workflow, attribution** : renseigner « Attribuée par » n'efface plus le responsable d'une tâche ancienne. « Attribuée à » et « Attribuée par » passent par le même enregistrement que les autres champs : bandeau « Annuler », historique de la fiche et restauration. `NexusAPI.workflow.assignTask` est retiré ; un destinataire supprimé entre-temps reste refusé.
- **Workflow, suppression** : supprimer un agent, un groupe, un service ou une communauté annonce de nouveau les tâches qui le citent, puis retire ce lien. L'import d'une organisation relie l'attribution aux éléments déjà connus.
- **Workflow, recherche** : une tâche se trouve par le nom de son destinataire ou de son émetteur ; les filtres Service et Groupe en tiennent compte.
- **Tâche déplacée** : les liens d'une proposition, d'une information ou d'une fiche RGPD la retrouvent (`movedFrom`), et sa date de création est gardée (`movedAt` ordonne les changements). La fiche n'annonce plus à tort « Cette tâche n'existe plus », et « Annuler » rouvre la tâche d'origine.
- **Tâche retirée d'un projet partagé** : la confirmation prévient que les autres membres ne la verront plus ; elle devient « Moi seul », car une tâche hors projet reste sur ce poste.
- **Dates** : une période commencée mais pas finie (« du 22 décembre au 5 janvier ») est proposée en entier au calendrier.
- **Aperçus** : la feuille de style d'un e-mail ne s'affiche plus dans son texte ; la recherche Word amène à l'écran le résultat choisi, pas seulement sa page.
- **Propositions** : les agents homonymes sont distingués par leur service ou leur poste. Un document personnel est signalé dans le brouillon, avec « Partager avec l'équipe ».
- **Sauvegardes automatiques** : les octets compressés sont chiffrés directement et écrits en base64, soit un fichier environ deux fois plus petit. Tous les formats précédents se restaurent ; un poste à mettre à jour le dit clairement.
- Champ de fichier en double retiré du Fil d'info ; aide des validateurs complétée.
- Tests : `sauvegardes`, `apercus` et `importance` ajoutés ; attribution, suppression, déplacement, homonymes et documents personnels couverts ; tests de l'ancien affichage mis à jour.

## Mise à jour incrémentale - Décembre 2026 (sauvegardes automatiques moins volumineuses)

- Les nouvelles sauvegardes automatiques sont compressées avant chiffrement. La restauration continue de lire les sauvegardes précédentes non compressées.

## Mise à jour incrémentale - Décembre 2026 (agents comme validateurs des propositions)

- Les agents Workflow reliés à un compte peuvent être choisis comme validateurs individuels ; les avis donnés par leur compte répondent aussi à cette validation.
- La fiche distingue les agents des groupes, services et communautés, qui gardent leur validation collective.

## Mise à jour incrémentale - Décembre 2026 (déplacement des tâches entre projets)

- Dans une fiche modifiable, le sélecteur **Projet** permet de laisser une tâche hors projet, de la détacher de son projet ou de la déplacer vers un autre projet accessible.
- Le déplacement demande confirmation, conserve les responsables, sous-tâches et pièces jointes, et propose une annulation. Les lots, groupes et documents liés au projet ne sont pas déplacés.

## Mise à jour incrémentale - Décembre 2026 (lecture des fichiers EML)

- Les fiches de document affichent les messages `.eml` avec leur objet, expéditeur, destinataires, date, corps et pièces jointes téléchargeables.
- Le corps HTML est assaini avant affichage ; les images intégrées sont affichées localement et les images distantes ne sont pas chargées automatiquement.

## Mise à jour incrémentale - Décembre 2026 (aperçu Word et PowerPoint)

- Les fiches de document affichent les fichiers `.docx` et `.pptx` avec un rendu visuel dans le navigateur, en conservant la mise en page et les diapositives autant que le permettent les formats.
- Les lecteurs sont fournis localement et chargés à la demande. Les formats `.doc` et `.ppt` restent à télécharger.
- Pour les fichiers non fiables, l'aperçu Word ignore le HTML embarqué et filtre les liens ; l'aperçu PowerPoint désactive les médias et limite le dépaquetage des présentations.
- Certains éléments complexes peuvent différer du rendu de Microsoft Office.

## Mise à jour incrémentale - Décembre 2026 (commandes du lecteur Word)

- Le lecteur `.docx` reprend les commandes du lecteur PDF : pages précédente/suivante, numéro de page, zoom, recherche avec résultats et plein écran.
- L’aide « Ctrl + molette » est visible à côté du zoom, dans les lecteurs PDF et Word.

## Mise à jour incrémentale - Décembre 2026 (ajout de fichiers dans les fiches)

- Les fiches qui acceptent des documents partagent le même lien **Joindre des fichiers** et indiquent que les fichiers peuvent être glissés-déposés n'importe où dans la fiche.
- La zone de dépôt couvrant la fiche entière reste active ; les autres moyens de lier un document restent disponibles.

## Mise à jour incrémentale - Décembre 2026 (importance des notes, informations et propositions)

- Les notes, informations du Fil d'info et propositions proposent trois niveaux : **Normale**, **Importante** et **Urgente**. « Normale » reste discrète ; les deux niveaux supérieurs sont visibles dans les fiches et les listes.
- Une note publiée dans le Fil d'info transmet son importance. Une proposition acceptée conserve aussi son niveau lorsqu'elle devient une information.
- Modifier l'importance d'une proposition ne redemande pas les avis déjà donnés.

## Mise à jour incrémentale - Décembre 2026 (tâches récurrentes dans l'agenda d'accueil)

- L'agenda de l'accueil affiche aussi les tâches récurrentes à réaliser aujourd'hui, avec le libellé « Tâche récurrente » ; un clic ouvre directement la tâche.

## Mise à jour incrémentale - Décembre 2026 (attribution des tâches Workflow)

- Les tâches Workflow peuvent être attribuées à un agent, un groupe, un service ou une communauté ; l'entité émettrice est enregistrée avec le destinataire.
- NexusAPI valide les entités référencées, conserve l'ancien champ responsable agent pour compatibilité, et journalise l'attribution avec l'utilisateur qui l'a enregistrée.

## Mise à jour incrémentale - Décembre 2026 (associer une tâche hors projet à un projet)

- Fiche d’une tâche hors projet existante : le sélecteur **Projet** (`#task-sheet-project-choice`) s’affiche désormais dès qu’au moins un projet modifiable existe.
- Choisir un projet déplace la tâche via `moveStandaloneTaskToProject()` (création dans le projet avec copie des sous-tâches, responsables et pièces jointes, puis retrait de la tâche hors projet d’origine) et ouvre la tâche déplacée. Le bandeau **Annuler** remet la tâche hors projet à l’identique.
- `loadTaskChoices()` charge la liste des projets accessibles pour les tâches hors projet existantes.
- Tests : scénario de déplacement et annulation ajouté dans `tests/fiche-tache.test.js`.

## Mise à jour incrémentale - Décembre 2026 (dates passées écartées pour le calendrier)

- Détection des dates à inscrire au calendrier (`TaskMDAQuickEntry.findMoment`) :
  - les espaces multiples ou retours à la ligne avant une année (« Le 15 mars  2025 ») sont réduits, évitant qu’une date de 2025 bascule à l’année suivante ;
  - dans une plage dont l’année n’apparaît qu’à la fin (« Du 15 mars au 20 avril 2025 », « Du 15/03 au 20/04/2025 »), le début hérite de cette année au lieu d’être projeté dans le futur ;
  - un paramètre `minDay` permet de conserver `createdAt` pour interpréter les dates sans année tout en ignorant les dates antérieures au jour actuel (`taskmda-items.js`, `taskmda-feed.js`).
- `TaskMDAFeed.toEvent` : une date déjà passée n’est plus pré-remplie à l’ouverture d’un nouvel événement (remplacée par la date du jour).
- Tests : cas de reproduction ajoutés dans `tests/saisie.test.js`.

## Mise à jour incrémentale - Décembre 2026 (note vers proposition)

- Notes (liste, fiche et notes de projet) : entrée **Créer une proposition…** dans le menu d’une note, qui ouvre la fiche de création de proposition pré-remplie via `proposalsRuntime.compose()` sans modifier `NexusAPI`.
- Pour une note hors projet, le titre, le texte et les documents liés sont repris ; pour une note de projet, seul le titre est repris afin de ne pas divulguer son contenu ou ses fichiers à toute l’équipe.
- Tests : vérifications ajoutées dans `tests/notes-calendrier.test.js` (menu liste, fiche avec sauvegarde avant ouverture, note de projet).

## Mise à jour incrémentale - Décembre 2026 (position du navigateur en départ de trajet)

- Cartographie › Adresses et trajet : bouton « Utiliser ma position » à côté du champ « Adresse de départ » lorsqu'aucune étape n'est encore saisie.
- Sur clic, récupère la position via le navigateur, recherche l'adresse la plus proche via la Base Adresse Nationale et l'inscrit directement comme étape de départ (`D`) en centrant la carte dessus ; en cas d'indisponibilité de la BAN, utilise les coordonnées brutes sous le libellé « Ma position » (source « Position du navigateur » dans la fiche).
- Messages d'état explicites en cas de géolocalisation indisponible, refusée ou expirée ; le bouton est masqué dès qu'un départ est défini.
- Suppression d'une étape (ou « Tout effacer ») : retire aussi la recherche de proximité associée (« Autour de … ») et rétablit la sélection de départements précédente.
- Tests : ajout du scénario de géolocalisation (refus, repli GPS sans BAN, succès avec BAN, disparition de « Autour de … » à la suppression) dans `tests/cartographie.test.js`.

## Mise à jour incrémentale - Décembre 2026 (propositions à valider)

- Nouvelle rubrique « Propositions », dans Échanges : un agent propose une évolution métier, fonctionnelle ou autre, avec ses documents et une date souhaitée, et choisit qui la valide parmi les personnes et les communautés, services et groupes de Workflow.
- Chaque validateur répond « D'accord », « Précision » ou « Refuser » ; un motif est demandé pour les deux derniers. Un service ou un groupe compte pour une réponse, celle de la première personne qui la donne. Personne ne valide sa propre proposition.
- Décision : tous doivent être d'accord, ou un seul accord suffit, au choix de l'auteur. Changer le texte, les documents ou les validateurs redemande les avis ; une proposition acceptée ne se modifie plus.
- Notifications aux validateurs et à l'auteur, « 2 propositions à valider » à l'accueil, filtres « À valider par moi », « Mes propositions », « En cours » et « Décidées ». « Proposition » s'ajoute au bouton « Nouveau » et à `Ctrl + K`.
- Une proposition acceptée devient une tâche, un projet ou une information du Fil d'info, avec un lien. « Annuler » défait la tâche ou l'information et son lien.
- Un groupe où personne d'autre que l'auteur n'a de compte relié ne peut pas être choisi : NEXUS dit pourquoi.
- Base locale : version 24, deux magasins ajoutés. **Mettre à jour tous les postes** : un poste plus ancien ne montre pas les propositions.
- Code : domaine `NexusAPI.proposals` ; chaque avis est un élément partagé à part, écrit et signé par son auteur, pour que deux avis simultanés soient gardés. La zone de dépôt de fichiers et leur rangement, jusque-là propres à la fiche d'une version, deviennent communs à la fiche de droite.
- Tests : nouveau fichier `propositions.test.js` ; `accueil-menu.test.js`, `organisation-code.test.js`.

## Mise à jour incrémentale - Décembre 2026 (des notes au calendrier)

- Une note s'inscrit au calendrier comme une information du fil : par « Ajouter au calendrier… », dans le menu de la liste, de la fiche ou d'un projet, ou par le bouton qui apparaît quand une date à venir est écrite dans son texte, même pendant la saisie.
- L'événement porte un lien vers la note, et la note la date de son événement. Ouvert depuis la fiche d'une note, l'événement y ramène une fois créé ou abandonné.
- Une note publiée dans le fil et son information partagent le même événement. Le texte d'une note de projet, réservé à ses membres, n'est pas recopié.
- Lecture des dates plus rapide sur les longs textes.
- Tests : nouveau fichier `notes-calendrier.test.js` ; `fil-calendrier.test.js` ; `robustesse.test.js` laisse 10 secondes à chaque relecture du dossier, au lieu de 10 pour deux.

## Mise à jour incrémentale - Décembre 2026 (du Fil d'info au calendrier)

- Fil d'info : « Ajouter au calendrier… », dans le menu d'une information, d'une note publiée ou de l'annonce d'une évolution. L'événement s'ouvre déjà rempli ; rien n'est inscrit avant « Créer l'événement », et il est pour soi seul par défaut.
- NEXUS lit la date et les heures dans le texte (« jeudi 7 janvier à 14 h », « du 12 au 14 janvier ») à partir du jour de publication. Si elle est à venir, un bouton « Ajouter au calendrier : jeudi 7 janvier » apparaît sous l'information. Pour une évolution métier, c'est sa date d'application.
- Une information inscrite porte la date de son événement, et l'événement un lien vers elle. Dans « Actualités majeures », elle revient la veille.
- Le texte d'une information réservée à des unités n'est pas recopié dans l'événement.
- Tests : nouveau fichier `fil-calendrier.test.js` ; `saisie.test.js`.

## Mise à jour incrémentale - Décembre 2026 (déposer des fichiers sur une version)

- État du SI, fiche d'une version : une zone de dépôt remplace le bouton « Joindre un fichier ». Les fichiers se déposent sur la zone ou n'importe où sur la fiche, ou se choisissent d'un clic. Ils sont aussi rangés dans Documents, et « Annuler » les retire des deux.
- Nouvelle version : des fichiers peuvent être joints avant « Créer ». Ils ne sont enregistrés qu'avec elle.
- Code : la zone de dépôt de la cartographie devient commune (`.drop-zone`) ; `readDocumentFilesFromInput`, sans autre usage, est supprimée.
- Tests : nouveau fichier `fichiers-version.test.js`.

## Mise à jour incrémentale - Décembre 2026 (informations internes et externes)

- Fil d'info : une information est interne, de la MDA ou du Département, sauf si son auteur la dit externe et donne sa source. Une externe porte l'étiquette « Externe · CNSA », par exemple ; une interne n'a pas de marque. Les sources courantes et celles déjà employées sont proposées, et l'origine se corrige avec « Modifier ».
- Deux filtres, « Internes » et « Externes » ; la recherche trouve aussi la source.
- Informations déjà publiées : l'annonce d'une évolution métier et une actualité relevée de la CNSA sont reconnues comme externes. Les autres restent internes tant que leur auteur ne les corrige pas.
- Accueil, « Actualités majeures » : la raison de lire (date proche, mention, votre unité, votre tâche) commande toujours l'ordre. À raison égale, les internes et les évolutions qui portent une consigne passent devant les externes.
- Tests : nouveau fichier `origine-informations.test.js` ; `lecture-pdf.test.js` attend que la page soit dessinée.

## Mise à jour incrémentale - Décembre 2026 (alignement et surlignage enregistrés)

- Corrigé : l'alignement et le surlignage mis avec la barre de l'éditeur disparaissaient à l'enregistrement, dans tous les textes. Ils sont gardés, affichés, et repris dans les exports en page web, PDF et Word. Un texte enregistré avant cette mise à jour ne les retrouve pas.
- Un fond blanc ou presque, collé d'une page web, n'est pas gardé. En mode sombre, un passage surligné garde son texte foncé.
- Corrigé : un second émoji dépassait sous le bouton « Insérer un emoji ».
- Tests : nouveau fichier `mise-en-forme.test.js` ; `fichier-administrateur.test.js` ne dépend plus de l'ordre des homonymes.

## Mise à jour incrémentale - Décembre 2026 (tableaux dans les textes)

- Un tableau copié depuis Excel, Word ou un message se colle en vrai tableau dans les notes, les informations du fil, les descriptions de tâche et de projet et les procédures. Auparavant, ses cellules étaient mises bout à bout. Cellules fusionnées, gras, italique, liens et titres sont gardés ; couleurs, polices et largeurs ne le sont pas. Les lignes masquées dans Excel et les tableaux de mise en page des messages sont écartés.
- Bouton « Tableau » : insère un tableau vide ; dans un tableau, ajoute ou supprime une ligne ou une colonne, et met la première ligne en titre.
- Au clavier : Tab passe à la cellule suivante et ajoute une ligne à la fin, les flèches changent de ligne et sortent du tableau, Ctrl + Z annule. Retour arrière sous un tableau y place le curseur au lieu de l'effacer.
- Lecture et exports : tableaux avec bordures, qui défilent s'ils sont trop larges ; l'export Word garde les cellules fusionnées sur plusieurs lignes.
- Quand le texte d'un collègue arrive pendant la saisie, le curseur reste dans sa cellule ; après une image ou un tableau, il n'est plus décalé.
- « Digérer document » ne remplace plus un texte qui ne contient qu'une image ou un tableau, et reprend les tableaux des fichiers Word.
- Code : nouveau fichier `taskmda-editor-tables.js`.
- Tests : nouveau fichier `tableaux.test.js`.

## Mise à jour incrémentale - Décembre 2026 (lire un PDF en plein écran)

- Bouton « Plein écran » dans la barre du PDF : il ne reste que la barre et les pages. La page lue, le zoom et la recherche sont gardés ; les flèches et Page suivante font défiler aussitôt. Échap ou le même bouton pour en sortir.
- À 100 %, une page ne dépasse pas 1 100 pixels de large : sur un grand écran, les lignes restent lisibles.
- Tests : `lecture-pdf.test.js`.

## Mise à jour incrémentale - Décembre 2026 (rechercher dans un PDF)

- Loupe ou Ctrl + F dans un PDF ouvert : la recherche porte sur tout le document, y compris les pages pas encore affichées. Accents, majuscules, forme de l'apostrophe et fins de ligne ne comptent pas.
- Les résultats sont surlignés et comptés, à partir de la page lue. Entrée passe au suivant, Maj + Entrée au précédent, Échap ferme la recherche sans fermer la fiche.
- Un PDF sans texte, sans doute scanné, est signalé au lieu d'annoncer « Aucun résultat ».
- Limite : un mot coupé par un trait d'union en fin de ligne n'est pas retrouvé.
- Tests : `lecture-pdf.test.js`.

## Mise à jour incrémentale - Décembre 2026 (lecture des PDF)

- Les pages d'un PDF se suivent et défilent dans la fiche, au lieu de s'afficher une par une. Chaque page est dessinée quand elle approche, puis libérée : un long document s'ouvre sans attendre.
- Barre toujours en vue : page précédente ou suivante, numéro de page à saisir, zoom de 50 à 400 % (aussi avec Ctrl + molette). La page lue reste la même quand on zoome ou qu'on agrandit la fiche.
- Le texte du PDF se sélectionne et se copie, sauf dans un document scanné, qui n'est qu'une image.
- L'aperçu d'un PDF n'est plus coupé par « Tout afficher ».
- Code : nouveau fichier `taskmda-pdf-reader.js`, qui remplace l'ancien aperçu page par page.
- Tests : nouveau fichier `lecture-pdf.test.js`.

## Mise à jour incrémentale - Décembre 2026 (page d'entrée et homonymes dans les droits)

- La page d'entrée s'appelle `index.html` (auparavant `taskmda-team.html`). Les tests, la configuration de Tailwind et la documentation suivent. Les entrées plus anciennes de ce journal gardent l'ancien nom.
- Réglages › Personnes et droits : votre compte est suivi de « (vous) », et deux personnes de même nom sont distinguées par leur service, leur poste ou la fin de leur compte, comme dans les tâches et la messagerie. C'est aussi le cas du bandeau qui dit qui gère ces réglages.
- Tests : `fichier-administrateur.test.js`.

## Mise à jour incrémentale - Décembre 2026 (reprendre l'administration après une mise à jour)

- Corrigé : « Reprendre l'administration » manquait dans Réglages › Personnes et droits quand le fichier de l'administrateur n'avait encore jamais été signé. Un poste mis à jour depuis une ancienne version, où le super-administrateur était reconnu par son nom, restait alors sans aucun droit.
- Tests : `fichier-administrateur.test.js`.

## Mise à jour incrémentale - Décembre 2026 (revue des logiciels, des modules et de l'import)

- Réutiliser l'ancien nom d'un logiciel renommé n'écrase plus sa fiche : une autre fiche est créée. Au renommage, les versions suivent le nouveau nom.
- Supprimer un logiciel ne retire que ses versions : celles d'un doublon, ou d'un logiciel qui a repris son ancien nom, restent.
- Workflow montre la version en place en production, comme État du SI, et non la dernière modifiée ni une version à venir. Dans la fiche, les versions sont rangées par date.
- Import : un groupe, un rôle ou une tâche de même nom dans un autre service ou un autre processus est une autre fiche. Un seul fichier peut être choisi.
- Modules rattachés sur deux postes en même temps : le module d'un module revient au premier socle, et tout rattachement proposé s'affiche.
- Workflow refuse, comme État du SI, de supprimer un logiciel cité par une tâche ouverte, et dit combien de tâches le citent.
- Code : la règle « un seul niveau de modules » est écrite une seule fois, et les alertes de compatibilité n'ont plus qu'une phrase.
- Tests : `modules.test.js`, `workflow.test.js`.

## Mise à jour incrémentale - Décembre 2026 (modules d'un logiciel)

- Un logiciel peut faire partie d'un autre : SOLIS et ses modules MDPH, ASG, par exemple. Un module reste un logiciel complet, avec ses versions, ses tâches, ses procédures, ses accès et ses évolutions métier, et évolue à son rythme. Un seul niveau : un module n'a pas de module.
- État du SI : modules rangés sous leur socle, dans la liste et dans l'export PDF. Bloc « Modules » dans la fiche du socle : un nom déjà connu est rattaché avec ses versions, un nouveau crée la fiche. « Fait partie de » dans la fiche du module, ici et dans Workflow.
- Compatibilité, dans la fiche d'une version : version minimale du socle pour un module, et de chaque module pour un socle. NEXUS signale en orange une version en place, prévue ou en validation qui demande plus que ce qui est là, et demande confirmation avant de la faire passer. Il ne bloque jamais.
- Les numéros de version se comparent nombre par nombre : 9.10 vient après 9.2, et 9.2.0 vaut 9.2.
- Workflow, « Et si ? » : la panne d'un socle touche aussi les étapes qui demandent un de ses modules ; celle d'un module ne touche que lui.
- Un socle qui a encore des modules ne se supprime pas : il faut d'abord les détacher ou les supprimer.
- Tests : nouveau fichier `modules.test.js`.

## Mise à jour incrémentale - Décembre 2026 (supprimer un logiciel depuis État du SI)

- État du SI : « Supprimer » dans le menu d'un logiciel et dans sa fiche. Sa fiche Workflow, ses accès et toutes ses versions partent ensemble, après confirmation, et reviennent avec « Annuler ». Les fichiers joints restent dans Documents.
- Un logiciel supprimé dans Workflow avant cette mise à jour, mais resté dans la liste à cause de ses versions, peut maintenant en être retiré.
- Tant qu'une tâche ouverte cite le logiciel, la suppression est refusée et NEXUS dit pourquoi : la tâche le ferait réapparaître.
- Workflow : supprimer un logiciel retire aussi ses versions, au lieu de les laisser dans État du SI. NEXUS les compte avant de confirmer.
- Tests : `si-rgpd.test.js`, `workflow.test.js`.

## Mise à jour incrémentale - Décembre 2026 (importer une organisation dans Workflow)

- Workflow, menu « … » : « Importer dans Workflow » charge un fichier JSON décrivant une organisation (services, groupes, postes, rôles, logiciels, procédures, processus et leurs étapes, tâches, plans de contingence). Un aperçu liste ce qui sera ajouté et ce qui est déjà là. L'import se fait en une fois et s'annule d'un clic juste après.
- Une fiche déjà présente, reconnue à son identifiant ou à son nom, est laissée telle quelle : importer deux fois le même fichier n'ajoute rien.
- Les processus, modèles et plans importés arrivent en brouillon, sans validation. Un agent importé ne reçoit pas le droit de modifier Workflow. Sans ce droit, l'import n'est pas proposé.
- L'export JSON de Workflow contient aussi les plans de contingence et leurs actions : ce fichier peut être importé sur un autre poste.
- Plan de contingence : le titre des actions s'affichait une lettre par ligne dans la fiche. C'est corrigé.
- Tests : `workflow.test.js`.

## Mise à jour incrémentale - Décembre 2026 (homonymes et tâches répétées)

- Fil d'info : quand deux personnes portent le même nom, la liste ouverte par `@` ajoute ce qui les distingue, par exemple « Marie Durand (Accueil) ». C'est leur service dans Workflow, sinon leur poste, sinon la fin de l'identifiant du compte. Seule la personne choisie est prévenue. Rien ne change pour les autres noms.
- Un nom d'homonyme écrit sans cette précision dans une mention prévient toutes les personnes qui le portent, au lieu d'une seule prise au hasard.
- Même distinction pour les responsables d'une tâche et les membres d'un projet, dans la fiche et dans l'onglet Équipe. Un nom qui désigne plusieurs personnes y est refusé : il faut choisir dans la liste. Deux homonymes peuvent être responsables de la même tâche, ou membres du même projet.
- Messagerie : même distinction dans « Nouveau message », dans la liste des conversations, dans leur titre et à l'accueil.
- Un collègue hors du projet choisi comme responsable est désormais relié à son compte, et non plus à son seul nom : la tâche figure dans « Mes tâches » chez lui s'il a accès au projet.
- Une personne ajoutée par son nom avant sa première connexion n'est pas prise pour un homonyme : sa fiche provisoire s'efface devant son vrai compte.
- Tâche répétée : quand elle passe à la date suivante, ses sous-tâches repartent décochées. « Annuler » les recoche.
- Tests : `messagerie-fil.test.js`, `projet.test.js`, `fiche-tache.test.js`, `invitations.test.js`.

## Mise à jour incrémentale - Décembre 2026 (revue complète : corrections, vitesse et code allégé)

Suite de la revue du 27 décembre : ses constats sont traités, du plus grave au plus léger.

### Pertes de données et partage

- Dossier partagé coupé pendant une relecture : le projet reste tel quel, au lieu de perdre le travail des collègues.
- Retraits, rôles, chantiers, lots, thématiques et changements portant la même date donnent le même résultat sur tous les postes. Le journal d'un projet montre aussi les actions des collègues.
- Documents : un contenu ne peut plus être écrit dans un autre document ; l'ancien fichier n'est effacé qu'une fois le nouveau enregistré ; modifier un document cité dans le Fil d'info ne l'efface plus chez les collègues.
- Une saisie en cours survit au changement d'un collègue : description, correction d'un message, nom de groupe, chantiers et lots.
- « Créer » ou « Envoyer » pressé deux fois ne fait plus de doublon. « Annuler » ne détruit plus le texte d'une information. Importer deux fois le même fichier de tâches garde ce qui a été ajouté dans NEXUS.
- Tâche convertie en projet : répétition, échéance, tiers, logiciel et référence suivent.
- Dossiers surveillés : la surveillance reprend après un e-mail ou une fermeture, prévient si l'accès est perdu, comprend les motifs de noms, et garde ses données chiffrées.

### « Et si ? », Workflow, État du SI et RGPD

- Sans aucun délai connu, la page ne dit plus que rien ne bloque. Une personne sans accès valable n'est plus proposée en relais. Mettre à jour le plan garde les textes corrigés à la main. Les liens entre procédures s'impriment normalement.
- Un processus remis en revue repart sans les anciens accords. Changer les règles de validation ne fige plus une revue.
- Exports tableur : une formule saisie dans un champ n'est jamais exécutée.
- RGPD : deux éléments de même nom ne sont plus confondus.
- Accès et plans de contingence : chaque action est écrite une fois dans le journal du Workflow, et non plus aussi dans deux journaux que rien n'affichait. Les anciennes lignes restent dans la base.
- L'interrupteur « Un niveau après l'autre » est retiré : il ne changeait rien.

### Autres corrections

- Recherche : chaque mot est cherché séparément, partout. Celle de l'en-tête et celle de la rubrique se complètent. Entrée n'ouvre plus un résultat de la recherche précédente.
- Export Word : citations, sous-titres, tableaux, code, images, liens et puces sont gardés. Texte simple : les paragraphes ne sont plus collés.
- Reprise d'un fichier ou d'un e-mail : plus de contenu en double, date et liens présents.
- E-mails types : toutes les variables donnent une valeur. Notifications : le jour est indiqué, et une alerte répétée est à jour.
- Changement d'heure de mars : une tâche due le lendemain n'est plus annoncée pour le jour même.
- Tableur : un résultat est recalculé quand une cellule change. Export annuel : ordre des dates corrigé.
- Établissements : choix handicap ou personnes âgées corrigé, contrôle des fiches débloqué, départements complets. Import : le zéro initial du numéro FINESS est gardé.
- Cartographie : adresses cherchées auprès du seul service de la Géoplateforme ; l'ancien, `api-adresse.data.gouv.fr`, est arrêté depuis janvier 2026.
- Ouverture impossible : un message l'explique, au lieu d'une page vide.

### Vitesse

- Recevoir un historique : l'état du projet est lu et écrit une fois pour tout le lot, et l'écran est redessiné une fois.
- Les projets dont le poste n'a pas la clé, et les messages inchangés, ne sont plus relus ni réécrits en continu. Les échanges de plus de 30 jours sont contrôlés une fois par minute.
- Premier raccordement : les anciens messages ne donnent plus une notification chacun.
- Workflow, État du SI, RGPD et la recherche ne relisent plus toute la base à chaque geste.

### Code

- Dix fichiers retirés : `taskmda-action-ui-harmonizer.js`, `taskmda-admin-ui.js`, `taskmda-comms-ui.js`, `taskmda-editor-interop.js`, `taskmda-feed-digest-content.js`, `taskmda-feed-digest-editor.js`, `taskmda-feed-digest-ui.js`, `taskmda-global.js`, `taskmda-global-doc-ref-utils.js`, `taskmda-notifications.js`.
- Le réglage « Boutons d'action » est retiré avec eux : il n'agissait plus ni sur les cartes ni dans les listes.
- Réécrits plus simplement : éditeur de texte, export Word, reprise de fichiers, établissements, archivage automatique. Une seule fonction pour imprimer, une pour enregistrer les champs d'une fiche, une pour déposer des fichiers.
- Styles : règles, couleurs et animations inutilisées retirées.
- Au total, 370 Ko et 7 700 lignes de JavaScript en moins. Le schéma de la base ne change pas (`DB_VERSION = 23`).
- Tests : nouveaux fichiers `pertes-donnees.test.js`, `textes-exports.test.js` et `etablissements.test.js`.

## Mise à jour incrémentale - Décembre 2026 (Workflow : « Et si ? »)

- Workflow › Suivi › « Et si ? » : on choisit un logiciel, toute l'informatique ou une personne, puis une durée. La page montre les étapes bloquées, celles qui peuvent attendre, celles qui ont une solution, et qui prévenir. Le menu d'un logiciel ou d'un agent y mène aussi.
- Deux champs de plus sur la fiche d'une étape : « Peut attendre » et « Si le logiciel s'arrête » (une procédure). Sans délai, l'étape s'affiche « Délai inconnu » : rien n'est deviné. Les modèles de processus gardent ces deux champs.
- Une procédure de secours qui demande elle-même un logiciel arrêté ne compte pas comme solution. Lors d'une absence, un collègue du même rôle prend le relais s'il a accès aux logiciels de l'étape ; un logiciel sans aucun accès enregistré est supposé ouvert à tous.
- « Enregistrer comme plan » crée un plan de contingence, avec une action par étape touchée. « Mettre à jour le plan » garde les actions ajoutées à la main, les responsables et les statuts choisis. « Créer des tâches » en fait une par étape sans solution, jamais deux fois.
- Export PDF : une page par service, avec quoi faire, le texte des procédures de secours, qui appeler et un tableau à reporter au retour.
- Vue réservée aux gestionnaires Workflow et aux responsables de service ou de communauté ; ces derniers lisent sans modifier. L'administrateur peut la masquer dans les Réglages. C'est un choix d'affichage : les étapes et les rôles restent lisibles dans leurs fiches.
- Limite : le résultat vaut ce que vaut le Workflow. La page indique combien d'étapes n'ont ni logiciel, ou ni rôle ni agent.
- Tests : nouveau fichier `et-si.test.js`.

## Mise à jour incrémentale - Décembre 2026 (relevé depuis le Fil d'info, écritures par NexusAPI)

- Le relevé des actualités de la CNSA se fait aussi depuis le Fil d'info : une ligne en haut dit de quand date le dernier, combien restent à trier, et ouvre la même fenêtre qu'État du SI. Les nouvelles vont dans les deux rubriques.
- Dans le Fil d'info, une information tirée d'une actualité mène à « À trier », puis à l'évolution qu'elle est devenue. Cela vaut aussi pour celles déjà publiées. À l'accueil, elle revient quand la règle approche, sans l'annoncer une seconde fois.
- Relevé et tri restent réservés à l'administrateur et aux gestionnaires Workflow. Les autres voient les évolutions.
- NexusAPI : quatre écritures le contournaient et y passent maintenant : thématiques communes, groupes repris dans Organisation (tout ou rien, au lieu d'une suite d'écritures), fiche d'agent issue du profil, éléments écartés du registre RGPD. Nouveau : `rgpd.listDismissed`, `rgpd.dismiss`, et `workflow.load(magasins)` pour ne relire que le nécessaire.
- Tests : `evolutions.test.js` suit une actualité d'une rubrique à l'autre ; `ecritures-communes.test.js` couvre les écritures rebranchées ; `organisation-code.test.js` refuse toute nouvelle écriture directe.

## Mise à jour incrémentale - Décembre 2026 (rubriques à côté d'une fiche large)

- À côté d'une fiche élargie, les rubriques s'adaptent à la place qui leur reste, et non plus à la largeur de l'écran. Avant, les noms de « Mes projets », des documents et des tâches en liste s'écrivaient une lettre par ligne ; Réglages, la messagerie, la cartographie et le titre d'un projet étaient écrasés.
- Zone étroite : la messagerie montre la liste ou la conversation ; la carte passe au-dessus de ses choix ; le sommaire des Réglages devient une liste déroulante, comme sur téléphone.
- Tests : `largeur-fiche.test.js` contrôle les 14 rubriques à deux largeurs.

## Mise à jour incrémentale - Décembre 2026 (dossier partagé : choisi une seule fois)

- Le dossier partagé se choisit une fois. Ensuite, l'accès est demandé dès le mot de passe accepté : un clic sur « Autoriser » suffit. Avant, la demande venait après le chargement des données ; au-delà de 5 secondes, le navigateur la refusait, et l'application annonçait à tort que le dossier ne répondait pas.
- Si la demande n'a pas pu être posée, ou si le navigateur retire l'accès en cours de journée, une question propose de rouvrir le dossier. Le menu en haut et Réglages › Dossier partagé ont aussi « Rouvrir », et l'état affiche « À rouvrir ».
- « Changer de dossier » s'ouvre à l'emplacement du dossier actuel. Un dossier qui n'est pas ouvert peut être délié.
- Limite du navigateur : « Autoriser à chaque visite » n'est pas proposé à une page ouverte depuis un fichier. Un accord par ouverture reste donc nécessaire. Constaté dans Chrome 159.
- Fiche étirable : le trait vertical et l'infobulle du bord sont retirés ; le curseur suffit.

## Mise à jour incrémentale - Décembre 2026 (fiche étirable)

- La fiche de droite s'élargit ou se resserre en tirant son bord gauche, à la souris, au doigt ou au clavier (flèches). Un double-clic, ou Entrée, rend la taille d'origine.
- La largeur est la même pour toutes les fiches, et gardée sur le poste. La fiche ne descend pas sous 420 pixels, et la liste garde au moins 400 pixels. Sur téléphone, la fiche prend tout l'écran comme avant.
- Fiche étroite : la fiche de tâche passe sur une colonne, le statut et l'échéance en premier.
- Tests : `largeur-fiche.test.js`.

## Mise à jour incrémentale - Décembre 2026 (actualités majeures)

- Accueil › « Actualités majeures » montre ce qu'il vous reste à lire du Fil d'info. Avant, elle montrait les dernières publications, sans autre critère que leur longueur, et n'en retirait jamais.
- Ordre : une date proche, puis ce qui vous mentionne ou vise votre unité, puis ce qui touche vos tâches et vos projets, puis le plus récent. La raison est écrite.
- Une actualité lue laisse sa place à la suivante : ouverte, cochée, ou lue sur le site par son lien. « Tout marquer comme lu », et Annuler. Quand tout est lu, la section se réduit aux trois dernières.
- Une actualité liée à une évolution métier revient une semaine avant l'entrée en vigueur, puis le jour même ; liée à un événement, la veille. Corrigée après votre lecture, elle revient aussi. Un événement passé, ou une information de plus de 30 jours, n'est plus à lire.
- Le nombre à lire est rappelé en haut de l'accueil. L'actualité s'ouvre à droite, sans quitter l'accueil.
- L'activité automatique (« a créé le projet… ») n'y figure plus ; elle reste dans Fil d'info › Activité.
- Ce que chacun a lu est gardé sur son poste, chiffré, et n'est pas envoyé à l'équipe.
- Code : nouveau fichier `js/taskmda-news.js` ; l'ancien affichage et ses styles sont retirés. Tests : `actualites-accueil.test.js`.

## Mise à jour incrémentale - Décembre 2026 (relevé sans nouveauté)

- Relever les actualités de la CNSA : quand tout est déjà dans NEXUS, la fenêtre le dit et propose « Terminer », qui note la date du relevé. Avant, le bouton « Ajouter » restait grisé sans explication, et le relevé du jour n'était pas noté.

## Mise à jour incrémentale - Décembre 2026 (fiches sans clignotement, actualités supprimées)

- Passer d'une fiche à l'autre ne fait plus clignoter l'écran. Avant, la fiche se fermait et le menu se rouvrait le temps de lire la suivante. Maintenant, la suivante est lue d'abord, puis elle prend la place. Concerne le Fil d'info, les documents, les notes, les événements, les projets, les tâches, Workflow et l'État du SI.
- Plusieurs clics rapides dans le Fil d'info, les documents, notes et événements, ou les projets : seul le dernier élément demandé s'affiche.
- Relevé des actualités de la CNSA : une évolution tirée d'une actualité, puis supprimée, ne ramène plus l'actualité au relevé suivant. Elle va dans les nouveautés archivées, d'où elle peut être reprise.
- Tests : `affichage.test.js` vérifie que la fiche et le menu restent en place d'un élément au suivant ; `evolutions.test.js` couvre la suppression.

## Mise à jour incrémentale - Décembre 2026 (barre de défilement à sa place)

- Le contenu défile maintenant dans sa zone, et non avec la page entière. Quand une fiche est ouverte à droite, la barre de la liste reste au bord de la liste, et ne semble plus être celle de la fiche. Toutes les rubriques sont concernées.
- La position dans la liste est gardée quand une fiche s'ouvre ou se ferme. Page suivante, Page précédente, Début, Fin, Espace et les flèches font défiler le contenu comme avant.
- Tests : `affichage.test.js` vérifie la place de la barre à trois tailles d'écran, dont un affichage Windows à 125 et 150 %.

## Mise à jour incrémentale - Décembre 2026 (évolutions métier)

- État du SI › « Évolutions métier » : ce qu'un texte réglementaire, la CNSA ou l'éditeur change dans le travail, avant et maintenant, pour qui, et depuis quand. La règle et le logiciel sont côte à côte ; en orange, la règle s'applique et le logiciel ne suit pas encore.
- Chaque évolution se relie à un logiciel, à la version qui l'applique et aux procédures à réviser. Quand cette version passe en production, l'écart se ferme seul. La fiche du logiciel et celle de la version montrent leurs évolutions.
- Une évolution peut porter une consigne en attendant le logiciel, et s'annoncer dans le Fil d'info avec un lien vers sa fiche.
- Export PDF de la liste, selon les filtres choisis, ou d'une seule fiche.
- « À trier » : les actualités de la CNSA se relèvent par copier-coller de sa page de données. NEXUS garde celles qui citent les MDPH, la MDA ou la CDAPH, seulement si leur adresse est sur cnsa.fr, et ne propose jamais deux fois la même. Il ne se connecte pas au site.
- « Sources suivies » : adresses utiles, date de la dernière visite, version lue, et tâche répétée chaque lundi.
- Même règle que les versions de logiciels : l'administrateur et les gestionnaires Workflow modifient, les autres lisent et exportent. Les évolutions sont chiffrées sur le poste, partagées avec l'équipe et comprises dans les sauvegardes. Un collègue resté sur l'ancienne version ne les voit pas, sans autre effet pour lui.
- Base locale : version 23, avec un magasin de plus. Fermer les autres onglets de NEXUS avant de recharger. Une fois la base mise à jour, l'ancienne application ne l'ouvre plus.
- Tests : nouveau fichier `evolutions.test.js`. Suite complète dans Chrome : 674 sur 674. Quatre postes à la fois : une évolution arrive partout, chiffrée, et un collègue sans droit ne peut pas la changer. Pas essayés : Windows, Edge, un vrai lecteur réseau.

## Mise à jour incrémentale - Décembre 2026 (revue du code : auteurs, confidentialité, lenteurs)

- Auteur d'un message, d'une note, d'une tâche ou d'un document : il ne peut plus être remplacé, même par un responsable. Un message ou une note écrits au nom d'un collègue sont refusés et notés dans Réglages › Dossier partagé. Il fallait une application modifiée pour le faire. L'écran ne change pas.
- Notifications : chiffrées sur le poste, comme les autres données. Avant, leurs textes, avec des titres de tâches, étaient lisibles dans le navigateur. Celles déjà présentes sont reprises, et l'ancienne copie est effacée.
- Dossier surveillé injoignable : un seul avis le dit. Avant, chaque fichier était annoncé comme supprimé. Un sous-dossier ou un fichier illisible n'est plus pris pour une suppression.
- Tâches répétées : « le 31 » tombe le dernier jour des mois plus courts, et le 29 février le 28 les autres années. Une répétition tous les deux ans ou plus, limitée à un nombre de fois, va jusqu'au bout.
- Dossier partagé plus rapide : à l'ouverture, les changements déjà connus ne sont pas relus ; messages et fil d'info sont contrôlés par lots de 16 fichiers. Essai avec 5 ms d'attente par fichier et 400 messages : 0,15 s par contrôle au lieu de 2,1 s ; réouverture en 1,4 s au lieu de 4,2 s. L'envoi de 400 changements en attente prend 1,9 s au lieu de 8,9 s.
- La copie des données du poste, écrite dans le dossier partagé à chaque connexion, est retirée : l'application ne savait pas la relire. Le dossier `backups/` déjà présent peut être supprimé. Les sauvegardes des Réglages ne changent pas.
- Images distantes (e-mails repris, textes collés) : un lien les remplace, car les charger disait à leur expéditeur qui ouvrait le texte et quand. Les images d'un pixel sont retirées. Celles qu'on ajoute depuis son ordinateur ne changent pas.
- SheetJS (Excel) : version 0.20.3 au lieu de 0.18.5, qui avait deux failles connues à l'ouverture d'un fichier piégé (CVE-2023-30533 et CVE-2024-22363). Fichier identique à celui du site officiel (SHA-256 `cc015130aa8521e7…`).
- Détails : deux libellés mal écrits dans ViaTrajectoire (« Audit… », « Différent »), et l'apostrophe courbe enfin reconnue dans la comparaison des adresses. Variables inutilisées retirées.
- Tests : nouveau fichier `revue.test.js`. Suite complète dans Chrome : 661 sur 661. Quatre postes à la fois, avec des tentatives d'écriture au nom d'un autre : refusées partout, même projet sur tous les postes. Pas essayés : Windows, Edge, un vrai lecteur réseau.

## Mise à jour incrémentale - Décembre 2026 (revue du code : cinq défauts prioritaires)

- Clé de récupération : elle cessait de fonctionner, sans avertissement, quand le chiffrement d'un ancien compte était renforcé à la connexion. Elle suit maintenant. Une clé créée avant cette version ne dit pas si elle fonctionne encore : un avis invite à la renouveler (Réglages › Mot de passe et sauvegarde).
- Déconnexion pendant une réception : la suite était écrite en clair dans le navigateur, et un changement pouvait se perdre. Session verrouillée, plus rien ne s'écrit ni ne se lit ; le changement est repris à la connexion suivante. Les lignes restées en clair sont chiffrées à l'ouverture.
- Un changement mal formé dans un projet n'arrête plus la synchronisation des autres projets, ni les messages, le fil d'info et le Workflow. Il est ignoré et signalé une fois dans la console.
- Dossier partagé injoignable à l'ouverture (réseau coupé) : la liaison n'est plus oubliée. Un avis le dit, et un nouvel essai a lieu toutes les 30 secondes. Une liaison interrompue par une erreur n'est plus faite à moitié : avant, le poste envoyait encore mais ne recevait plus.
- Changement de mot de passe : données et nouvelle clé sont enregistrées en une seule fois. Un échec laisse tout en place, avec l'ancien mot de passe ; une fermeture juste après ne perd rien. Les autres onglets ouverts se verrouillent : ce qu'ils écrivaient devenait illisible.
- Dossiers surveillés : ils sont propres au poste et ne font plus partie des sauvegardes, qui ne pouvaient pas garder leur accès. Restaurer une sauvegarde les laisse en place.
- Technique : `useLocalDatabase` remplace `setKeyChangeHandler` ; ligne `key-config` du store `appSettings` (sel et configuration de la clé), jamais exportée ; verrou `taskmda-key` autour des écritures, qui passent de 0,6 à 1 ms. Format des échanges, des sauvegardes et version de la base inchangés.
- Tests : nouveau fichier `robustesse.test.js` (17 contrôles), deux contrôles adaptés dans `partage.test.js`. Suite complète dans Chrome : 648 sur 648. Quatre postes à la fois, dossier lent, comptes créés avec l'ancienne version, déconnexion en pleine réception puis changement de mot de passe : même projet partout, aucune ligne en clair. Pas essayés : Windows, Edge, un vrai lecteur réseau.

## Mise à jour incrémentale - Décembre 2026 (couleurs de sens, code nettoyé et découpé, ouverture plus rapide)

- Couleurs des informations importantes, les mêmes partout : rouge pour en retard, bloqué ou urgent ; ambre pour aujourd'hui, suspendu ou à valider ; bleu pour en cours ; vert pour terminé ; gris pour à faire. Elles accompagnent toujours un mot ou une date, en thème clair comme en sombre.
- Ouverture environ deux fois plus rapide : 1,0 s au lieu de 2,3 s dans l'essai (processeur ralenti quatre fois). La page charge 3,1 Mo de code au lieu de 8,5 Mo. Excel, Word, PDF, e-mail, carte et tableaux se chargent au premier usage : la première ouverture de chacun peut marquer un court temps d'attente.
- Dossier partagé : les changements d'un projet sont lus par lots de 16 fichiers, et non plus un par un. Relire un projet de 2 400 changements prend 4 à 5 s au lieu de 6 à 8 s sur un disque local.
- Code mort retiré : fonctions, options et exports sans usage, secours pour des modules toujours présents, diagnostic que personne ne lisait. Le code écrit pour l'application baisse de 3,5 % : presque tout ce qui reste sert, et le réduire davantage demanderait de retirer des fonctions.
- `taskmda-team.js` (19 126 lignes) est découpé en 33 fichiers, un par domaine ; le plus long en compte 1 587. La liste est dans `ARCHITECTURE.md`.
- Technique : `taskmda-libraries.js` charge les bibliothèques lourdes ; `css/taskmda-utilities.css` remplace le compilateur Tailwind, qui tournait à chaque ouverture ; dossier `outils/` pour la régénérer. Fichiers devenus inutiles : `js/taskmda-runtime-contract.js`, `vendor/tailwindcss.js`, `vendor/html2canvas.min.js`. Format des échanges et base locale inchangés.
- Tests : nouveau fichier `organisation-code.test.js`, un contrôle des couleurs dans `affichage.test.js`, cinq fichiers adaptés au découpage. Suite complète dans Chrome : 628 sur 628. Avant les couleurs, 70 écrans comparés au pixel près avec la version précédente : aucun écart. Quatre postes à la fois, dossier lent et horloges décalées : même projet partout, aucune fausse alerte. Pas essayés : Windows, Edge, un vrai lecteur réseau.

## Mise à jour incrémentale - Décembre 2026 (droits appliqués à la réception, même projet sur tous les postes)

**Tous les postes doivent être mis à jour ensemble** : une version plus ancienne applique encore ce que les autres refusent.

- Un changement de projet qui dépasse les droits de son auteur n'est plus appliqué. Il est noté dans Réglages › Dossier partagé, « Droits des changements reçus ».
- Travail fait de bonne foi juste avant d'apprendre un retrait, un changement de rôle ou un archivage : il n'est pas retenu, et la personne en est avertie. L'avancement d'une tâche qui vient de lui être retirée reste accepté.
- Changements reçus dans le désordre (dossier lent, fichier verrouillé, poste hors connexion) : le projet est relu dans l'ordre des dates quand un retardataire change ce qui a été décidé. Avant, la modification d'une tâche lue avant sa création était perdue sur ce poste, sans message.
- « Recharger les projets » : messages et notes n'apparaissent plus en double à la connexion suivante, et l'archivage d'un projet pour soi seul est gardé.
- Thématiques : afficher un projet les renvoyait toutes dans le dossier partagé, à chaque fois. Cinq affichages d'un projet à trois thématiques écrivaient 15 fichiers ; plus aucun maintenant.
- Workflow › Organisation › Arbre : la pastille d'un agent ne recouvre plus son nom.
- Fausse création de projet ou retrait antidatés : sans effet. L'identité du créateur accompagne désormais l'invitation.
- Super-administrateurs successifs : ce que chacun a fait en son temps reste valable après lui.
- Barres de défilement : à la souris, elles ne se voient plus qu'au survol de leur zone (contenu, menu ou fiche). Leur place reste réservée : rien ne bouge à l'écran.
- Fiche ouverte à côté du contenu : l'accueil, l'aperçu d'un projet, le calendrier, l'État du SI et les listes s'adaptent à la place qui reste. Avant, des colonnes se chevauchaient sur un écran de 1 280 à 1 440 pixels.
- Limites : la date d'un changement est celle de l'ordinateur de son auteur ; une personne qui a perdu un rôle pourrait antidater un changement avec une application modifiée. Rejoindre un projet par sa phrase secrète ne transmet pas l'identité de son créateur. Les changements sans signature ne sont pas jugés, et le Workflow n'est pas encore couvert.
- Technique : nouveau module `taskmda-event-order.js` ; `rights.watch` devient `rights.check` ; `SHARING_VERSION` passe à 5. Tests : nouveau fichier `ordre-changements.test.js`, un contrôle ajouté à `workflow.test.js` et deux à `affichage.test.js`, souris déclarée dans `navigateur.js`, `droits-observes.test.js` et `droits-recus.test.js` adaptés au refus.
- Suite complète dans Chrome : 623 sur 623. Quatre postes à la fois, dossier lent, fichiers verrouillés et horloges décalées : aucune fausse alerte à rôles constants. Avec rétrogradations, archivage et retrait d'un membre en plein travail : mêmes refus et même projet sur tous les postes. Près de 400 historiques tirés au hasard, chacun livré dans trois ordres : même projet et mêmes refus. Pas essayés : Windows, Edge, un vrai lecteur réseau.

## Mise à jour incrémentale - Décembre 2026 (défauts trouvés en travaillant à plusieurs)

Premier essai à plusieurs postes : six comptes fictifs, jusqu'à quatre à la fois, chacun dans son Chrome, avec un vrai dossier partagé. **Tous les postes doivent être mis à jour ensemble** : une version plus ancienne ne lit plus les nouveaux messages privés.

- Note de projet ouverte par deux personnes : le texte du collègue s'affiche dans la fiche ouverte. Avant, il n'y paraissait pas et la frappe suivante l'effaçait, alors que l'écran indiquait « Enregistré ».
- Texte écrit à deux en même temps (note, ou description commencée au même instant) : les changements sont réunis paragraphe par paragraphe, avec un message. Un paragraphe changé des deux côtés est gardé dans les deux versions. Le curseur reste à sa place.
- Messages privés, à une personne ou à un groupe : chiffrés pour leurs seuls participants si l'équipe a un mot de passe. Avant, chaque poste en gardait une copie, seulement masquée à l'écran. Les anciens sont rechiffrés et ces copies effacées à la connexion.
- Fil d'info : un projet partagé n'est annoncé à toute l'équipe que s'il est « Lisible par toute l'équipe » ; sinon, seuls ses membres voient ses annonces. Celles déjà envoyées sont retirées du dossier à la prochaine connexion de leur auteur, et disparaissent aussi chez les membres.
- Fausses alertes « Changements mis de côté » : chaque poste réécrivait l'annonce des tâches de ses collègues, avec sa propre signature. Seul l'auteur l'envoie maintenant.
- Discussion d'un projet : messages dans l'ordre d'écriture, le même sur tous les postes. Avant, chacun voyait d'abord les siens.
- Dossier vide relié par deux personnes au même moment : une seule reste administratrice. Avant, les deux postes réécrivaient le fichier l'un après l'autre.
- Limites : les fichiers joints à un message privé restent chiffrés avec la clé d'équipe, et l'on peut savoir qui écrit à qui. Un message privé n'est rechiffré que lorsqu'un de ses participants se connecte. Si la fiche est fermée aussitôt après la saisie, et qu'un collègue enregistre dans les mêmes secondes, le dernier enregistrement l'emporte encore.
- Technique : nouveau module `taskmda-text-merge.js` ; `SHARING_VERSION` passe à 4. Tests : nouveaux fichiers `textes-a-deux.test.js` et `messages-prives.test.js`, contrôles ajoutés ou ajustés dans quatre autres. `navigateur.js` : la fermeture de Chrome n'interrompt plus un fichier de temps en temps. README : la commande de la suite complète fonctionne avec Node 22.
- Suite dans Chrome : 578 sur 578, sans `workflow.test.js`, oublié ce jour-là et passé ensuite (30 sur 30). Scénarios rejoués à l'écran, sur des comptes créés avec l'ancienne version. Pas essayés : Windows, Edge, un vrai lecteur réseau, le Workflow et le RGPD à plusieurs.

## Mise à jour incrémentale - Décembre 2026 (ouverture des PDF sécurisée)

- Un PDF piégé ne peut plus exécuter de code quand l'application l'affiche, en fait une miniature ou en reprend le texte. Le moteur fourni (PDF.js 2.16.105) est touché par la faille CVE-2024-4367 ; l'option qui la rend possible est désactivée aux trois endroits où un PDF est ouvert.
- L'affichage ne change pas : sur quatre PDF fictifs, les ordres de dessin sont identiques avec et sans l'option, et le moteur ne fabrique plus de code.
- Tests : un contrôle ajouté à `reprise-fichiers.test.js`. Essai dans Chrome à faire.

## Mise à jour incrémentale - Décembre 2026 (lecture des PDF et des e-mails sans Internet)

- Reprendre le contenu d'un PDF ou d'un e-mail dans un texte ne télécharge plus de code depuis `esm.sh` : les deux bibliothèques sont fournies avec l'application, aux mêmes versions. La lecture est donc la même hors connexion.
- Technique : `vendor/pdf2md.min.js` (pdf2md 0.2.2) et `vendor/postal-mime.min.js` (postal-mime 2.4.4), assemblées par esbuild. pdf2md utilise le moteur PDF déjà présent (`vendor/pdf.min.js`) au lieu d'en embarquer un second. Sur six PDF fictifs, le texte obtenu est identique à celui de la version d'origine.
- Tests : nouveau fichier `reprise-fichiers.test.js` (4, sans navigateur), qui vérifie aussi qu'aucun code n'est chargé depuis Internet. Essai dans Chrome à faire.

## Mise à jour incrémentale - Décembre 2026 (documentation remise à plat)

- `README.md` recentré sur l'essentiel : installation, travail à plusieurs, fonctionnalités, sauvegarde, sécurité, confidentialité, limites et dépannage. La rubrique « Nouveautés récentes », qui en occupait la moitié, est retirée : ce fichier tient l'historique.
- Nouveau fichier `ARCHITECTURE.md` pour la partie technique : modules, NexusAPI, base locale, dossier partagé et protocoles de sécurité.
- Corrigé : le super-administrateur est désigné par compte et non par nom affiché ; une information modifiée est bien transmise aux collègues ; le dossier partagé est relu toutes les 5 secondes, pas seulement à l'ouverture ; sans mot de passe d'équipe, une partie des échanges est en clair.
- Précisé : la reprise du contenu d'un PDF ou d'un e-mail dans un texte télécharge une bibliothèque depuis `esm.sh`. Le README indiquait que tous les composants étaient fournis avec l'application.
- Retiré : la feuille de route du README et les « Prochaines évolutions possibles » de ce fichier, en grande partie réalisées ou incompatibles avec un fonctionnement sans serveur.

## Mise à jour incrémentale - Décembre 2026 (écran vide après une fiche agrandie)

- Écran vide en changeant de rubrique : une fiche agrandie, puis fermée, continuait de masquer le contenu sur un écran de plus de 1 240 pixels de large. Sont concernées les fiches de document, note et événement, du Fil d'info, du Workflow, et la fiche commune (RGPD, État du SI, Cartographie, aide). La règle d'affichage vérifie maintenant que la fiche est ouverte.
- Tests : un contrôle ajouté à `dernieres-fenetres.test.js`, qui échoue sur la version précédente pour ces quatre fiches. En page simulée : `dernieres-fenetres` et `workflow` passent. Rendu à vérifier dans Chrome.

## Mise à jour incrémentale - Décembre 2026 (droits observés à la réception)

- Changements de projet reçus : l'application vérifie que leur auteur avait le droit de les faire. C'est une simple observation : rien n'est bloqué, tout s'applique comme avant.
- Un changement qui dépasse les droits de son auteur est noté dans Réglages › Dossier partagé, « Droits des changements reçus » : la personne, l'action, le projet, la raison et la date. Aucune notification. « Vider la liste » masque ce qui a été lu.
- Les règles sont celles de l'écran : rôle dans le projet, auteur de l'élément, responsable de la tâche, projet archivé pour tous. Les actions automatiques de l'application ne sont pas notées.
- Un changement fait avant un changement de rôle ou un retrait, et reçu en retard, n'est pas noté. Un doute dû à l'ordre d'arrivée disparaît quand le projet est relu, à la connexion suivante.
- Limites : seuls les changements signés sont observés, car l'auteur des autres n'est pas prouvé. Le Workflow et le remplacement de la clé d'un projet ne sont pas encore observés. Les 100 plus récents sont gardés, sur ce poste.
- Technique : nouveau module `taskmda-rights.js`. Tests : nouveaux fichiers `droits-observes.test.js` (4, sans navigateur) et `droits-recus.test.js` (4). Sans navigateur : 57 contrôles sur 57. En page simulée, 14 fichiers liés au partage et aux projets : 159 contrôles réussis, 4 en échec, déjà connus de cette simulation. Six scénarios existants à plusieurs postes, repassés pour chercher de fausses alertes : aucune. Pas essayés : Chrome, un vrai dossier partagé, plusieurs postes réels.

## Mise à jour incrémentale - Décembre 2026 (changements partagés signés)

- Tout ce qu'un poste écrit dans le dossier partagé porte la signature de la personne : projets, messages, fil d'info, Workflow, notes, événements, documents hors projet, registre RGPD, clés et invitations.
- À la réception, un changement écrit au nom d'un collègue, modifié après coup ou recopié d'un autre projet n'est pas appliqué. Il est mis de côté et signalé une fois dans les notifications.
- Postes pas encore à jour : ils continuent de tout lire, et ce qu'ils écrivent est accepté tant que la personne n'a jamais signé. Ensuite, ses changements plus récents que sa mise à jour doivent être signés.
- Nouvelle clé d'une personne (réinstallation, second ordinateur) : ses changements attendent, avec un bouton « Accepter » dans la notification. L'accord de l'administrateur vaut pour toute l'équipe, à la connexion suivante de chacun. Les anciennes clés restent valables : deux ordinateurs peuvent servir à la même personne.
- Collègue réinstallé : l'inviter à un projet ou lui confier un rôle pose d'abord une question. Un seul accord vaut pour sa signature et pour ses invitations. Sa fiche, qui porte ses clés, n'est jamais acceptée sans signature si elle signe d'habitude.
- Changements sans signature d'une personne qui signe d'habitude : « Accepter » les admet, sur ce poste seulement.
- Messages hors projet : le texte garde la signature de son auteur quand un collègue y réagit, et chaque réaction porte celle de la personne. Si un poste pas à jour fait perdre ces signatures, l'auteur les remet.
- Une information ou un élément d'un collègue ne peut être changé que par lui ou par un responsable de l'application ; l'annonce d'une tâche ou d'une note se retire toujours avec elle, et le registre RGPD reste ouvert à toute l'équipe.
- Limites : la première clé vue pour une personne est retenue ; avec un mot de passe d'équipe, elle vient de sa fiche. Un changement sans signature et antidaté d'avant la mise à jour de la personne est accepté, car rien ne le distingue de l'historique. Le contenu des fichiers joints n'est pas signé. La signature n'empêche pas d'effacer des fichiers.
- Pas encore vérifiés à la réception : les droits de la personne (étape 3). Un membre qui signe de son vrai nom un changement qu'il n'a pas le droit de faire est encore suivi.
- Technique : nouveau module `taskmda-signatures.js`. Tests : nouveaux fichiers `signatures.test.js` (8, sans navigateur) et `changements-signes.test.js` (6). Sans navigateur : 53 contrôles sur 53. En page simulée, 22 fichiers : 289 contrôles réussis, 14 en échec, tous déjà connus de cette simulation. Pas essayés : Chrome, un vrai dossier partagé, plusieurs postes réels.

## Mise à jour incrémentale - Décembre 2026 (fichier de l'administrateur signé)

- Le fichier `config/app-branding.json` du dossier partagé, qui désigne l'administrateur et le super-administrateur et porte les réglages communs, est signé. Avant, le modifier avec un éditeur de texte suffisait pour se donner tous les droits.
- Chaque personne reçoit une clé de signature (ECDSA P-256), créée sans rien demander et gardée chiffrée sur son poste. La clé publique est diffusée avec celle des invitations.
- Un fichier modifié sans signature valable est laissé de côté et signalé dans les notifications ; le poste garde les réglages précédents. Le poste de l'administrateur le rétablit à sa prochaine connexion au dossier.
- Fichier disparu, illisible ou remplacé par une ancienne version signée : le dernier fichier accepté est remis en place.
- Seuls l'administrateur et le super-administrateur en place peuvent désigner les suivants. Un poste longtemps absent suit les désignations successives.
- Clé changée après une réinstallation : l'administrateur la confirme avant de confier un rôle ; confirmée, elle vaut pour toute l'équipe.
- Clé de l'administrateur perdue : « Reprendre l'administration », dans Réglages › Personnes et droits, visible seulement des postes qui n'ont pas cette clé. Chaque collègue l'accepte depuis ses notifications, ou l'autre responsable le fait pour tous. Si l'administrateur est toujours là, son poste refuse la reprise.
- Un poste qui a changé un réglage commun hors connexion l'envoie maintenant à la connexion suivante ; avant, ce changement restait sur lui.
- Limites : tous les postes doivent être à jour ; un poste neuf fait confiance au premier fichier signé qu'il lit ; tant que l'administrateur ne s'est pas connecté avec cette version, le fichier n'est pas signé ; sans mot de passe d'équipe, les clés ne circulent pas à l'avance, et la première signature au nom de la personne désignée est retenue. La signature n'empêche pas d'effacer des fichiers. Une même personne sur deux ordinateurs doit y restaurer la même sauvegarde pour administrer depuis les deux.
- Pas encore signés : projets, messages, fil d'info, Workflow, notes, événements et registre RGPD (voir `DECISIONS_SECURITE.md`).
- Technique : nouveau module `taskmda-admin-file.js`. Tests : nouveaux fichiers `administrateur.test.js` (9, sans navigateur) et `fichier-administrateur.test.js` (6). 45 contrôles OK sans navigateur. En page simulée, 13 fichiers lancés : les seuls échecs sont ceux que cette simulation donnait déjà avant ; un contrôle de `accueil-menu` (messages non lus) échoue de temps en temps, dans la version précédente aussi, et un de `membres` a échoué une fois sur quatre passages. Chrome non lancé ; vrai dossier partagé et plusieurs postes réels non essayés.

## Mise à jour incrémentale - Décembre 2026 (petits défauts, fin du passage par NexusAPI, ménage)

- Filtre de vocabulaire : il ne retire plus l'espace avant « ? » et « ! », et ne remplace que des mots entiers. Avant, « conséquences » devenait « personneéquences » et « conçu » « personneçu ». Un texte déjà enregistré ainsi n'est pas réparé.
- Messages : deux réactions simultanées au même message sont gardées, hors projet et dans un projet, si tous les postes sont à jour.
- Fil d'info : quand une tâche est supprimée ou sa création annulée, son annonce quitte le fil, chez les collègues aussi.
- Dossier partagé renommé ou déplacé : la clé d'équipe est retrouvée. Si des envois attendent, l'application demande si c'est le même dossier, puis les y envoie.
- `NexusAPI` : nouveaux domaines `groups`, `epics` (chantiers), `features` (lots) et `invites` (invitations par e-mail). Les écrans du projet et le groupe d'une tâche passent par eux ; plus aucun écran n'écrit lui-même dans un projet.
- Chantiers et lots : glisser une tâche sur un chantier est refusé (« Lot introuvable ») ; avant, l'application annonçait un déplacement sans rien faire.
- Invitation par e-mail acceptée : la personne est ajoutée comme par « Ajouter un membre » ; un collègue déjà connecté au dossier partagé est reconnu, au lieu d'une fiche en double.
- Code mort supprimé après vérification : une quarantaine de fonctions sans appel, le bloc caché « Groupes utilisateurs », la navigation « Projet précédent / suivant » enfermée dans l'écran de démarrage (jamais visible) et 89 styles. Les styles restants sans usage direct servent à Quill, Leaflet et Tabulator, ou sont construits par le code.
- Tests : nouveau fichier `organisation.test.js` (7) ; un contrôle ajouté dans `fusion.test.js`, deux dans `fil-partage.test.js`, un dans `partage-equipe.test.js`. 36 contrôles OK sans navigateur. En page simulée, 30 fichiers relancés : les seuls échecs sont ceux que cette simulation donnait déjà avant. Chrome non lancé, vrai dossier partagé non essayé.

## Mise à jour incrémentale - Décembre 2026 (retours après l'harmonisation)

- Notifications : « Voir mes tâches » ouvre Tâches avec le filtre « Mes tâches », y compris depuis un ancien rappel ; avant, elle menait à l'accueil. « Ouvrir la tâche » ouvre la fiche de la tâche, et l'alerte d'un dossier surveillé ouvre Réglages › Dossiers surveillés.
- Tâches : « Nouvelle tâche » ouvre la fiche de création à droite. La ligne de saisie rapide reste en place.
- Tâches : « Mes tâches » compte comme l'accueil et le rappel. Une tâche sans responsable y figure si elle est hors projet ou si vous l'avez créée.
- Aperçu d'un document : un texte s'affiche dans la fiche, sans cadre ni barre de défilement à part. Un aperçu long est coupé, avec « Tout afficher » ; seule la fiche défile. Une page HTML garde son propre cadre.
- Barres de défilement fines dans toute l'application, avec une seule règle et une couleur assez contrastée en clair et en sombre ; les 18 anciennes règles particulières sont supprimées.
- Notes et Documents, y compris dans un projet : un clic n'importe où sur la carte ou la ligne ouvre la fiche, et plus seulement sur le titre. L'étoile, la thématique et le menu « Actions » gardent leur rôle.
- PDF : « Zoom + » agrandit la page sans l'étirer. Agrandie, elle défile dans son cadre. La première page prend toute la largeur dès l'ouverture, et le bouton s'arrête quand l'agrandissement est au maximum.
- Menu de gauche réduit : les sous-rubriques (Documents, Échanges, Organisation) gardent leur nom.
- Tests : cinq contrôles ajoutés, deux adaptés. 35 contrôles OK sans navigateur. En page simulée, 17 fichiers relancés : les seuls échecs sont ceux que cette simulation donnait déjà avant. L'épaisseur des barres et le menu réduit ne se mesurent que dans Chrome, non lancé.

## Mise à jour incrémentale - Décembre 2026 (État du SI, Cartographie, RGPD et dernières fenêtres)

- État du SI : une ligne par logiciel ; une version se glisse d'un environnement à l'autre, avec « Annuler » ; présentation « Dates » ; lien ou note dans un seul champ. Une fiche, à droite, enregistre chaque champ aussitôt.
- Cartographie : un clic sur un département le charge ou le retire. Une structure s'ajoute au trajet depuis sa fiche ; le trajet se recalcule à chaque changement. Une icône par thématique sur la carte. Sources de données et fichiers importés réunis dans une fiche.
- RGPD : le registre est partagé avec l'équipe par le dossier partagé, chiffré ; une fiche peut rester pour soi. Chaque fiche liste ce qui manque et mène au champ. Six modèles, sous-traitants, duplication, ancienne valeur à rétablir, impression du registre.
- RGPD, détection : elle propose, avec les mots trouvés, et ne crée plus rien d'elle-même. Une proposition s'ajoute au registre ou s'écarte (sur ce poste).
- Notes et documents d'un projet : la même fiche que dans Notes et Documents, avec retour à la note ou à la tâche d'où l'on vient ; dépôt de fichiers n'importe où sur l'onglet. Un ancien brouillon de note est repris une fois.
- Contenu d'un document (texte, CSS, CSV, Excel) modifié dans la fiche. Un classeur garde ses formules, dates et pourcentages, avant remplacés par des valeurs figées. Un code comme « 012 » garde son zéro.
- Aide : recherche, et rubrique ouverte en premier. Conversion d'une tâche en projet, phrase secrète d'un projet et dossiers surveillés passent par les questions et fiches communes.
- « Gérer les thématiques », dans Tâches, ouvre Réglages › Listes, où elles se gèrent déjà ; l'ancienne fenêtre est supprimée.
- Corrections : changer les types suivis d'un dossier surveillé ne déclenche plus de fausses alertes ; Échap et Ctrl + K ne passent plus derrière une fenêtre ouverte.
- Retirés, avec accord : indicateurs de l'État du SI et du RGPD ; boutons « Charger » et « Désélectionner » de la carte ; « Calculer le meilleur trajet » ; onglets « Activités », « Brouillons détectés » et « Contrôles » ; création automatique de brouillons ; pourcentage de confiance ; boutons « Enregistrer » des versions, du RGPD et des dossiers surveillés ; fenêtre de lecture d'un projet et zoom A- / A+.
- Retirés aussi : le choix d'ouvrir ou non le projet issu d'une tâche (il s'ouvre toujours) ; la question avant de retirer un dossier surveillé (« Annuler » à la place) ; thématique, tâches et visibilité demandées avant d'ajouter un document à un projet (elles se règlent dans sa fiche, et il est visible par ses membres) ; la remarque ajoutée d'office à ces documents.
- Limites : enregistrer le contenu d'un document remplace le fichier, sans « Annuler », et demande un dossier partagé ; couleurs, polices et graphiques d'un classeur ne sont pas gardés. Retirer un fichier d'une note ne retire que le lien. Tous les postes doivent être à jour et avoir le mot de passe d'équipe pour recevoir le registre RGPD.
- Technique : nouveaux modules `taskmda-side-sheet.js`, `taskmda-si.js`, `taskmda-rgpd.js`, `taskmda-cartography-data.js`, `taskmda-doc-editor.js` et `taskmda-help.js` ; nouveau domaine `NexusAPI.rgpd`. Supprimés : `taskmda-notes-shared.js`, `taskmda-read-modal-zoom.js`, `taskmda-modal-ui-harmonizer.js`, les dernières fenêtres et leurs styles. Restent hors de `NexusAPI` : groupes, chantiers et lots, invitations par e-mail.
- Tests : nouveaux fichiers `si-rgpd.test.js` (9), `cartographie.test.js` (6, sans aucun appel réel) et `dernieres-fenetres.test.js` (10) ; dix autres adaptés aux nouveaux écrans.
- Tests automatisés : 35 contrôles OK sans navigateur (l'outil de test de Node 20 s'interrompt parfois sur `fichiers.test.js`, « Unable to deserialize cloned data » ; relancé, il passe). Contrôles d'écran lancés par fichier dans une page simulée, sans Chrome : 395 OK. Les 21 échecs sont ceux que cette simulation donnait déjà avant (accès 2, accueil-menu 4, affichage 4, ecran-projet 1, lecture 1, messages-calendrier 1, notes 1, palette 1, partage 2, questions 3, reactif 1). `lisibilite` et `hors-connexion` non lancés. Rendu jamais vu dans un navigateur ; ni vrai dossier partagé, ni plusieurs postes, ni vrais services de la carte.

## Mise à jour incrémentale - Décembre 2026 (Workflow)

- Workflow passe de dix-sept vues à cinq parties : Organisation, Processus, Tâches, Référentiels et Suivi. Il reprend la barre des autres rubriques : chercher, filtres rapides, « Filtrer », présentations, grouper et trier.
- Une seule fiche, à droite, pour un service, un agent, un processus, une tâche, un logiciel ou un plan : lecture, création et modification, enregistrées aussitôt, avec « Annuler ». Elle dit ce qui cite l'élément, garde son historique et mène d'une fiche à l'autre, avec retour.
- Processus : tout se fait sur le schéma. Une étape s'ajoute après celle choisie, déjà reliée ; une étape se glisse sur une autre pour les relier.
- Tâches : échéance, calendrier, retards, groupes ; statut et échéance modifiables dans la liste ; ajout en une ligne ; statut de plusieurs tâches à la fois.
- Suivi : « À traiter » réunit les validations, les accès et les fiches incomplètes, avec le geste à faire. Chaque chiffre ouvre la liste correspondante.
- Recherche dans tout Workflow ; liens d'un élément avec les autres ; liste des rôles.
- Retirés, avec accord : bouton « Enregistrer » ; règles de validation écrites en JSON ; vue « Timeline » triée par date de modification ; modes du concepteur ; changement ou suppression de plusieurs flux à la fois ; mini-carte, auto-layout et export en image de la Carte ; mode « seed » et mots à recopier ; numéros de pages ; question avant de supprimer un élément que rien ne cite ; saisies séparées par des virgules.
- Retirés aussi : la réservation d'une fiche ouverte, qui ne protégeait que le poste lui-même, et l'alerte quotidienne sur les points graves, remplacée par le nombre affiché sur « Suivi ».
- Limites : le statut d'un processus et le droit de modifier Workflow ne se rétablissent pas depuis l'historique. Supprimer un agent garde ses accès aux logiciels ; supprimer un rôle le retire aussi des règles de validation. Un accès conservé après revue est à revoir 90 jours plus tard.
- Technique : `taskmda-workflow.js` ne garde que les règles ; nouveaux modules `taskmda-workflow-screen.js`, `taskmda-workflow-sheet.js`, `taskmda-workflow-exports.js` et `taskmda-workflow-sample.js` ; nouveau domaine `NexusAPI.workflow`, versions de logiciels comprises quand elles sont saisies dans Workflow. L'ancien écran, ses fenêtres et ses styles sont supprimés. Restent hors de `NexusAPI` : RGPD, saisie des versions dans l'État du SI, groupes, chantiers et lots, invitations par e-mail.
- Tests : `workflow.test.js` adapté au nouvel écran, avec huit contrôles de plus (29) ; trois autres fichiers adaptés, dont un contrôle de plus pour la recherche Ctrl + K.
- Tests automatisés : 35 contrôles OK sans navigateur. Contrôles d'écran lancés par fichier dans une page simulée, sans Chrome : 371 OK. Les 21 échecs sont ceux que cette simulation donnait déjà avant (accès 2, accueil-menu 4, affichage 4, ecran-projet 1, lecture 1, messages-calendrier 1, notes 1, palette 1, partage 2, questions 3, reactif 1) ; les trois du Workflow ont disparu avec l'ancien écran. `lisibilite` et `hors-connexion` non lancés ; ni vrai dossier partagé, ni plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (Messagerie et Fil d'info)

- Messagerie : conversations à gauche avec le dernier message, l'heure et les non lus ; les discussions de projets y figurent aussi.
- Messagerie : recherche dans tous les messages ; repères de jour et « Nouveaux messages » ; filtre des non lues, marquer comme non lue, tout marquer comme lu ; conversations masquées à revoir ; tâche créée depuis un message.
- Entrée envoie le message, Maj + Entrée va à la ligne, y compris dans la discussion d'un projet. Ctrl + Entrée marche toujours.
- Brouillons gardés sur le poste, chiffrés : un par conversation, un pour le fil.
- Fil d'info : publications en blocs, activité automatique regroupée en lignes, filtres par projet, tâche, personne et destinataire. Une fiche, à droite, sert à lire, écrire et modifier ; rien ne part avant « Publier ».
- Corrections du fil : une modification ou une suppression n'arrivait pas chez les collègues ; une information supprimée s'affichait chez ceux qui se connectaient ensuite ; les fichiers joints perdaient leur lien avec l'information ; le fil n'utilisait pas `NexusAPI`.
- Retirés, avec accord : les sept compteurs du fil, les numéros de pages (« Afficher la suite »), la colonne de rédaction permanente (la fiche la remplace), le bouton de repli de « Agents connus », la question avant de supprimer une information (« Annuler » pendant 8 secondes).
- Limites : vider une discussion de projet ne la vide que dans la Messagerie, le projet garde ses messages. Sans dossier partagé, seules les images se joignent à un message. Tous les postes doivent être à jour pour recevoir les modifications et suppressions du fil.
- Technique : nouveaux modules `taskmda-messenger.js`, `taskmda-feed.js` et `taskmda-feed-sheet.js` ; nouveau domaine `NexusAPI.posts`. `taskmda-social.js`, les anciens écrans et leurs styles sont supprimés. Restent hors de `NexusAPI` : Workflow, groupes, chantiers et lots, invitations par e-mail.
- Tests : nouveaux fichiers `messagerie-fil.test.js` (26) et `fil-partage.test.js` (8) ; quatre autres adaptés aux nouveaux écrans.
- Tests automatisés : 35 contrôles OK sans navigateur. Contrôles d'écran lancés par fichier dans une page simulée, sans Chrome : 359 OK. Les 24 échecs sont ceux que cette simulation donnait déjà avant (accès 2, accueil-menu 4, affichage 4, ecran-projet 1, lecture 1, messages-calendrier 1, notes 1, palette 1, partage 2, questions 3, reactif 1, workflow 3). `lisibilite` et `hors-connexion` non lancés. Rendu jamais vu dans un navigateur. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (Calendrier, Documents et Notes)

- Les trois rubriques reprennent la barre de Projets et Tâches : chercher, filtres rapides, « Filtrer », présentations, grouper et trier.
- « Toute l'équipe » devient un vrai partage : événements, notes et documents hors projet passent par le dossier partagé, chiffrés avec le mot de passe d'équipe. Avant, ils restaient sur le poste. Sans mot de passe d'équipe, l'envoi attend. Ce qui portait déjà cette mention ne part qu'après accord : la rubrique propose « Partager » ou « Garder pour moi ».
- Calendrier : vue Semaine ; un événement (durée gardée) ou une échéance se glisse vers un autre jour ; événement à dupliquer ; événements archivés à revoir et à restaurer.
- Documents : liste ou cartes, tri et groupes ; dépôt de fichiers n'importe où sur la page ; thématique modifiable dans la liste ; plusieurs documents à la fois (thématique, projet, téléchargement, suppression).
- Notes : enregistrées pendant la frappe, filtre par étiquette, thématique modifiable dans la liste ou pour plusieurs notes à la fois.
- Une seule fiche, à droite, pour un événement, un document ou une note : lecture, création et modification, avec « Annuler ». Un événement abandonné se récupère. Une nouvelle note qui porte le titre d'une autre propose de les réunir, au lieu de le faire d'office.
- Retirés, avec accord : épinglage des thématiques du calendrier (filtre « Thématiques », gardé d'une fois sur l'autre), légende et couleurs collaborative/privée/mixte, bouton « Masquer les filtres », onglets « Privées » et « Transverses », tri « Favoris d'abord » (toujours en tête), numéros de pages (« Afficher la suite »), boutons « Enregistrer ».
- Retirée aussi : la réservation d'un événement pendant sa modification, qui ne protégeait que le poste lui-même.
- Réglages, présentation des Notes : « Cartes » et « Liste » remplacent les anciens onglets.
- Correction : la liste des documents et celle des notes ne redessinent que l'élément modifié ; le menu reste réduit quand on redimensionne la fenêtre, quelle que soit la fiche ouverte.
- Limites : un poste qui reçoit un élément ne vérifie pas qu'il vient bien de son auteur. Si deux personnes modifient le même élément en même temps, la version la plus récente est gardée. Tous les postes doivent être à jour pour recevoir ces éléments.
- Technique : nouveaux modules `taskmda-agenda.js`, `taskmda-library.js`, `taskmda-item-sheet.js`, `taskmda-items.js`, `taskmda-note-export.js` et `taskmda-shared-items.js`. Onze modules, six fenêtres et leurs styles sont supprimés. Tout passe par `NexusAPI`.
- Tests : nouveaux fichiers `calendrier-documents-notes.test.js` (18) et `partage-equipe.test.js` (10) ; six autres adaptés aux nouveaux écrans.
- Tests automatisés : 35 contrôles OK sans navigateur. Contrôles d'écran lancés par fichier dans une page simulée, sans Chrome : 325 OK. Les 24 échecs sont ceux que cette simulation donnait déjà avant (ni styles, ni mesures, ni PDF, ni rechargement, ni second onglet). `lisibilite` et `hors-connexion` non lancés. Rendu jamais vu dans un navigateur. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (Projets et Tâches, fiche de projet)

- Projets et Tâches ont la même barre : chercher, filtres rapides, « Filtrer », présentations, grouper et trier. Les autres rubriques reprendront ce modèle. « Kanban » devient « Tableau » ; la chronologie devient la liste groupée par échéance.
- Dans la liste : statut d'un projet, statut et échéance d'une tâche se changent sans ouvrir de fiche. Une tâche se glisse vers une autre colonne du tableau ou un autre jour du calendrier, même sans échéance.
- Tâches groupées par échéance, projet, personne ou statut ; filtres par projet et par personne. Projets en retard en un clic.
- Plusieurs éléments à la fois : changer le statut, archiver ou supprimer, avec un seul « Annuler ». Ce qui est refusé est signalé et reste choisi. La suppression de projets demande toujours confirmation.
- Un projet s'archive aussi depuis la liste, pour soi ou pour tous.
- Une fiche de projet, à droite, sert à créer et à modifier. Le nom suffit ; collègues et groupes se choisissent dès la création et sont invités aussitôt. Le reste est sous « Ajouter une information ». Une création abandonnée se récupère avec « Annuler ».
- Les tâches terminées sont masquées, sauf dans le tableau, avec un lien pour les voir. Les tâches suspendues restent visibles dans les cartes.
- Retirés, avec accord : quatre tailles de cartes (une seule, qui s'adapte à l'écran), numéros de pages (« Afficher la suite »), bouton « Enregistrer » d'un projet (chaque champ est enregistré aussitôt, avec « Annuler »).
- Limites : un groupe se retire d'un projet dans l'onglet Équipe et réglages, pas dans la fiche. Les documents déjà joints y sont seulement comptés.
- Numéro de version interne aligné sur 3.0 dans les données partagées.
- README : version 3.0, et mentions périmées corrigées (clé au départ d'un membre, échanges chiffrés, clé de récupération).
- Technique : nouveaux modules `taskmda-lists.js` et `taskmda-project-sheet.js`. Les deux fenêtres de projet, les anciens affichages et leurs styles sont supprimés. Thématiques et ajout d'un membre passent désormais par `NexusAPI` (`projects.addTheme`, `projects.removeTheme`, `members.add`), avec un seul code pour la fiche et l'onglet Équipe. Restent hors de `NexusAPI`, comme avant : groupes, chantiers et lots, invitations par e-mail.
- Tests : nouveaux fichiers `projets-taches.test.js` (17) et `fiche-projet.test.js` (13) ; onze autres adaptés aux nouveaux écrans.
- Tests automatisés : 35 contrôles OK sans navigateur. Contrôles d'écran lancés par fichier dans une page simulée, sans Chrome : seuls échouent ceux que cette simulation donnait déjà avant (ni styles, ni mesures, ni rechargement, ni second onglet). `lisibilite` et `hors-connexion` non lancés. Rendu jamais vu dans un navigateur. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (Réglages en onze pages)

- Un sommaire de onze pages (pour moi, pour l'équipe, outils) remplace les neuf onglets et la fenêtre « Profil et sauvegarde ». Une recherche mène directement à un réglage, avec des mots courants et sans tenir compte des accents.
- Chaque changement est enregistré aussitôt, avec « Annuler ». Les boutons « Enregistrer » disparaissent.
- Accès rapides, menu et durée d'archivage choisis par l'administrateur sont envoyés à toute l'équipe par le dossier partagé. Ceux déjà réglés sur son poste partent une fois, à la première connexion.
- Tout le monde voit qui est l'administrateur. Les réglages d'équipe sont visibles par tous, modifiables par lui seul.
- Thème, largeur des pages, boutons d'action, résumés et filtre des mots grossiers deviennent un choix de chacun. Une seule largeur vaut pour toutes les rubriques, accueil compris.
- Menu : trois points de départ (Essentiel, Encadrement, Tout), puis chaque rubrique se place dans le menu, par la recherche ou se masque. « S'ouvre sur » vaut tant que la personne n'a pas choisi elle-même sa présentation.
- Couleur du menu distincte de celle du bandeau. Modèles d'e-mails enregistrés pendant la saisie.
- Correction : la modification d'un dossier surveillé n'était pas gardée.
- Retirés, avec accord : fenêtre de profil, 13 cases « plein écran », « Verrou admin », interrupteurs des infobulles, des icônes d'onglets et de la forme des boutons, seuils de 520 caractères et de 300 mots, choix « Crypter », compteurs « KPI locaux », boutons « Aide » et « Conseils d'usage », boutons « Enregistrer » par onglet.
- Retirés aussi : filtre par catégorie des accès rapides, seconde confirmation avant de supprimer une thématique.
- Limites : l'auteur d'un réglage d'équipe n'est pas vérifié à la réception. « Annuler » une durée d'archivage ne ressort pas les tâches déjà archivées. La clé de récupération ne peut pas être affichée une seconde fois, seulement renouvelée.
- Technique : nouveau module `taskmda-settings.js`. Il remplace les anciens formulaires, leurs écouteurs et leurs styles (environ 4 000 lignes retirées, 2 500 ajoutées).
- Tests : nouveau fichier `reglages.test.js` ; cinq autres adaptés aux nouveaux écrans. `archivage` lisait l'accueil trop tôt après une écriture.
- Tests automatisés : 35 contrôles OK sans navigateur. Contrôles d'écran lancés dans une page simulée, sans Chrome : 267 OK, dont 15 pour les Réglages. Les 25 échecs déjà connus de cette simulation, qui n'a ni styles, ni mesures, ni rechargement, ni second onglet, sont inchangés : à confirmer dans Chrome, comme `lisibilite` et `hors-connexion`, non lancés. Rendu des Réglages jamais vu dans un navigateur. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (une seule fiche de tâche)

- Une fiche à droite de la liste remplace les fenêtres de lecture, de création et de modification d'une tâche, dans les projets et hors projet. Un champ changé est enregistré aussitôt, avec « Annuler » pour les changements importants.
- Création : le titre suffit, puis Entrée. Le projet se choisit dans la fiche. Une création abandonnée se récupère avec « Annuler », avec tout ce qui était saisi ; la question « Fermer sans enregistrer ? » disparaît.
- Responsables : un seul champ au lieu de quatre, pour un membre, un agent, un groupe, un e-mail ou un nom libre.
- Répétition, tiers, logiciel, référence interne et fiche RGPD n'apparaissent que s'ils sont remplis, sinon sous « Ajouter une information ». La répétition s'écrit en une phrase (« Tous les mois, le 1er et le 15 »).
- Tâche précédente et suivante, dans l'ordre de la liste affichée.
- À plusieurs : seule la description est réservée pendant qu'un collègue l'écrit, et non plus toute la tâche. Une modification reçue s'affiche sans effacer la saisie en cours.
- Retirés, avec accord : la fenêtre de modification, le blocage de toute la tâche, les lignes vides comme « Non récurrente ».
- Limite : un poste resté sur une ancienne version réserve encore toute la tâche ; vos changements y sont refusés tant qu'il la modifie.
- Technique : nouveau module `taskmda-task-sheet.js`. L'ancien formulaire, l'édition sur place et leurs styles sont supprimés (environ 4 300 lignes retirées, 2 400 ajoutées).
- Tests adaptés à la nouvelle fiche. Deux étaient fragiles ou périmés sans lien avec elle : lecture de l'accueil mesurée trop tôt après une écriture, fenêtre qui n'existait plus.
- Tests automatisés : 35 contrôles OK sans navigateur. Contrôles d'écran lancés dans une page simulée, sans Chrome : 253 OK, dont 22 pour la fiche. 25 autres échouent dans cette simulation, qui n'a ni styles, ni mesures, ni rechargement, ni second onglet : à confirmer dans Chrome, comme `lisibilite` (deux écrans ajoutés pour la fiche) et `hors-connexion`, non lancés. Rendu de la fiche jamais vu dans un navigateur. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (nouvel écran projet)

- Cinq onglets au lieu de 17 : Aperçu, Tâches, Documents et notes, Discussion, Équipe et réglages. L'avancement, l'échéance et « Nouvelle tâche » restent visibles ; les autres actions sont réunies dans un menu.
- Aperçu : prochaines tâches, description, équipe, derniers documents et dernière activité.
- Tâches : tableau, liste, cartes, planning et calendrier (mois ou année). Une case termine la tâche et une liste change son statut. Filtres rapides (mes tâches, en retard, urgentes, terminées), les autres sous « Filtrer ». Affichage compact et plein écran.
- Hors du tableau, les tâches terminées sont masquées ; le filtre « Terminées » les affiche. Les tâches archivées s'ouvrent en bas de l'onglet.
- Documents et notes dans une seule liste. Le journal s'ouvre depuis l'aperçu et s'écrit en phrases.
- Changer de projet remet les filtres à zéro.
- « Epic » devient « chantier » et « feature » devient « lot » dans les écrans. Les données et l'export CSV ne changent pas.
- Retirés, avec accord : disposition des onglets en ligne ou en colonne, deux des quatre tailles de cartes, repli de l'en-tête, filtre « Jalons ».
- Blocs blancs et bordés sur une page teintée, comme l'accueil, en clair et en sombre. Environ 2 000 lignes de styles devenues inutiles sont supprimées.
- Technique : nouveau module `taskmda-project-screen.js`, qui remplace environ 80 fonctions.
- Tests adaptés : deux attentes dépassées depuis le changement de clé d'un projet sont corrigées (message après un retrait, projet à lire avant d'accepter une clé).
- Tests automatisés : 35 contrôles OK sans navigateur. Contrôles d'écran lancés dans une page simulée, sans Chrome : 229 OK, dont 13 pour le nouvel écran et tous ceux du changement de clé et des invitations. 27 autres échouent dans cette simulation, qui n'a ni styles, ni mesures, ni rechargement, ni second onglet : à confirmer dans Chrome, comme les fichiers `lisibilite` et `hors-connexion`, non lancés. Rendu du nouvel écran jamais vu dans Chrome. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (fichiers des projets privés et hors projet)

- Projets privés : leurs fichiers sont chiffrés dans le dossier partagé avec une clé propre au projet. Elle reste sur le poste et dans ses sauvegardes. Un fichier de projet n'est plus jamais écrit en clair.
- Hors projet (documents, messages, notes, versions logicielles) : les fichiers sont chiffrés avec la clé d'équipe dès qu'un mot de passe d'équipe est choisi. Tant qu'il n'est pas saisi sur un poste, l'ajout y est refusé, avec l'explication.
- Un projet privé qui devient partagé : ses fichiers passent à la clé que ses membres reçoivent. Un projet qui redevient privé : ses anciens membres ne lisent pas les fichiers ajoutés ensuite.
- « Chiffrer les anciens fichiers » traite aussi les projets privés et, avec un mot de passe d'équipe, les fichiers hors projet. Un fichier utilisé à deux endroits est laissé tel quel.
- Convertir une tâche en projet recopie toujours ses pièces jointes : supprimer l'une ne touche plus l'autre.
- Limites : un document hors projet marqué privé est chiffré avec la clé de toute l'équipe. Sans sauvegarde, réinitialiser le poste rend illisibles les fichiers de ses projets privés.
- Tests automatisés : 28 contrôles OK sans navigateur, dont 10 pour les fichiers. Non lancés : contrôles d'écran et suite complète (tests Chrome suspendus : poste en surchauffe). Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (fichiers joints chiffrés)

- Les fichiers ajoutés à un projet partagé (documents, pièces jointes des tâches, messages et notes) sont chiffrés dans le dossier avec la clé du projet. Leur nom et leur thématique n'y apparaissent plus. Ils s'ouvrent, se modifient et se téléchargent comme avant dans l'application, mais plus depuis l'Explorateur Windows.
- Après le départ d'un membre, les fichiers ajoutés ensuite lui sont illisibles ; les autres membres ouvrent aussi les anciens.
- Réglages › Identité, « Chiffrer les anciens fichiers » : un responsable chiffre sur place les fichiers déjà joints à ses projets partagés, après confirmation. Les liens ne changent pas. Chaque fichier est relu avant d'être remplacé, et reste intact en cas d'échec. Un fichier utilisé aussi hors du projet est laissé tel quel.
- Un projet privé qui devient partagé voit ses fichiers chiffrés à ce moment-là.
- Déplacer un document vers un autre projet partagé, ou convertir une tâche en projet partagé, rechiffre le fichier avec la clé du nouveau projet. Si le fichier n'est pas accessible, le déplacement est refusé.
- Sans la clé du projet, l'ajout est refusé plutôt que d'écrire le fichier en clair.
- Limites : 300 Mo par fichier dans un projet partagé. Les anciens fichiers gardent leur nom visible. Les fichiers des projets privés et ceux hors projet restent lisibles par toute personne ayant accès au dossier ; un document de projet déplacé hors projet le redevient. Une version plus ancienne de l'application ne sait pas ouvrir un fichier chiffré. Si tous les membres perdent la clé du projet et leur sauvegarde, ses fichiers sont irrécupérables.
- Tests automatisés : 7 contrôles OK sans navigateur (vrai chiffrement, dossier simulé). Non lancés : contrôles d'écran et suite complète (tests Chrome suspendus : poste en surchauffe). Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (Workflow à plusieurs, postes à mettre à jour)

- Deux personnes qui modifient la même fiche Workflow gardent toutes les deux leurs changements : ils sont réunis champ par champ, et élément par élément pour les listes (étiquettes, membres, cases à cocher). Pour un même champ, le changement le plus récent l'emporte sur tous les postes. Avant, la dernière fiche enregistrée effaçait l'autre. Même règle pour les versions logicielles et les thématiques.
- Une fiche ouverte n'est plus redessinée pendant une saisie quand un collègue modifie quelque chose. L'enregistrer garde ce que le collègue a changé entre-temps.
- « Annuler » un changement de statut ne retire que ce changement.
- Correction : un élément Workflow supprimé pouvait réapparaître après un redémarrage, selon l'ordre de lecture des fichiers du dossier partagé.
- Correction : les cases à cocher d'une tâche Workflow gardent leur identifiant d'un enregistrement à l'autre.
- Un poste resté sur une ancienne version est signalé : étiquette « Application à mettre à jour » dans les membres d'un projet, question avant un retrait qui priverait un membre de la suite du projet, et notification sur le poste en retard. Demande un mot de passe d'équipe.
- Limites : un poste resté sur l'ancienne version remplace encore la fiche entière. Le formulaire des versions logicielles enregistre tous ses champs, même s'il est resté ouvert pendant le changement d'un collègue. Les droits de l'auteur ne sont pas vérifiés à la réception.
- Tests automatisés : 18 contrôles OK sans navigateur, dont deux postes simulés avec les fonctions de l'application. Non lancés : les 2 contrôles d'écran ajoutés et la suite complète (tests Chrome suspendus : poste en surchauffe). Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (clé d'un projet au départ d'un membre)

- Retirer un membre d'un projet partagé change la clé du projet : cette personne ne peut plus lire ce qui est ajouté ensuite dans le dossier partagé. Elle est d'abord prévenue de son départ.
- Les autres membres reçoivent la nouvelle clé, chiffrée pour chacun, sans question ni phrase secrète. Les anciennes clés restent sur leur poste pour relire l'historique ; une personne invitée plus tard les reçoit aussi.
- Un poste absent, ou resté sur l'ancienne version puis mis à jour, demande la clé qui lui manque. Le poste d'un responsable la renvoie, seulement si la personne est membre ; sinon le responsable est averti.
- Une clé n'est acceptée que si elle vient d'un membre du projet dont l'identité est déjà connue. Si deux responsables changent la clé en même temps, tous les postes retiennent la même.
- Sans mot de passe d'équipe, le changement est mémorisé et se fait dès qu'il est choisi. L'ancienne phrase secrète du projet n'ouvre plus rien et n'est plus affichée.
- Un seul fichier illisible ne bloque plus la lecture automatique de tout le projet.
- Limites : un poste resté sur l'ancienne version ne lit plus la suite du projet tant qu'il n'est pas à jour. Les fichiers joints ne sont pas chiffrés. Une personne retirée qui garde l'ancienne clé et l'accès au dossier Windows pourrait encore y déposer un événement. La clé ne change pas pour un projet ouvert à tous en lecture, ni si le retrait est fait par un administrateur qui n'en est pas membre.
- Tests automatisés : 8 contrôles OK sur 10. Un contrôle a échoué sur un libellé, corrigé depuis ; il reste à relancer, ainsi qu'un contrôle ajouté ensuite. Suite complète à relancer (tests suspendus : poste en surchauffe). Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (accueil et menu)

- Menu de 12 à 8 entrées : Accueil, Projets, Tâches, Calendrier, Documents, Échanges, Organisation, Réglages. Notes, Messagerie, Fil d'info, Workflow, État du SI, Cartographie et RGPD deviennent des onglets ; chaque entrée rouvre le dernier utilisé. « Référentiels » s'appelle désormais « Réglages ».
- Bouton « Nouveau » : tâche, projet, note, événement ou message.
- Accueil : une phrase de résumé, « Mes tâches », l'agenda du jour, les derniers échanges et cinq projets. Chaque bloc a son fond et sa bordure, en clair comme en sombre. Le carrousel, les compteurs et les boutons « Démarrage rapide » sont retirés.
- En-tête allégé : état du dossier partagé et compte ouvrent chacun leur menu. Sur téléphone, il tient sur deux lignes.
- Les messages non lus sont comptés dans le menu.
- L'accueil ne relit plus la base pour les tâches et les projets déjà en mémoire.
- Tests : Chrome est lancé sans carte graphique, en basse priorité et sans services annexes, pour limiter la chauffe du poste.
- Tests automatisés : 13 contrôles OK. Suite complète à relancer. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (invitations aux projets partagés)

- Ajouter un collègue à un projet partagé suffit à l'inviter. Un bandeau « Paul vous invite dans … » s'affiche sur tous ses écrans, avec « Rejoindre » et « Décliner » : plus d'identifiant technique ni de phrase secrète à saisir.
- La clé du projet est chiffrée pour cette seule personne. Ni la clé ni le nom du projet ne sont lisibles dans le dossier partagé, même par le reste de l'équipe, et la clé chiffrée quitte le dossier dès la réponse.
- Le responsable est prévenu de la réponse. La liste des membres indique « Invitation envoyée », « déclinée » ou en attente de la première connexion, avec un bouton « Inviter » pour la renvoyer.
- Un membre ajouté avant sa première connexion est invité automatiquement à son arrivée. Qui a déjà accès au projet n'est pas sollicité. Retirer un membre annule son invitation restée sans réponse.
- Les invitations demandent un mot de passe d'équipe (Référentiels › Identité) : sans lui, toute personne ayant accès au dossier pourrait se faire passer pour un collègue. Si la clé d'un collègue change, une confirmation est demandée avant tout envoi. Si deux collègues portent le même nom, aucun n'est invité au hasard.
- La connexion au dossier ne demande plus de phrase secrète pour chaque projet inconnu.
- La phrase secrète devient facultative. « Rejoindre avec une phrase secrète » (Référentiels › Identité) retrouve seul le projet dans le dossier. Dans la fenêtre de modification d'un projet déjà partagé, la phrase n'est plus modifiable : la changer n'avait aucun effet sur la clé et donnait une phrase qui n'ouvrait rien.
- Correction : depuis le passage des projets par NexusAPI, créer un projet par le formulaire se terminait par un message d'erreur. Le projet existait, mais la fenêtre restait ouverte, les documents joints n'étaient pas ajoutés et un projet partagé n'était pas envoyé dans le dossier. Un projet partagé resté dans ce cas est proposé au partage à la prochaine liaison manuelle du dossier.
- Nouveau module : `js/taskmda-invitations.js`.
- Limites : la clé d'un projet n'est pas encore changée au départ d'un membre. Un poste resté sur l'ancienne version ne reçoit pas d'invitation et demande toujours la phrase secrète.
- Tests automatisés : 235 contrôles OK. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (mot de passe d'équipe)

- Les messages hors projet, le fil d'info et les données Workflow peuvent être chiffrés dans le dossier partagé. L'administrateur choisit un mot de passe d'équipe dans Référentiels › Identité ; chaque collègue le saisit une seule fois sur son poste.
- À l'activation, les fichiers déjà en clair sont chiffrés sur place. Si l'opération est interrompue, elle se termine à la connexion suivante.
- Sans le mot de passe, rien n'est lu ni envoyé en clair : les envois attendent sur le poste.
- Une fois le dossier protégé, un nouveau fichier en clair est écarté et signalé. Un élément envoyé en clair par un poste qui ne connaissait pas encore la protection repart chiffré, sans perte, dès que ce poste a le mot de passe.
- Si le fichier de protection (`config/team-key.json`) est supprimé ou abîmé, un poste autorisé le rétablit.
- Le mot de passe peut être changé sans rechiffrer les données, par exemple s'il est oublié, depuis un poste d'administrateur déjà autorisé.
- Lecture du dossier : un message, une information ou un changement Workflow déjà lu n'est plus relu toutes les 5 secondes, sauf s'il a changé.
- Un seul module (`js/taskmda-team-exchange.js`) remplace les trois lectures et les trois écritures des messages, du fil d'info et de Workflow.
- Correction : une même alerte pouvait s'accumuler dans les notifications. Elle n'y figure plus qu'une fois, à sa date la plus récente.
- Limites : les fichiers joints restent lisibles dans le dossier partagé. Changer le mot de passe ne retire pas l'accès d'un poste déjà autorisé. Une version plus ancienne de l'application ne voit pas les échanges protégés. Les copies de sauvegarde du dossier faites avant l'activation restent en clair.
- Tests automatisés : 220 contrôles OK. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (listes fusionnées, projets archivés en lecture seule)

- Projets partagés : les listes se fusionnent élément par élément (`js/taskmda-list-merge.js`). Ce que deux personnes ajoutent, cochent ou retirent en même temps est gardé, avec le même contenu et le même ordre sur tous les postes. Concerne les sous-tâches, les pièces jointes, les responsables, les liens entre tâches, notes et documents, et les membres des groupes.
- Si deux personnes changent le même élément, le changement le plus récent l'emporte. Une sous-tâche supprimée puis cochée plus tard par un collègue réapparaît.
- « Annuler » ne retire plus ce qu'un collègue a ajouté à la même liste entre-temps. Il en va de même pour les sous-tâches et les pièces jointes modifiées depuis la fiche d'une tâche.
- Projet archivé pour tous : il se consulte, mais ne se modifie plus avant sa restauration par un propriétaire ou un manager. Un bandeau le signale. Son propriétaire peut toujours le supprimer. Un projet archivé pour soi reste modifiable.
- Correction : cocher une sous-tâche depuis la fiche effaçait son intitulé sur les cartes et dans le formulaire, et l'enregistrement suivant du formulaire supprimait la sous-tâche. Les intitulés déjà touchés sont de nouveau affichés.
- Correction : dans la fiche, les marques `[x]` et `[ ]` étaient enregistrées dans l'intitulé des sous-tâches et les décochaient. Elles cochent et décochent maintenant.
- Limite : un poste resté sur l'ancienne version envoie encore des listes entières et ne bloque pas les projets archivés.
- Tests automatisés : 213 contrôles OK. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (partage : même valeur partout, projets créés avant la liaison)

- Projets partagés : quand deux personnes modifient le même champ, le changement le plus récent l'emporte sur tous les postes, quel que soit l'ordre d'arrivée. Une modification reçue en retard ne touche que les champs que personne n'a changés depuis. Concerne le projet, ses tâches, notes, documents, messages, épics, features, groupes, invitations et rôles.
- Un formulaire n'envoie plus que les champs réellement modifiés : enregistrer une description n'annule plus le titre changé par un collègue.
- Un poste dont l'horloge avance ne bloque pas les modifications suivantes des autres.
- À la liaison d'un dossier, l'application propose de partager les projets partagés créés sur ce poste et jamais envoyés. Rien ne part sans accord. Un projet déjà partagé ailleurs n'est pas proposé.
- Correction : au partage d'un projet existant, l'historique partait du plus récent au plus ancien. Il part maintenant dans l'ordre.
- Limites : une liste (sous-tâches, pièces jointes, responsables) compte pour un seul champ. Tous les postes doivent avoir cette version.
- Tests automatisés : 207 contrôles OK. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (partage : aucune modification perdue)

- Correction : après trois échecs d'écriture dans le dossier partagé, une modification était abandonnée sans avertissement. Celles faites dossier non connecté n'étaient jamais envoyées, et « Recharger » les effaçait aussi du poste.
- Une seule file d'attente chiffrée, conservée sur le poste (`js/taskmda-outbox.js`, nouveau magasin `sharedOutbox`, `DB_VERSION = 22`), remplace les trois files en mémoire. Elle couvre les projets partagés, les messages, le fil d'info et Workflow.
- Renvoi automatique toutes les 5 secondes et à la reconnexion, dans l'ordre des changements. L'indicateur affiche le nombre de modifications en attente ; une alerte unique prévient si l'attente dure.
- Une modification en attente ne part que vers le dossier pour lequel elle a été faite. Après une déconnexion volontaire, rien n'est mis en attente.
- « Recharger » conserve les modifications non partagées. Un projet illisible n'empêche plus le chargement des suivants.
- Alertes désormais visibles dans les notifications : projet illisible faute de clé, projet non reconstruit, dossier partagé disparu, ancien fichier de clé à supprimer, sauvegarde conseillée.
- Mise à jour de la base locale : si un ancien onglet est ouvert, l'application demande de le fermer. Vérifié depuis la version 21, sans perte.
- Suppression des outils de mise au point `exportSharedQueueDebugSnapshot` et `runSharedQueueDebugProbe`, liés aux anciennes files.
- Tests automatisés : 200 contrôles OK. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (un seul rappel d'échéances par jour)

- Les rappels d'échéance sont regroupés en un seul message par jour, par exemple « 1 tâche en retard, 2 à rendre aujourd'hui et 1 à rendre demain. ». Il ouvre « Ma journée ».
- Ils ne concernent plus que les tâches de la personne, avec la même règle que « Ma journée » : celles dont elle est responsable, et celles sans responsable qu'elle a créées ou qui sont hors projet. Avant, chacun recevait un rappel pour chaque tâche visible.
- Correction : les rappels d'échéance n'apparaissaient jamais dans le panneau de notifications, seulement dans les bulles du navigateur quand elles étaient autorisées.
- Une tâche récurrente est comptée à la date de sa prochaine occurrence.
- Tests automatisés : 192 contrôles OK. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (projets archivés : rappels, calendrier et recherche)

- Les tâches d'un projet archivé, pour soi ou pour tous, n'envoient plus de rappel d'échéance et n'apparaissent plus dans le calendrier général. Elles y reviennent à la restauration du projet.
- Recherche (en-tête et Ctrl + K) : un projet archivé, ses tâches, ses documents et ses messages restent trouvables, avec la mention « Projet archivé ».
- Tests automatisés : 191 contrôles OK. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (tâches des projets archivés)

- Les tâches d'un projet archivé, pour soi ou pour tous, n'apparaissent plus dans la rubrique Tâches, dans « Ma journée », dans l'export ni dans le compteur de tâches de l'accueil. Elles restent dans le projet et reviennent à sa restauration.
- Inchangé : le calendrier, les rappels d'échéance et la recherche les prennent toujours en compte.
- Suppression de `js/project-archives-patch.js`, ancien brouillon qui n'était chargé nulle part.
- Tests automatisés : 190 contrôles OK. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (archiver un projet, pour soi ou pour tous)

- Un propriétaire ou un manager choisit, pour un projet partagé, entre « Archiver pour moi » (sur son poste seulement, comme avant) et « Archiver pour tous », avec une raison facultative.
- Pour tous : rien n'est envoyé avant la fin des 8 secondes d'« Annuler ». Les membres sont ensuite prévenus et le projet passe dans leurs archives, avec la date, l'auteur et la raison.
- Restaurer un projet archivé pour tous : réservé aux propriétaires et managers, les membres sont prévenus. L'archivage personnel de chacun n'est pas modifié.
- Simple membre ou projet privé : archivage pour soi, sans question.
- L'archivage et la restauration pour tous figurent dans l'activité du projet.
- Cartes des projets archivés : marges intérieures rétablies.
- API interne : `NexusAPI.projects.archiveForAll` et `restoreForAll`.
- Tests automatisés : 189 contrôles OK. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (Workflow : statuts immédiats, « Annuler »)

- Changer le statut d'une tâche (bouton, glisser-déposer ou fiche), publier ou archiver un modèle, soumettre, approuver ou refuser un processus : l'affichage change aussitôt (2 à 3 ms mesurées sur 60 tâches, contre plus de 400 ms), l'enregistrement suit.
- « Annuler » est proposé pendant 8 secondes et rend l'état précédent, version du modèle comprise. L'annulation est inscrite au Journal. Elle est refusée si l'élément a été modifié entre-temps.
- Si l'enregistrement échoue, l'ancien statut revient avec un message. Deux changements rapprochés sont enregistrés dans l'ordre.
- Les changements de statut faits depuis une carte ou le Kanban figurent maintenant dans l'historique de la tâche.
- Agents : l'étiquette « Peut modifier Workflow » signale dans la liste les fiches qui donnent ce droit.
- Tests automatisés : 184 contrôles OK. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (droit de modifier Workflow)

- Le droit de modifier Workflow et l'État du SI se donne par une case de la fiche agent, et non plus par un intitulé de poste contenant « responsable » ou « manager ». Seule une personne qui a déjà ce droit peut la cocher.
- Correction : le rôle saisi dans son propre profil est recopié dans la fiche agent ; y écrire « Responsable… » suffisait à obtenir ce droit.
- Fiches existantes : le droit donné par leur intitulé est conservé et la case apparaît cochée ; la décocher le retire. Une nouvelle fiche n'a aucun droit.
- Changer un intitulé, ou restaurer une version enregistrée avant l'ajout de la case, ne donne ni ne retire le droit.
- Le champ « RBAC hints » de la fiche agent, qui ne servait qu'à cette règle, est remplacé par la case.
- Tests automatisés : 178 contrôles OK. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (Workflow : droits, liens, rapidité)

- Droits : toute écriture dans Workflow est vérifiée à un seul endroit, même depuis une fiche restée ouverte après le retrait des droits. « Synchroniser version » n'est plus proposé en lecture seule.
- Désigner un membre comme responsable d'un processus ne lui donne plus les droits de manager Workflow : sa fiche agent était créée avec l'intitulé « Responsable workflow », qui les accorde. Les fiches déjà créées avec cet intitulé ne sont pas modifiées : à vérifier dans Workflow › Agents.
- Demande d'habilitation : elle se crée en brouillon ou soumise. Elle pouvait être créée déjà approuvée, sans passer par la règle « demandeur et valideur différents ».
- Filtres et vue affichée : ils restent sur le poste, au lieu d'être envoyés aux collègues et de remplacer les leurs.
- Créer un processus par le formulaire fonctionne de nouveau.
- Tâche Workflow : l'enregistrer ne casse plus le lien avec son agent responsable. Les liens déjà cassés sont relus correctement.
- Procédure : la version n'augmente que si le contenu change.
- Plan de contingence : confirmation avant de déclencher une crise, déclenchement et clôture inscrits au journal du plan et transmis aux collègues. Après la clôture, le plan redevient « Prêt » au lieu de « Brouillon ».
- Suppressions : confirmation depuis une fiche, une étape ou une habilitation, avec ce qui sera supprimé en même temps. Les liens vers l'élément supprimé sont retirés, et une suppression groupée ne fait plus réapparaître un élément.
- Revues d'habilitation automatiques : même identifiant sur tous les postes, donc plus de doublon quand deux postes les créent en même temps.
- Rapidité : une vue Workflow s'affiche aussitôt, puis ses données sont relues ; l'ouverture lit environ deux fois moins de données. Les indicateurs ne sont enregistrés que s'ils changent.
- Saisie : le bénéficiaire d'une habilitation se choisit dans une liste de noms au lieu d'un identifiant à taper ; les champs de date ont un libellé. Messages et journaux sans code technique, accents rétablis.
- Tests automatisés : 176 contrôles OK. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (Fenêtres de question, notification des tâches confiées)

- Les fenêtres grises du navigateur (confirmation, saisie, message) sont remplacées par une fenêtre dans le style de l'application, en mode clair, en mode sombre et sur téléphone. Seul reste le message d'erreur affiché quand l'application ne peut pas démarrer.
  - Les boutons nomment l'action (« Supprimer », « Importer », « Transférer »). Pour une suppression, « Annuler » est sélectionné d'abord.
  - Un clic à côté de la fenêtre ne ferme pas la question et ne perd pas la saisie.
- Saisies réunies en une seule fenêtre : habilitation (les droits se choisissent dans une liste), version logicielle, lien vers une procédure, mot de passe oublié.
- Choix dans une liste au lieu d'un identifiant à taper : fiche RGPD à relier, étape de la branche « Non » d'un processus, champs à restaurer depuis l'historique Workflow.
- Mot de passe oublié : le nouveau mot de passe et la passphrase d'un projet partagé ne s'affichent plus en clair pendant la saisie.
- Éditeur de texte : le bouton emoji ouvre le panneau d'emojis de l'application au lieu de demander un numéro.
- Tâches confiées au retrait d'un membre : le nouveau responsable reçoit une seule notification, par exemple « Marie vous a confié 3 tâches dans "Accueil" ».
- Tests automatisés : 164 contrôles OK. Non testés : dossier partagé réel, plusieurs postes, et les fenêtres propres à Workflow, à la cartographie et à la surveillance de dossiers.

## Mise à jour incrémentale - Décembre 2026 (Habilitations personnalisées, réattribution des tâches)

- Habilitations personnalisées : celle choisie à l'ajout d'un membre ou à l'acceptation d'une invitation est conservée et affichée avec ses droits, par exemple « Référent CAF (Manager) ». Elle devenait un simple « Membre », « Manager » ou « Propriétaire ». Elle peut aussi être choisie pour un membre déjà présent.
  - Les droits sont fixés au moment de l'attribution : modifier ensuite les droits d'une habilitation, ou la supprimer, ne change pas ceux des membres qui la portent.
  - Renommer une habilitation ne la détache plus des membres qui la portent.
  - Les habilitations perdues avant cette version sont à attribuer de nouveau.
- Retirer un membre qui a des tâches en cours dans le projet propose de les confier à un autre membre, de les laisser sans responsable ou de ne rien changer (choix par défaut). Les tâches terminées ou archivées ne changent pas. La réattribution se fait à la fin des 8 secondes, avec le retrait.
- `NexusAPI.members` : `listOpenTasks`, et option `reassignTo` de `remove` et `removeLater`.
- Tests automatisés : 154 contrôles OK. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (Membres d'un projet : rôles et retrait)

- Changer le rôle d'un membre depuis Paramètres du projet › Membres : réservé aux propriétaires. Un manager peut seulement retirer un simple membre. Personne ne change son propre rôle.
- Une personne retirée ne voit plus le projet dans l'application : elle y gardait accès si son poste possédait la clé partagée ou si elle avait créé le projet. Un projet en lecture publique lui reste visible, sans droit de modification.
  - Une personne ajoutée par son nom, sous un autre identifiant que celui de son poste, est reconnue par ce nom.
  - Les retraits antérieurs à cette version ne sont pas repris : ajouter la personne puis la retirer de nouveau.
  - La clé partagée n'est pas changée : le retrait est une règle de l'application, pas une révocation cryptographique. Ce qui se trouve déjà sur le poste de la personne n'est pas effacé.
- Le projet garde toujours au moins un propriétaire.
- « Annuler » pendant 8 secondes, à la place de la confirmation pour un retrait. Le retrait n'est envoyé qu'à la fin de ce délai.
- La personne retirée, ou dont le rôle change, reçoit une notification.
- `NexusAPI.members` : `setRole`, `remove`, `removeLater`, avec droits vérifiés à l'enregistrement.
- Tests automatisés : 151 contrôles OK. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (Messagerie et calendrier par NexusAPI, plusieurs onglets)

- Messagerie hors projet : « Vider la conversation » ne retire plus les messages que de la vue de la personne. Auparavant, tout participant effaçait pour tous les messages des autres, canal général compris. Une case permet de supprimer aussi, pour tous, ses propres messages ; pour le super administrateur, tous les messages.
- Un message hors projet supprimé ne laisse plus son texte dans le dossier partagé, où les messages ne sont pas chiffrés. Les messages supprimés avant cette version y gardent le leur.
- Un message modifié affiche son nouveau texte : l'ancienne mise en forme restait affichée à sa place. Le texte modifié perd sa mise en forme.
- La recherche ne propose plus les messages supprimés.
- `NexusAPI.messages` et `NexusAPI.calendar` : droits, verrous et contenu vérifiés à chaque enregistrement, affichage immédiat et retour en arrière en cas d'échec. « Annuler » pendant 8 secondes remplace la confirmation pour supprimer un message ou une information de calendrier.
- Discussion de projet : agir sur un message ne recharge plus toute la page et ne ramène plus en bas du fil.
- Calendrier : modifier la date dans le détail d'une information garde sa durée ; ouvrir puis quitter le champ la ramenait à un seul jour. Un titre ou une date ne peuvent plus être vidés par erreur.
- Plusieurs onglets : les modifications simultanées d'un même projet ne s'écrasent plus. La mise à jour des noms dans les projets passe par la même file d'attente. La messagerie et le calendrier suivent les changements d'un autre onglet.
- README : liens vers des documents inexistants retirés.
- Tests automatisés : 144 contrôles OK. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (Retrait et corbeille des documents de projet)

- « Retirer » remplace « Supprimer » sur les documents de projet, avec « Annuler » pendant 8 secondes :
  - **Retirer de ma vue**, pour tout membre : le document est masqué pour cette seule personne, sur ce poste, et peut être réaffiché. Rien n'est partagé.
  - **Retirer pour tous**, pour l'auteur du document ou un responsable du projet : le document va dans la corbeille du projet, avec une raison facultative. L'envoi aux membres se fait à la fin des 8 secondes.
- Les membres reçoivent une notification avec l'auteur du retrait et la raison, et une autre en cas de restauration. Rien n'est écrit dans le Fil d'info.
- « Documents retirés » (vue Documents d'un projet et rubrique Documents) : ouvrir, télécharger, restaurer ou réafficher. « Effacer définitivement » est réservé à l'auteur du document et aux responsables, avec confirmation.
  - Le fichier est supprimé du dossier partagé, qui doit être connecté, sauf si un autre élément présent sur le poste l'utilise encore.
  - L'historique chiffré du projet n'est pas réécrit : il garde le nom et la vignette du document, et son contenu si celui-ci avait été enregistré dans la base plutôt que dans le dossier partagé (anciens documents).
- Dans un projet privé, « Retirer » met directement à la corbeille. Les documents hors projet et les pièces jointes de tâches sont supprimés comme avant.
- Le registre RGPD tient compte des documents en corbeille.
- Tous les postes doivent utiliser cette version : une version antérieure continue d'afficher un document mis à la corbeille.
- Tests automatisés : 135 contrôles OK. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (Documents et projets par NexusAPI)

- `NexusAPI.documents` et `NexusAPI.projects` : création, modification, déplacement, archivage et suppression passent par un seul chemin, avec contrôle des droits, des verrous et du contenu. Affichage immédiat, et retour en arrière si l'enregistrement échoue.
- « Annuler » pendant 8 secondes :
  - à la place de la confirmation pour supprimer un document ou une pièce jointe depuis la rubrique Documents, et pour archiver un projet ;
  - en plus de la confirmation pour supprimer un projet, qui reste masqué avec ses tâches pendant ce délai. La suppression groupée de projets reste immédiate après confirmation.
  - Une suppression n'est effective qu'à la fin du délai : fermer ou recharger l'application avant conserve l'élément.
- Documents de projet : renommer ou modifier un document ne le recrée plus. Il garde son auteur, sa vignette, son fichier lié et ses notes liées, qui étaient perdus. Les pertes antérieures ne sont pas rétablies.
- Déplacer un document vers un projet non autorisé ne déplace plus son fichier avant d'être refusé.
- Droits : l'auteur d'un document de projet peut aussi le gérer depuis la rubrique Documents, comme il le pouvait depuis le projet.
- Projets : l'archivage d'un projet inaccessible est refusé, un projet verrouillé par une autre personne ne peut plus être renommé, et la vue Archives ne montre plus les projets inaccessibles. L'archivage reste propre à chaque poste.
- Rubrique Documents : un changement survenu pendant un affichage en cours n'est plus ignoré ; les vignettes des documents de projet y apparaissent.
- Tests automatisés : 126 contrôles OK. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (Notes par NexusAPI)

- `NexusAPI.notes` : les notes de projet et hors projet sont créées, modifiées, archivées et supprimées par un seul chemin. Droits et contenu sont vérifiés à chaque enregistrement.
- Affichage immédiat des changements, puis retour à l'état précédent avec un message si l'enregistrement échoue. Archiver ou supprimer une note affiche « Annuler » pendant 8 secondes, à la place de la confirmation. La suppression groupée demande toujours confirmation.
  - Une suppression n'est effective qu'à la fin de ce délai : fermer ou recharger l'application avant conserve la note.
- Recherche, thématiques et étiquettes : les notes privées d'une autre personne présentes sur le poste n'y apparaissent plus.
- La thématique d'une note de projet, perdue à la création, est conservée. Les notes créées avant cette correction ne sont pas complétées.
- Export groupé des notes : PDF et DOCX produisent de vrais fichiers de ce format, au lieu de HTML. Le générateur de PDF rendait une page blanche ; il est corrigé. Le texte de ces PDF est une image : il ne peut pas être sélectionné.
- Pastille de thématique des notes et des impressions : couleur rétablie (perdue lors de la correction des accents).
- Tests automatisés : 110 contrôles OK. Non testés : dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (Exports de tâches, accents)

- Rubrique Tâches et Ctrl + K : « Exporter des tâches » (`js/taskmda-task-export.js`), pour les tâches affichées avec les filtres en cours ou pour « Mes tâches ». Seules les tâches que la personne a le droit de voir sont proposées. La fenêtre rappelle que le fichier n'est pas chiffré.
  - Agenda (`.ics`) : tâches datées et non terminées, en événements d'une journée ou de toute la période. La description n'y figure pas. Une tâche récurrente n'y a que sa prochaine échéance.
  - Tableur (`.csv`) : une ligne par tâche, description comprise.
  - JSON : relu par « Importer des tâches » sans doublon. Les pièces jointes sont exclues et une tâche importée est privée.
- Tous les exports CSV fondés sur `toCsv` : un texte commençant par `=`, `+`, `-` ou `@` n'est plus exécuté comme une formule par le tableur.
- Accents et apostrophes rétablis dans environ 800 textes affichés, surtout dans Workflow. La thématique par défaut « General » est conservée telle quelle : elle est enregistrée dans les données et sert au rangement des documents.
- Les filtres de la rubrique Tâches et de ses archives utilisent une seule fonction, `filterGlobalTasks`.
- Tests automatisés : 98 contrôles OK. Non testés : import réel dans Outlook, Google Agenda ou Excel, dossier partagé réel, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (Identités, palette de couleurs, modes sombre et mobile)

- Profil : liste des identités tenues pour les vôtres, avec leurs projets, quand il y en a plusieurs. « Ce n'est pas moi » retire une identité, avec annulation pendant 8 secondes. Les noms déjà remplacés dans des projets ne sont pas rétablis.
- Palette unique (`css/taskmda-palette.css`) : les couleurs écrites en dur dans les feuilles de style passent de 605 à 242 teintes nommées, par regroupement des quasi-doublons. Les couleurs semi-transparentes, celles du code JavaScript et des gabarits HTML n'y sont pas encore.
- Mode sombre, sur 53 écrans et fenêtres :
  - textes illisibles corrigés (noms des membres, sous-tâches, titres Workflow, listes vides, chiffres clés) ; texte blanc lisible sur tous les boutons bleus ;
  - boutons d'action, pastilles et étiquettes adaptés au fond sombre, au lieu de rester blancs.
- Mode clair : gris des textes secondaires et des textes indicatifs des champs assombris ; couleurs des avatars assombries, elles changent donc pour certaines personnes.
- Téléphone : plus de débordement dans la timeline d'un projet, la carte et l'organigramme Workflow.
- Tests automatisés : 89 contrôles OK, dont la lisibilité des écrans principaux en clair, en sombre et sur téléphone. L'audit des 53 écrans a été fait une fois, avec des données fictives. Non testés : dossier partagé réel, lecteur réseau, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (Accès aux projets, polices et icônes intégrées)

- Accès aux projets : une personne qui n'avait accès à aucun projet présent sur son poste les voyait tous ; elle n'en voit désormais aucun. Le filtre est le même pour les listes, la recherche et l'accueil.
- Identités : un collègue ajouté à un projet était pris, au démarrage suivant, pour une ancienne identité de l'utilisateur. Cela ouvrait l'accès à ses projets, et consulter un projet qu'il avait créé pouvait y remplacer son nom par celui de l'utilisateur. Seules les identités réellement utilisées sur le poste sont désormais retenues.
  - Les confusions déjà enregistrées dans l'historique d'identités du poste (`taskmda_user_id_history`) et les noms déjà remplacés ne sont pas corrigés.
- Clés de projets partagés : reconnues dès le démarrage, sans attendre la connexion du dossier partagé.
- Polices et icônes intégrées dans `vendor/fonts` (Inter, Manrope, Material Symbols ; licences jointes) : affichage complet sans Internet, et plus aucun appel à Google à l'ouverture. Les fonds de carte en ligne ne sont pas concernés.
- Tests automatisés : 83 contrôles OK. Non testés : dossier partagé réel, lecteur réseau, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (Confidentialité du Fil d'info, Ctrl + K, « Ma journée »)

- Confidentialité : créer un projet privé, une tâche d'un projet privé ou une tâche privée hors projet n'écrit plus rien dans le Fil d'info du dossier partagé, où les titres étaient enregistrés non chiffrés. L'annonce reste visible sur le poste. Les projets et tâches collaboratifs sont toujours annoncés.
  - Les titres déjà écrits dans `global/feed/events` du dossier partagé ne sont pas supprimés.
- Ctrl + K (`js/taskmda-command-palette.js`) : chercher, ouvrir ou créer depuis n'importe quel écran, y compris depuis un champ de saisie. Il ne s'ouvre pas par-dessus une autre fenêtre.
  - Une phrase avec échéance, `#`, `@` ou `!` propose d'abord la création de la tâche ; Ctrl + Entrée la crée toujours. Elle va dans le projet ouvert si la création y est autorisée, sinon hors projet et privée.
  - Les rubriques proposées sont celles du menu, y compris détachées ; une rubrique désactivée n'apparaît pas.
- Recherche (en-tête et Ctrl + K) : les titres les plus proches d'abord, toutes les rubriques trouvées, accents rétablis. Les annonces automatiques du Fil d'info n'y figurent plus : elles doublaient le projet ou la tâche.
- Accueil « Ma journée » (`js/taskmda-my-day.js`) : mes tâches en retard, du jour, des 7 prochains jours et sans échéance, avec saisie en une ligne. Cocher ou modifier une tâche ne quitte plus l'accueil.
- Tests automatisés : 79 contrôles OK. Non testés : dossier partagé réel (simulé en mémoire), lecteur réseau, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (Tâches : saisie en une ligne et formulaire court)

- Nouveau module `js/taskmda-quick-entry.js` : barre de saisie en une ligne dans la vue Tâches et dans les vues de tâches des projets. Elle reconnaît l'échéance, `#thématique`, `@responsable`, `!urgent` et `!basse`, et montre en direct ce qu'elle a compris.
  - Une date qui décrit la tâche (« la réunion de lundi », « chaque lundi ») reste dans le titre. Une date sans année déjà passée est reportée à l'année suivante.
  - Un nom inconnu ou porté par plusieurs personnes reste dans le titre et est signalé.
  - Hors projet, la tâche est privée et aucune publication n'est faite dans le Fil d'info. La création est annulable ; en cas d'échec, le texte saisi est rendu.
  - Dans un projet, la barre n'apparaît que si la création est autorisée.
- Formulaire de tâche : titre, échéance, urgence, thématique, responsables, visibilité et description d'abord ; les autres champs sont sous « Plus de détails », replié à la création et ouvert en modification. Le curseur est placé dans le titre à l'ouverture.
- `NexusAPI.tasks.create` : un échec d'enregistrement est signalé (motif `failed`) et le formulaire reste ouvert.
- Mode sombre : libellés des formulaires lisibles.
- Tests automatisés : 64 contrôles OK. À lancer avec `--test-concurrency=1` pour ménager le poste.

## Mise à jour incrémentale - Décembre 2026 (Tâches : retour immédiat et annulation)

- Retour immédiat : `NexusAPI` affiche une modification avant la fin de son enregistrement. En cas d'échec, l'affichage revient à l'état précédent et un message le signale (motif `failed`).
- Bandeau « Annuler » (8 secondes, suspendues au survol ou au focus) après un changement de statut, un archivage ou une suppression, dans la vue Tâches et dans les projets. Il remplace les confirmations pour archiver ou supprimer une tâche ; la suppression en masse la conserve.
  - Annuler ne rétablit que les champs modifiés, échéance d'une tâche récurrente et date de réalisation comprises.
  - Suppression différée (`tasks.removeLater`) : rien n'est effacé ni partagé avant la fin du délai, une nouvelle action annulable ou la déconnexion. Fermer ou recharger l'onglet avant conserve la tâche.
- Rendu ciblé (`TaskMDAUI.patchHtml`) : dans les vues kanban, liste et cartes, seules les tâches modifiées sont redessinées. La timeline, le Gantt et le calendrier sont toujours redessinés en entier.
- Projet : une action sur une tâche ne recharge plus toute la page et ne ramène plus à la première page de la liste.
- Corrections :
  - import de tâches : les statuts accentués, « En cours » et « Suspendue » sont reconnus ; les tâches importées avant cette version ne sont pas modifiées ;
  - deux enregistrements simultanés dans un même projet pouvaient s'écraser : ils sont désormais appliqués l'un après l'autre (au sein d'un même onglet) ;
  - une tâche de projet repassée à « Terminé » avec une date de réalisation connue conserve cette date ;
  - un message affiché juste après un autre ne disparaît plus trop tôt.
- Délai avant retour visuel (12 projets, 435 tâches fictives, médiane de 9 mesures, avant → après) : kanban de la vue Tâches 130 → 54 ms ; kanban d'un projet de 60 tâches 1 130 → 57 ms.
- Tests automatisés : 50 contrôles OK, répartis en 8 parcours. Non testés : dossier partagé réel, lecteur réseau, plusieurs postes.

## Mise à jour incrémentale - Décembre 2026 (NexusAPI : accès unique aux tâches)

- Nouveau module `js/taskmda-api.js` : toutes les créations, modifications et suppressions de tâches (projet et hors projet) passent par `NexusAPI.tasks`. Les autres domaines (projets, notes, documents, messagerie, Workflow) ne sont pas encore concernés.
- Contrôles désormais faits à chaque enregistrement, et plus seulement par l'écran :
  - droits : modifier ou archiver (créateur, manager, propriétaire) ; changer le statut, les sous-tâches, les pièces jointes ou restaurer (également les responsables de la tâche) ;
  - verrou : une tâche en cours de modification par une autre personne ne peut plus être écrasée depuis la fiche ;
  - contenu : titre obligatoire ; identifiant, auteur et date de création non modifiables.
- Changements de comportement :
  - fiche d'une tâche : un enregistrement refusé affiche une erreur au lieu de « enregistré » ;
  - restauration depuis la vue Tâches : ouverte aux responsables de la tâche, comme dans la vue projet ;
  - archivage d'une tâche de projet déjà terminée : la date de réalisation d'origine est conservée ;
  - vue Tâches : rafraîchie à l'arrivée d'une modification d'un collègue ou d'un autre onglet.
- Performances (12 projets, 400 tâches fictives, médiane de 7 mesures, avant → après) : compteurs 362 → 5 ms ; vue Tâches 102 → 19 ms ; changement de statut, vue et compteurs compris 494 → 167 ms. Les données lues restent en mémoire jusqu'à la prochaine écriture et sont effacées à la déconnexion.
- Affichage : titre « Derniers projets créés » lisible en mode sombre ; accueil sans débordement sur téléphone ; accents rétablis dans environ 300 textes (messages, notifications, Workflow).
- Tests automatisés (`tests/`) : 35 contrôles OK, répartis en 6 parcours. Non testés : dossier partagé réel, lecteur réseau, plusieurs postes.
- Dépôt git local ; les sauvegardes et exports sont exclus (`.gitignore`).

## Mise à jour incrémentale - Décembre 2026 (Sauvegarde automatique restaurable)

- Profil > `Sauvegarde automatique` (nouveau module `js/taskmda-backup.js`) : copie chiffrée dans un dossier choisi par l'utilisateur, faite à l'ouverture puis environ toutes les heures tant que l'application est ouverte.
  - un fichier par jour, `NEXUS-MDA-sauvegardes/<nom>-<poste>/nexus-mda_AAAA-MM-JJ.enc.json`, au format de l'export JSON ;
  - conservation : les 7 dernières copies, puis 1 par semaine sur 4 semaines. Chaque copie est relue avant toute suppression d'une plus ancienne ; seuls les fichiers de ce nom sont supprimés ;
  - mot de passe choisi une seule fois. La clé qui en est dérivée est conservée dans la base locale, chiffrée par la session (`createBackupKey`, `encryptWithBackupKey` dans `js/taskmda-crypto.js`) ;
  - le dossier partagé de l'équipe et ses sous-dossiers sont refusés.
- En-tête : alerte cliquable si la copie échoue, si l'accès au dossier est à réautoriser ou si le dossier est à choisir. Un échec crée aussi une notification.
- Premier lancement : bouton `Restaurer une sauvegarde`. Après restauration, seul le dossier est à choisir de nouveau.
- Import JSON :
  - l'identité restaurée était perdue au déverrouillage suivant (l'ancienne était rétablie) : elle est désormais enregistrée ;
  - un mot de passe erroné peut être ressaisi sans choisir de nouveau le fichier ;
  - les options de vues restaurées s'appliquent aussitôt ;
  - la sauvegarde automatique déjà active sur le poste le reste.
- Fenêtre du mot de passe de sauvegarde : Entrée valide (elle annulait sans le signaler).
- Conversion hexadécimale du chiffrement environ 50 fois plus rapide (20 Mo : 63 ms au lieu de 3,3 s), à résultat identique.
- Vérifications (Chrome, données fictives, dossier simulé) : 27 contrôles de sauvegarde et 22 de non-régression OK. Non testés : lecteur réseau réel, fenêtre d'autorisation réelle de Chrome.
- Limites : aucune copie quand l'application est fermée ; les fichiers joints déposés dans le dossier partagé ne sont pas inclus.
- La copie `backups/users/<id>/user-data.latest.enc.json` du dossier partagé est inchangée ; chiffrée par la clé du poste, elle n'est pas restaurable après un effacement du navigateur.

## Mise à jour incrémentale - Décembre 2026 (Ergonomie : huit anomalies corrigées)

- Menu latéral : Documents, Messagerie, Fil d'info, RGPD et État du SI étaient masqués sur un poste neuf (seules les quatre premières rubriques étaient épinglées par défaut). Toutes sont désormais visibles tant que l'Admin ne les détache pas. Les options de vues déjà enregistrées ne sont pas modifiées : une rubrique masquée se réaffiche dans `Référentiels > Options de vues`.
- Fenêtre de tâche : Échap ou un clic hors de la fenêtre demande confirmation si une saisie est en cours. Le bouton `Annuler` ferme toujours directement.
- Ctrl + K ouvre de nouveau la palette de commandes (hors champ de saisie).
- Éditeurs de texte (`js/taskmda-editor.js`) : Tab et Maj + Tab passent au champ suivant ou précédent au lieu d'insérer une tabulation. Dans une liste ou un bloc de code, Tab indente toujours.
- Tâches > Timeline : les tâches terminées ne figurent plus dans « En retard » ; elles sont regroupées dans « Terminées ».
- Tableau de bord : « Tâches en cours » ne compte que les tâches au statut En cours, non archivées.
- Cartes de projet : la barre d'avancement indique la part de tâches terminées (100 % pour un projet terminé, 0 % sans tâche) au lieu d'une valeur fixe par statut ; sa couleur suit toujours le statut.
- Import JSON de tâches : une tâche NEXUS « en-cours » n'est plus prise pour l'autre format accepté, ce qui effaçait échéance, responsable et thème.
- Usage sans dossier partagé (`js/taskmda-project.js`) : l'enregistrement d'une tâche et l'envoi d'un message étaient refusés même sans pièce jointe (« Versement indisponible »). Le dossier partagé n'est plus exigé que pour joindre un fichier.

## Mise à jour incrémentale - Décembre 2026 (Cartographie : coût du carburant et structures à proximité)

- Trajet : coût du carburant sous le total, calculé avec le prix moyen en temps réel des stations du département de départ (`data.economie.gouv.fr`), à défaut de la France. Carburant et consommation modifiables ; par défaut 6,7 L/100 km en essence et 5,9 en gazole (moyennes du parc en circulation, SDES reprises par le CCFA). Carburant seul : ni usure, ni assurance, ni péages.
- Structures à proximité : bouton dans la fiche d'une adresse. L'onglet `Structures` se limite à un rayon de 1, 2, 5, 10 ou 20 km (à vol d'oiseau), trié par distance ; les filtres et les compteurs par thématique s'y appliquent. Les départements voisins touchés par le rayon sont chargés.

## Mise à jour incrémentale - Décembre 2026 (Cartographie : plein écran)

- Bouton « Plein écran » à droite des onglets de `Cartographie` : en-tête, menu et titre de NEXUS sont masqués, la carte et le panneau occupent tout l'écran. Sortie par le même bouton ou la touche Échap ; retour automatique à l'affichage normal si la rubrique est quittée ou la session verrouillée.
- Si le navigateur refuse son plein écran, l'en-tête et le menu de NEXUS sont tout de même masqués dans la fenêtre.

## Mise à jour incrémentale - Décembre 2026 (Cartographie : trajet optimisé)

- `Base Adresse Nationale` (`js/taskmda-cartography.js`) : le bouton « + » d'un résultat, ou celui de la fiche d'une adresse, compose un trajet (départ, puis 15 destinations au plus). « Calculer le meilleur trajet » donne l'ordre de passage optimal et l'affiche sur la carte : tracé, étapes numérotées avec leur adresse, distance et durée de chaque étape, total.
- Panneau : le trajet garde toute la hauteur ; les adresses trouvées ne le remplacent que pendant une recherche (retour par « Revenir au trajet » ou dès l'ajout). Une adresse cliquée sur la carte s'ouvre dans sa fiche sans toucher au panneau.
- Options : le plus rapide ou le plus court, retour au départ. Les changer recalcule le trajet affiché.
- Retour au départ distingué de l'aller : tracé rose en pointillés, plus fin et posé sur le tracé bleu quand une rue sert deux fois, avec une légende sur la carte et la même couleur dans la liste des étapes.
- Écarts avec `recommandations_techniques_optimisation_itineraires.md` :
  - itinéraires de la Géoplateforme (IGN, service public) au lieu du serveur de démonstration d'OSRM ; ce service n'ayant pas de matrice, les coûts sont obtenus en enchaînant les liaisons (16 par appel, 15 appels au plus) ;
  - algorithme exact Held-Karp dès cette version, au lieu de tester toutes les permutations ;
  - géocodage par la Base Adresse Nationale, déjà en place, au lieu de Nominatim.
- Icône d'information à côté de la consigne : au clic, une fenêtre présente les technologies employées (Base Adresse Nationale, itinéraires IGN avec Valhalla et BD TOPO, Held-Karp, Leaflet) et les limites du calcul.
- Une destination sans accès routier depuis le départ est nommée dans le message d'erreur.
- Demi-tour possible à chaque étape (hors sens unique) : le moteur Valhalla de l'IGN remplace son moteur OSRM, qui obligeait à repartir dans le sens d'arrivée et allongeait le parcours. L'ordre retenu est désormais le meilleur ordre réel sur les 9 trajets comparés à tous les ordres possibles (écart de 0 à 1 % auparavant). Les durées affichées changent, chaque moteur ayant ses propres estimations de vitesse.
- Appels au service d'itinéraires espacés (5 par seconde au plus) pour respecter sa limite de débit.
- Limites : durées hors trafic ; 15 à 20 secondes de calcul pour 15 destinations ; trajet non enregistré ; pas de déplacement des étapes à la souris ni d'ordre imposé.

## Mise à jour incrémentale - Décembre 2026 (Cartographie : répertoire FINESS complet et recherche d'adresses)

- Établissements FINESS (`js/taskmda-cartography.js`) : l'API Recherche d'entreprises, qui ignore les établissements sans SIRET actif, est complétée par le répertoire FINESS d'Opendatasoft, déjà utilisé par l'annuaire des Référentiels.
  - Orne : les 568 établissements du répertoire sont présents, contre 384 auparavant ;
  - type et thématique tirés de la catégorie FINESS (SESSAD, SAVS, CSAPA…) plutôt que du code d'activité ; liens ViaTrajectoire ajustés en conséquence ;
  - mention « À vérifier » sur les fiches ajoutées dont le SIRET est fermé ;
  - téléphones lus dans ce même répertoire, à la place de celui d'Atlasanté (mêmes données, un service de moins à autoriser).
- Nouvelle sous-rubrique `Base Adresse Nationale` : recherche d'adresses pendant la saisie, limitée à un département ou étendue à toute la France, sur la carte de la rubrique ; un clic sur la carte donne l'adresse la plus proche. Service officiel de géocodage de la Géoplateforme (`data.geopf.fr/geocodage`), qui remplace `api-adresse.data.gouv.fr`.
- Référentiels > Annuaire > Adresses (`js/taskmda-via-annuaire.js`) : bascule vers ce même service, l'ancienne adresse pouvant être arrêtée ; paramètres et résultats inchangés.
- Géocodage des imports : la Géoplateforme est interrogée en premier, l'ancienne adresse en secours.
- Limite : le répertoire d'Opendatasoft s'arrête à mai 2026.

## Mise à jour incrémentale - Décembre 2026 (Cartographie : courriels et nouvelles structures)

- Nouvelles sources en direct (`js/taskmda-cartography.js`) :
  - Annuaire de l'éducation : courriel et site des établissements FINESS qui y figurent (IME, ITEP…), rapprochés par SIRET ;
  - data·inclusion : CCAS, structures d'insertion, médiation numérique, aide aux aidants. Une structure déjà connue (même SIRET, même nom et code postal, ou même réseau à moins de 500 m) complète la fiche existante au lieu de créer un doublon. Thématique déduite du réseau, à défaut du producteur (`RESEAUX`, `PRODUCTEURS`).
- Import (`Données…`) : fichiers Excel acceptés en plus du CSV ; nouvel usage « Compléter les fiches », qui ajoute courriel, téléphone et site par n° FINESS sans créer de structure (zéro initial supprimé par Excel rétabli). Le fichier `.json` de l'annuaire des personnes âgées (CNSA), non lisible en direct depuis un navigateur, s'importe tel quel.
- Contacts importés enregistrés dans la base chiffrée (`cartographyContacts`), inclus dans l'export JSON ; `Vider les imports` les supprime aussi.
- Fiche : le courriel est cliquable et ouvre un nouveau message dans la messagerie du poste.
- Une source complémentaire indisponible n'empêche pas l'affichage des autres et est signalée dans « Sources ».
- Limites : peu de courriels pour les établissements d'adultes handicapés (à importer depuis un fichier ViaTrajectoire) ; quelques doublons possibles quand le nom ou l'adresse diffèrent entre les sources.

## Mise à jour incrémentale - Décembre 2026 (Cartographie : téléphone des établissements FINESS)

- Fiches et export GeoJSON (`js/taskmda-cartography.js`) : le téléphone des établissements FINESS, jusqu'ici absent, est lu en direct dans le référentiel FINESS publié par Atlasanté sur data.gouv.fr (rapprochement par n° FINESS, source citée dans la fiche). Si ce service ne répond pas, les établissements s'affichent sans téléphone et la ligne « Sources » le signale.
- Courriel non repris : FINESS ne le renseigne presque jamais, et l'API de ViaTrajectoire, qui le fournit, n'accepte dans un navigateur que les appels de son propre site (CORS).
- Limite : le référentiel est mis à jour périodiquement (données de mai 2026 lors de l'intégration).

## Mise à jour incrémentale - Décembre 2026 (Cartographie : liste de résultats plus lisible)

- Panneau latéral (`taskmda-team.html`, `js/taskmda-cartography.js`, `css/taskmda-team.css`) : la place revient aux résultats, auparavant réduits à deux lignes visibles.
  - thématiques repliées par défaut sur une ligne (nombre de thématiques cochées, pastilles de couleur en légende) ; lien `Tout désélectionner` dans le panneau ouvert, qui devient `Tout sélectionner` quand rien n'est coché ;
  - sources réduites à une ligne en bas du panneau (dernier message), dépliées automatiquement en cas d'erreur et repliées une fois l'erreur levée ;
  - nombre de structures trouvées au-dessus de la liste ;
  - lignes plus espacées, noms limités à deux lignes (nom complet en infobulle), structure ouverte surlignée ; un clic sur un marqueur fait défiler la liste jusqu'à elle.
- Correctif : le détail des sources d'un département déjà chargé disparaissait quand on y revenait.
- Vérification (Chromium) : 13/13 sur le panneau, non-régression 23/23 et animation de chargement 2/2 ; données réelles de l'Orne : 6 structures visibles sans défiler sur 327 en 1500×950, les 4 résultats de « ime » visibles d'un coup ; 4 structures visibles en 1366×700 avec des noms tous longs ; rendus clair et sombre contrôlés.

## Mise à jour incrémentale - Décembre 2026 (Cartographie : animation de chargement)

- Bouton `Charger` : roue animée et libellé « Chargement… » pendant toute la durée du chargement, qu'il soit lancé par le bouton, un clic sur la carte, la liste des départements ou la fenêtre `Données…`. Le bouton est désactivé pendant ce temps, ce qui évite de le relancer par un double-clic (`js/taskmda-cartography.js`, `withLoading` ; `css/taskmda-team.css`).
- Vérification (Chromium, API simulées et ralenties) : animation présente pendant le chargement et retirée ensuite, y compris en cas d'erreur des API et de deux chargements simultanés ; non-régression de la rubrique 23/23.

## Mise à jour incrémentale - Décembre 2026 (Cartographie : fonds OpenStreetMap et épuré)

- Fond OpenStreetMap, image « 403 Access blocked » (`js/taskmda-cartography.js`) :
  - cause : `tile.openstreetmap.org` refuse les requêtes sans en-tête `Referer`, ce qui est toujours le cas d'une page ouverte par double-clic (`file://`). L'application d'origine a le même défaut ;
  - correctif : données OpenStreetMap servies par OpenFreeMap (gratuit, sans clé, usage professionnel autorisé), libellés en français. Tuiles vectorielles affichées par MapLibre (`vendor/maplibre-gl.js`, `vendor/maplibre-gl.css`, `vendor/leaflet-maplibre-gl.js`) ;
  - version 5 de MapLibre et non 6 : la 6 n'existe qu'en modules ES, bloqués par les navigateurs en `file://` ;
  - OpenStreetMap France écarté : ses conditions excluent les applications à mot de passe et les intranets ;
  - sans WebGL (poste verrouillé), ce fond n'est pas proposé.
- Fond épuré, blanc une fois zoomé :
  - cause : seuls les contours des départements étaient dessinés, donc rien à l'échelle d'une commune ;
  - correctif : calques IGN transparents sans routes (cours d'eau, bâti, noms de lieux) à partir du zoom 8. Hors connexion, seuls les contours restent visibles.
- Axes routiers superposés : plus vides au zoom maximal (19), le calque IGN s'arrêtant au niveau 18.
- Vérification :
  - blocage reproduit : sans `Referer`, OSM renvoie l'image « 403 » à un navigateur normal ;
  - Chromium en `file://`, services réels : OSM (affichage, crédit, retour au fond IGN, redimensionnement rubrique masquée, aucun appel à `openstreetmap.org`), fond épuré et OSM contrôlés sur captures aux échelles département et rue, superposition des deux fonds exacte, absence de WebGL ;
  - non-régression de la rubrique : 23/23.

## Mise à jour incrémentale - Décembre 2026 (Rubrique « Cartographie »)

- Intégration native de l'application autonome `carto-structures-mda-main/cartographie-mda.html` (sans iframe ni extension) :
  - module `js/taskmda-cartography.js` (`TaskMDACartography.createModule`) : carte, sélection de départements, API publiques, filtres, recherche, fiche, import CSV, export GeoJSON. Référentiels (`CFG`, `THEMES`, `PIVOT`, `FINESS_CAT`, `NAF`, colonnes CSV, départements) identiques à l'original ;
  - bibliothèques et contours extraits de l'original dans `vendor/` : `leaflet.js`, `leaflet.markercluster.js`, `leaflet.css`, `departements-france.js` ;
  - `taskmda-team.html` : entrée `nav-cartography`, section `global-cartography-section`, modales `modal-carto-data` et `modal-carto-mapping`, ligne dans l'aide ; `css/taskmda-team.css` : styles `carto-*` sur les variables du thème (clair, sombre, mobile) ;
  - navigation, options de vues, préréglages et largeur : `js/taskmda-team.js`, `js/taskmda-shell.js`, `js/taskmda-admin-ui.js`.
- Options de vues enregistrées avant l'ajout : une rubrique absente de l'état d'épinglage est masquée de la barre latérale par `ensureViewSectionIntegrity`. `Cartographie` fait exception (visible et en pleine largeur par défaut) ; un choix explicite de l'Admin est respecté.
- Différences avec l'application autonome :
  - structures importées enregistrées dans `appSettings` (clé `cartographyImports`), donc chiffrées et incluses dans l'export JSON, au lieu du `localStorage` en clair. Reprise unique des imports existants (`cartoMDA.imports`, laissés en place pour l'ancienne application) ;
  - correctif : dans l'original, un deuxième import CSV dans la même session s'affichait sans être enregistré (référence circulaire aux marqueurs, erreur ignorée), et était perdu à la fermeture. Un échec d'enregistrement est désormais signalé ;
  - confirmation avant de vider les imports ; liens des fiches limités à http(s).
- Constats non modifiés :
  - `État du SI` est masqué de la barre latérale avec les options enregistrées dans la sauvegarde du 22/12/2026, pour la même raison d'épinglage. À épingler dans `Référentiels > Options de vues` ;
  - le modèle `modele-import.csv` cité par le README de l'application autonome est absent de son dossier.
- Vérification :
  - `node --check` OK sur les 4 fichiers JS et les 3 fichiers `vendor/` ; constantes comparées à l'original : identiques ;
  - Chromium, application réelle en `file://`, profils neufs : 46/46.
    - API réelles, Orne : 10/10 (747 guichets, 349 établissements, recherche sans accent, fiche, pointeur, tuiles, Échap) ; rendus clair, sombre et mobile contrôlés ;
    - API simulées : 23/23 (reprise des anciens imports, filtres, injection HTML et lien `javascript:` neutralisés, Ctrl + clic, colonnes reconnues, géocodage, export, chiffrement en base, persistance de deux imports, vidage durable, redimensionnement rubrique masquée) ;
    - options de vues : 13/13 (options réelles de la sauvegarde, détachement et largeur respectés, une seule section affichée dans 9 rubriques) ;
  - défaut du deuxième import reproduit dans l'application d'origine (2 affichées, 1 enregistrée) ;
  - non testé : dépôt d'un fichier par glisser-déposer (l'import a été testé par le sélecteur de fichier), Firefox, proxy d'entreprise.

## Mise à jour incrémentale - Décembre 2026 (Workflow : traduction des codes affichés ; postes par défaut en double)

- Postes par défaut en double (`js/taskmda-workflow.js`, `loadCollections`) :
  - cause : quand la liste des postes est vide, les 8 postes par défaut sont créés avec un identifiant aléatoire. Deux chargements simultanés à l'ouverture du Workflow les créaient deux fois (16 postes, constaté aussi dans la sauvegarde du 22/12/2026). Les postes étant partagés via le dossier commun, chaque poste de travail démarrant avec une liste vide ajoutait aussi les siens ;
  - correctif : identifiant dérivé du nom (`wf-job-title-default-<nom normalisé>`). Une création répétée réécrit la même ligne, et tous les postes de travail produisent les mêmes identifiants ;
  - nettoyage automatique des doublons déjà enregistrés (`removeDuplicateDefaultJobTitles`, à chaque chargement du Workflow, sans effet s'il n'y a pas de doublon) :
    - seuls les postes créés automatiquement (`metadata.source = 'default_seed'`) sont concernés ; un poste saisi à la main n'est jamais supprimé, même s'il porte le même nom ;
    - par nom, le poste de plus petit identifiant est gardé. Ce choix ne dépend que des identifiants : chaque poste de travail garde le même, et aucun ne peut supprimer celui qu'un autre garde, même avant la synchronisation complète ;
    - les agents rattachés à un doublon sont rattachés au poste gardé, puis les doublons sont supprimés. Modifications et suppressions sont partagées via le dossier commun ;
    - trace dans le Journal (« Doublons de postes supprimes », avec le nombre de postes supprimés et d'agents rattachés) ;
    - exécutions l'une après l'autre, sur une lecture fraîche de la base : deux chargements simultanés ne refont pas le nettoyage (constaté en test avant ce garde-fou : deux exécutions, deux traces).
- Traduction des codes affichés (`js/taskmda-workflow.js`) :
  - table unique `CODE_LABELS` et fonction `codeLabel` : statuts de processus, de modèles et de plans de contingence, priorités et criticités, validation des tâches, statuts d'actions, d'activations et résultats d'exercices de contingence, niveaux, statuts et décisions de revue des habilitations. Les données gardent les codes ; un code inconnu s'affiche tel quel ;
  - appliquée aux cartes (Processus, Modèles, Tâches, Kanban, Contingence, colonne Processus de l'Organisation), aux tableaux de Gouvernance et de Contingence, aux répartitions « Par criticité » et « Par statut », et aux exports PDF/HTML (fiche processus, rapports, plan de contingence). Exports CSV et JSON inchangés (codes) ;
  - cartes de contingence : « Owner » et « Backup » deviennent « Responsable » et « Suppléant », « Revue ok » devient « Revue a jour » ; l'initiateur d'une activation s'affiche par son nom ;
  - fiches : Statut et Criticité (processus, plan de contingence), Statut (modèle) et Priorité (tâche) passent d'une saisie libre à une liste (`fieldHtml` type `select-code`). Une valeur hors liste déjà enregistrée reste proposée et sélectionnée, pour ne pas être remplacée. Les listes Statut et Validation des tâches (fiche et création) et les listes d'ajout (habilitations, actions, exercices) affichent les libellés ;
  - Journal : libellé de l'action (`AUDIT_ACTION_LABELS`, 63 codes) et du type d'élément, nom de l'élément concerné, auteur par son nom (« Systeme », « Utilisateur inconnu » à défaut), message des notifications, changement de statut ; plus d'identifiant technique ni de JSON. La recherche porte sur le texte affiché.
- Hors périmètre, signalé : les libellés suivent le style sans accents du fichier (à reprendre dans un chantier dédié aux accents) ; les rôles et postes du jeu d'exemple restent en anglais (« Medical reviewer »), ce sont des données ; « Type » d'étape et « Type de flux » restent en saisie libre ; l'historique des fiches (« Historique ») affiche encore les actions et auteurs bruts ; la création d'un plan de contingence ne propose ni « Pret » ni « Critique ».
- Vérification :
  - `node --check` OK ;
  - postes, test Chrome sur profil neuf : 3 échecs avant correctif (16 postes à l'ouverture, 16 avec le jeu d'exemple, aucun identifiant commun entre deux postes neufs) ; 3/3 après ;
  - nettoyage, test Chrome sur une copie de la sauvegarde du 22/12/2026 (16 postes en double), complétée d'un agent rattaché à un doublon et d'un poste saisi à la main de même nom : 6 échecs avant ; 8/8 après (9 postes restants, poste manuel conservé, doublon supprimé, poste de plus petit identifiant gardé, agent rattaché au poste gardé, trace unique dans le Journal, rien de plus au rechargement). Copie de test supprimée après usage ;
  - traduction, test Chrome sur profil neuf avec jeu d'exemple et un plan de contingence (codes bruts recherchés dans les 17 vues, fiches processus, tâche et plan, Journal) : 16 échecs avant ; 27/27 après, dont l'enregistrement d'un statut choisi dans la liste ;
  - `codeOptionsHtml` et `codeLabel` extraites du fichier et testées sous Node : 6/6 (valeur libre ancienne conservée et sélectionnée, sélection unique, code inconnu, échappement).

## Mise à jour incrémentale - Décembre 2026 (Ressources : itérations PBKDF2 à l'import, déverrouillage unique)

Audit de l'effet des 600 000 itérations PBKDF2 sur les ressources : aucune saturation en usage normal. Une dérivation coûte environ 160 ms d'un cœur et une mémoire constante (< 1 Mo), et ne tourne qu'après une action manuelle ; la sauvegarde automatique vers le dossier partagé réutilise la clé de session. Deux cas limites corrigés (`js/taskmda-crypto.js`) :

- Import d'une sauvegarde chiffrée (`decryptWithPassword`) :
  - cause : le nombre d'itérations était lu dans le fichier sans plafond. Un fichier modifié pouvait demander jusqu'à ~4,3 milliards d'itérations, soit environ 24 min d'un cœur à 100 % (mesuré : 60 millions = 21,8 s), sans indicateur ni annulation possible ;
  - correctif : un nombre d'itérations non entier, ou hors de la plage 100 000 – 1 000 000, est refusé avant toute dérivation (message « Mot de passe incorrect ou sauvegarde endommagée », base intacte). Les exports produits (600 000) et les fichiers sans champ `iterations` restent acceptés.
- Écran de verrouillage (`submitPassword`) :
  - cause : chaque clic lançait une nouvelle série de dérivations (7 sur mauvais mot de passe : 600 000 + anciennes valeurs). 5 clics produisaient 35 dérivations en parallèle. Sur un compte à migrer, deux soumissions simultanées pouvaient aussi lancer deux migrations de clé ;
  - correctif : une seule soumission à la fois. Les clics suivants sont ignorés et le bouton `lockBtn` est désactivé pendant le calcul. Pas de style visuel dédié à l'état désactivé (absent du CSS).
- Constat non modifié : au changement de clé (profil, récupération, migration), la nouvelle clé est enregistrée avant le rechiffrement d'IndexedDB. Si le rechiffrement échoue (quota, onglet fermé), les lignes restent chiffrées avec l'ancienne clé, qui n'est plus conservée.
- Vérification :
  - `node --check` OK ;
  - test isolé sur le vrai module (faux DOM, compteur de dérivations) : 9 échecs avant correctif ; 14/14 OK après (aller-retour 600 000, mauvais mot de passe, ancien format sans itérations, 6 fichiers piégés refusés sans dérivation, 5 clics = 7 dérivations, bouton désactivé puis réactivé, erreur affichée, bon mot de passe ensuite avec un seul appel de succès).

## Mise à jour incrémentale - Décembre 2026 (Gestionnaires en ligne sûrs ; partage des thématiques entre postes)

- Gestionnaires en ligne (`onclick`, `onchange`…), sécurité et bon fonctionnement :
  - cause : les arguments étaient écrits `'${escapeHtml(x)}'` ou `'${x}'`. L'échappement HTML ne protège pas un littéral JavaScript dans un attribut (`&#39;` est décodé avant l'exécution du JS). Un identifiant ou un libellé contenant une apostrophe pouvait exécuter du code, et rendait au minimum le bouton inopérant : une note ou une thématique « l'équipe » ne pouvait pas être ouverte ou supprimée ;
  - correctif : `TaskMDACoreUtils.jsArg(valeur)` = `escapeHtml(JSON.stringify(valeur))`, un littéral entre guillemets doubles dont le JS reçoit la valeur exacte. Les **204 arguments** des gestionnaires en ligne sont convertis dans 8 fichiers (`taskmda-team.js`, `taskmda-global.js`, `taskmda-project.js`, `taskmda-global-notes-card-builder.js`, `taskmda-global-notes-renderer.js`, `taskmda-hierarchy.js`, `taskmda-project-members-domain.js`, `taskmda-social.js`), ainsi que les 4 constructeurs de code de clic de `taskmda-team.js` (cartes projet et tâche, tâches du calendrier) ;
  - les arguments déjà échappés en amont utilisent la valeur brute, pour éviter le double échappement (notes de projet, identifiants de messages, membre de projet) ; déclarations devenues sans usage retirées (`safeMsgId`, `safeMessageId`) ;
  - choix de conception : échappement adapté au contexte plutôt que réécriture des 232 interpolations en attributs `data-*` avec délégation. Même sécurité, remplacement mécanique et vérifiable ;
  - conséquence : la validation des identifiants reçus du dossier partagé accepte désormais l'apostrophe (fréquente dans les clés de thématiques). Restent refusés : `"` `` ` `` `\` `<` `>` et les caractères de contrôle.
- Thématiques partagées entre postes (`globalThemes`, auparavant locales à chaque poste) :
  - même canal que le Workflow et les versions (type `global_theme`, clé `themeKey`) : création (Référentiels, projets, tâches), renommage et suppression diffusés ; réception avec rafraîchissement du catalogue ;
  - envoi unique des thématiques existantes au démarrage de la synchronisation (`shareExistingThemesOnce`, au moyen de `shareExistingRowsOnce`, désormais partagé avec l'envoi des versions de l'État du SI) ;
  - clés identiques d'un poste à l'autre (nom normalisé) : la même thématique saisie sur deux postes est fusionnée ;
  - renommage et suppression réservés à l'Admin application (boutons masqués et contrôle dans `editGlobalTheme` / `deleteGlobalTheme`). Une suppression s'applique désormais à tous les postes ; la création reste ouverte à tous.
- Vérification :
  - `node --check` OK sur les 9 fichiers modifiés ; inventaire automatique : 0 argument entre apostrophes restant ; les interpolations restantes sont des `jsArg(...)`, des nombres de pagination, des noms de fonctions constants ou les constructeurs sécurisés ; aucun gestionnaire construit par concaténation ;
  - test Chrome sur le vrai module des cartes de notes et sur `jsArg` : injection exécutée et identifiants altérés avant correctif ; 14/14 après (apostrophe, guillemet, antislash, libellé mixte : aucune exécution, identifiant reçu intact à l'ouverture et à la suppression) ;
  - test isolé du partage des thématiques sur les vraies fonctions : 5 échecs avant ; 5/5 après (diffusion avec apostrophe, suppression diffusée par l'Admin et refusée sans droit, envoi unique, réception et suppression, boutons réservés) ;
  - non-régression OK (19 suites ; tests antérieurs adaptés à l'apostrophe désormais acceptée et aux nouvelles dépendances).

## Mise à jour incrémentale - Décembre 2026 (Revue, points 6 à 8 : synchronisation, restauration atomique, paramètres crypto)

- Point 6, synchronisation des projets (`js/taskmda-team.js`) :
  - `readEventsFromSharedFolder` : en polling, un événement déjà traité est ignoré **avant lecture** quand son identifiant figure dans le nom de fichier (`<horodatage>_<eventId>.json`, `parseSharedEventFileId`), sinon **avant déchiffrement** (identifiant en clair dans l'enveloppe). Auparavant, chaque fichier de chaque projet était relu et déchiffré toutes les 5 s ;
  - la découverte initiale (`onlyNew = false`) lit toujours tout ;
  - `startPolling` : un passage n'est pas relancé tant que le précédent n'est pas terminé (`pollTickRunning`), ce qui évite le double traitement d'un même événement sur dossier réseau lent ; une erreur de passage est journalisée sans bloquer les suivants.
- Point 7, restauration atomique (`replaceStoresAtomically`) :
  - restauration d'instantané (changement de mot de passe, récupération, migration de clé) et import JSON : toutes les lignes sont chiffrées d'abord, puis vidage et écriture sont validés dans **une seule transaction IndexedDB** sur tous les stores ;
  - une erreur (ligne invalide, quota, interruption) laisse la base intacte. Auparavant, les stores étaient vidés puis réécrits ligne par ligne, et une erreur en cours de route perdait les données ;
  - `putEncrypted` et la restauration partagent `encryptRowForStore` (chiffrement et champs d'index en clair des stores `events` et `snapshots`).
- Point 8, paramètres crypto de session (`js/taskmda-crypto.js`) :
  - PBKDF2-SHA256 à **600 000** itérations (au lieu de 310 000). Les comptes existants sont migrés au déverrouillage par le mécanisme de rechiffrement existant ; 310 000 est ajouté aux valeurs anciennes reconnues ;
  - nouveau mot de passe (création, changement depuis le profil, récupération) : **8 caractères minimum** (au lieu de 4). Un mot de passe existant plus court reste accepté au déverrouillage ;
  - `commitNewKey` : à la création, au changement et à la migration, les données chiffrées avec la nouvelle clé sont écrites **avant** le sel. Un échec d'écriture (quota) laisse sel, données et clé de session inchangés ; auparavant, sel et données pouvaient se désynchroniser ;
  - `clearAll` efface aussi la clé de récupération.
- Non modifié : la dérivation des clés de projet par passphrase (100 000 itérations, sel = identifiant du projet). La changer modifierait la clé de tous les membres et casserait le partage sans protocole de migration commun.
- Vérification :
  - `node --check` OK ;
  - tests isolés sur les vraies fonctions, échecs reproduits avant correctif :
    - points 6 et 7 : 7/7 (fichier connu non lu, enveloppe connue non déchiffrée, découverte complète, un seul passage à la fois, reprise après erreur, transaction unique, base intacte sur échec de chiffrement et d'écriture, import) ;
    - point 8 : 6/6 (création à 8 caractères et 600 000 itérations, compte court existant déverrouillé et migré sans perte, changement refusé sous 8 caractères, échec d'écriture sans désynchronisation, nettoyage de la clé de récupération, contrôles du profil) ;
  - atomicité vérifiée sur la **vraie IndexedDB** (Chrome, `vendor/idb.umd.js`, page servie en HTTP local) : 3/3 ;
  - fenêtre de mot de passe de l'export, reprise en HTTP local : 8/8. L'échec précédent venait de l'origine `file://` du test, pas du code ;
  - non-régression OK (17 suites ; anciens tests mis à jour : 600 000 itérations, mots de passe de 8 caractères, nouvelles dépendances extraites).

## Mise à jour incrémentale - Décembre 2026 (Sécurité : export chiffré, super-admin par compte, événements en clair refusés)

Décisions (voir `DECISIONS_SECURITE.md`) : tout membre connecté au dossier partagé peut y écrire ; point 4 = option B (export chiffré) ; point 5 = correctifs 1 à 3, sans signatures pour l'instant.

- Point 4, export JSON chiffré (`js/taskmda-crypto.js`, `js/taskmda-team.js`) :
  - `TaskMDACrypto.encryptWithPassword` / `decryptWithPassword` : PBKDF2-SHA256 (sel aléatoire, 600 000 itérations), puis AES-256-GCM ;
  - `exportUserDataJson` : mot de passe d'export saisi deux fois (fenêtre `askBackupPassword`, saisie masquée, 8 caractères minimum, avertissement « irrécupérable sans ce mot de passe »). Fichier `taskmda_user_backup_<date>.enc.json`, dont seuls le type, la version et la date sont lisibles ; annulation = aucun fichier ;
  - `importUserDataJsonFromFile` : format chiffré détecté, mot de passe demandé, déchiffrement **avant** tout vidage de la base. Mauvais mot de passe : erreur et base intacte ; annulation : rien n'est modifié. Les anciens exports en clair restent importables.
- Point 5, correctif 1, événements en clair dans un projet chiffré (`readEventsFromSharedFolder`) :
  - un événement en JSON clair est désormais **ignoré** dans un projet qui a une clé partagée (avertissement unique par fichier). Auparavant, tout membre pouvait y injecter un événement non chiffré ;
  - un ancien événement en clair déjà accepté par ce poste (présent dans `processedEvents`) est ré-écrit chiffré dans le dossier partagé, puis le fichier en clair est retiré (`migrateLegacyPlainEventFile`). Les autres postes le lisent ensuite chiffré : pas de perte d'historique ;
  - projets sans clé partagée : inchangés.
- Point 5, correctif 2, super-admin par compte (`js/taskmda-team.js`, `js/taskmda-admin-ui.js`, `taskmda-team.html`) :
  - `isSuperAdmin` ne reconnaît plus que le compte désigné (`appBranding.superAdminUserId`). Se renommer ne donne plus aucun droit ;
  - migration unique au chargement (`bindLegacySuperAdminIfEligible`) : le compte qui porte le nom de super-admin configuré **et** qui est l'Admin application est désigné automatiquement ; sinon, aucun super-admin tant que l'Admin application n'en a pas désigné un ;
  - Référentiels › Identité application : sélection d'un utilisateur (`app-super-admin-user-select`) à la place de la saisie d'un nom. L'action `saveSuperAdminNameFromSettings` devient `saveSuperAdminFromSettings` (désignation par identifiant, nom conservé pour l'affichage).
- Point 5, correctif 3 : modèle de confiance documenté dans le README (section Sécurité), ainsi que les sauvegardes chiffrées.
- Constat préexistant, non modifié : sur un poste sans configuration, le premier utilisateur devient Admin application.
- Vérification :
  - `node --check` OK sur les fichiers modifiés ;
  - tests isolés sur les vraies fonctions, échecs reproduits avant correctif :
    - export : 7/7 (aller-retour, mauvais mot de passe, 600 000 itérations, aucune donnée, clé, passphrase ni identifiant en clair, annulation, import chiffré, base intacte sur erreur ou annulation, ancien format) ;
    - événements en clair : 3/3 (refus avec avertissement unique, re-chiffrement et retrait du fichier clair, projet sans clé inchangé) ;
    - super-admin : 5/5 (par compte, renommage sans effet, aucune désignation, migration unique et conditions de refus, configuration et interface) ;
  - fenêtre de mot de passe testée dans Chrome headless sur la vraie fonction : 8/8 lors d'une première exécution. Les exécutions suivantes n'ont plus reçu l'événement `close` de `<dialog>`, y compris sur une page minimale de référence : défaut de l'environnement de test. À revérifier manuellement ;
  - non-régression OK (15 suites).

## Mise à jour incrémentale - Décembre 2026 (Tâches Workflow : créer la tâche datée correspondante)

Décision : garder deux natures de tâches (activité de processus Workflow, sans échéance ; tâche datée), reliées.

- Fiche d'une tâche Workflow (`js/taskmda-workflow.js`) : bouton « Creer la tache datee » (profils autorisés à modifier le Workflow), via l'API du module (`openDatedTaskForWorkflowTask`).
- `js/taskmda-team.js` :
  - le bouton ouvre « Nouvelle tâche hors projet » préremplie avec le titre et le logiciel lié, s'il y en a un ; l'échéance est saisie dans la fenêtre habituelle ;
  - à l'enregistrement, la tâche créée est ajoutée aux « Taches globales liees » de la tâche Workflow (`onStandaloneTaskCreated`) et diffusée au dossier partagé ;
  - le lien en attente est consommé une seule fois, et oublié si la fenêtre est fermée sans enregistrer (`clearPendingWorkflowTaskLink`). Une tâche hors projet créée ensuite n'est donc jamais reliée par erreur.
- `js/taskmda-task-lifecycle-domain.js` : deux crochets optionnels, `onStandaloneTaskCreated` (création uniquement, pas la modification) et `clearPendingWorkflowTaskLink` (fermeture de la fenêtre). Comportement inchangé sans eux.
- Vérification :
  - `node --check` OK sur les 3 fichiers ;
  - test isolé sur les vraies fonctions et contrôle statique : 4 échecs avant ; 4/4 OK après (liaison unique, oubli à la fermeture, crochets à la création et à la fermeture, bouton réservé et lien posé après l'ouverture de la fenêtre) ;
  - non-régression OK (12 suites).

## Mise à jour incrémentale - Décembre 2026 (Postes : le profil rattache la fiche agent au référentiel des postes)

- Profil utilisateur (`taskmda-team.html`, `js/taskmda-team.js`) : le champ « Rôle dans Workflow (agent) » propose les postes actifs du référentiel Workflow (`workflow-job-title-options`, rempli à l'ouverture par `refreshProfileJobTitleSuggestions`) ; la saisie libre reste possible.
- `upsertWorkflowAgentFromCurrentUserProfile` : si le rôle correspond à un poste actif du référentiel (casse et accents ignorés, `findReferentialJobTitle`), la fiche agent est rattachée à ce poste (`titleRefId`), à la création comme à la mise à jour, et le rattachement manquant d'un rôle inchangé est complété. Sinon, seule la saisie libre (`title`) est mise à jour, et un rattachement choisi par un administrateur n'est jamais effacé. Un poste inactif n'est pas retenu.
- Conversion des groupes métier : le pseudonyme des agents créés utilise `buildUniqueWorkflowAgentHandle`, comme le reste de l'application, à la place d'une logique dupliquée.
- Vérification :
  - `node --check js/taskmda-team.js` OK ;
  - test isolé sur la vraie fonction `upsertWorkflowAgentFromCurrentUserProfile` et contrôle statique : 4 échecs avant ; 6/6 OK après (poste reconnu rattaché, saisie libre sans perte de rattachement, poste inactif ignoré, rattachement complété, création rattachée, suggestions et générateur de pseudonyme) ;
  - non-régression OK (11 suites).

## Mise à jour incrémentale - Décembre 2026 (Logiciels phase 2 et partage des versions de l'État du SI)

- Renommage d'une fiche logiciel sans perte de rattachement (`js/taskmda-workflow.js`, `js/taskmda-team.js`) :
  - l'ancien nom est conservé en alias (`metadata.aliases`, `nextSoftwareAliases`). Revenir à un ancien nom le retire des alias ; un simple changement de casse ou d'accent n'en crée pas ;
  - versions et tâches saisies sous un ancien nom restent rattachées à la fiche : dans le Workflow (`getMatchedSoftwareVersionEntries`), dans l'État du SI (`buildSiOverviewModel` ; le nom courant d'une autre fiche reste prioritaire) et pour la création automatique de fiche (pas de fiche fantôme pour un ancien nom) ;
  - choix de conception : alias plutôt qu'un identifiant sur chaque version et chaque tâche. Le résultat est le même pour l'utilisateur, sans migration ni réécriture des événements des tâches projet, et vaut sur tous les postes puisque la fiche est partagée.
- Fiche agent : nouveau champ « Logiciels utilises », choisi dans le référentiel (`softwareIds`). L'ancien champ texte devient « Autres outils (csv) », contenu conservé.
- Suppression d'une fiche logiciel ayant des versions : confirmation indiquant que les versions restent dans l'État du SI et que la fiche sera recréée à la prochaine version enregistrée sous ce nom.
- Partage des versions de l'État du SI entre postes (auparavant locales à chaque poste) :
  - même canal que le Workflow (type `software_version`), via `putWorkflowRowAndShare` (clé propre au store : `softwareId`) et `removeWorkflowRowAndShare`, appliqué aux 3 écritures de versions (saisie, documents de version, suppression) ;
  - réception par `syncWorkflowFromSharedFolder`, rendue générique sur la clé (`WORKFLOW_SHARED_ID_FIELDS`) : la version la plus récente gagne, les suppressions sont appliquées, le catalogue et l'État du SI (s'il est affiché) sont rafraîchis ;
  - envoi unique des versions déjà saisies (`shareExistingSoftwareVersionsOnce`), une fois par poste, par un profil autorisé, à l'ouverture de l'État du SI ou du Workflow, si un dossier partagé est connecté ;
  - extraction de `removeWorkflowRowAndShare` (chemin de suppression du module Workflow, comportement inchangé).
- Limite : deux postes ayant saisi la même version avant le partage l'afficheront deux fois (identifiants différents) ; suppression manuelle du doublon.
- Vérification :
  - `node --check` OK sur `js/taskmda-team.js` et `js/taskmda-workflow.js` ;
  - test isolé sur les vraies fonctions extraites : 7 échecs avant implémentation ; 8/8 OK après. Couvre : alias au renommage, rapprochement par alias (Workflow et État du SI, priorité au nom courant), pas de fiche fantôme, diffusion de l'écriture et de la suppression, réception (clé `softwareId`, plus récent gagne, suppression), envoi unique conditionné au dossier et aux droits, champ « Logiciels utilises », confirmation de suppression ;
  - non-régression OK (10 suites ; deux tests antérieurs complétés des nouvelles dépendances extraites).

## Mise à jour incrémentale - Décembre 2026 (Groupes : Workflow › Structure seule référence ; conversion des groupes métier locaux)

Décisions appliquées : conversion des groupes métier en groupes Workflow, retrait de leur gestion dans Référentiels, fin de leur création automatique.

- Conversion (`js/taskmda-team.js`, `convertLocalGroupsToWorkflow`) :
  - action explicite dans Référentiels › Groupes globaux (`Convertir` par groupe, `Convertir tous les groupes locaux`), réservée aux Admins application, super-admin et managers Workflow ;
  - un groupe Workflow de même nom (casse et accents ignorés) est complété plutôt que dupliqué ; rattachement à un service et membres existants conservés ;
  - chaque compte membre devient l'agent relié à son compte, créé au besoin (nom de l'annuaire, `handle` unique, `metadata.userId`). L'appartenance est écrite des deux côtés ;
  - identifiants déterministes (`wf-group-local-…`, `wf-agent-user-…`) : deux postes qui convertissent le même groupe produisent les mêmes entités ;
  - les liens « Groupes referentiel » des tâches et procédures Workflow sont reportés sur le groupe converti (`group:<id>`) ;
  - écritures par le chemin partagé du Workflow ; le groupe local est supprimé ensuite.
- Référentiels › Groupes globaux : la création et l'édition des membres sont retirées. La carte présente le renvoi vers Workflow › Structure, les groupes locaux restants (« local, non converti ») avec `Convertir` et `Supprimer`. Boutons par attributs `data-*` : une clé locale issue d'un nom avec apostrophe cassait les anciens `onclick`.
- Création de projet : retrait du formulaire « Créer un groupe global à la volée ». Le sélecteur de groupes propose les unités Workflow et les groupes locaux restants.
- Fin de la création automatique d'un groupe métier :
  - à l'enregistrement d'un groupe de projet (`js/taskmda-project-members-domain.js`) ;
  - à l'ouverture d'un projet (`syncProjectTaxonomyToGlobal` ne reporte plus que les thématiques).
- Workflow (`js/taskmda-workflow.js`) : « Groupes referentiel » (tâches, procédures) propose les unités Workflow (`listGroupReferentialRows`), puis les groupes locaux restants ; noms des liens affichés de même.
- Code retiré, devenu sans usage :
  - dans `js/taskmda-team.js` : `createGlobalGroupFromSettings`, `editGlobalGroup`, `saveGlobalGroupMembers`, `upsertGlobalGroup`, `createGlobalGroupFromProjectCreateModal`, `renderGlobalGroupMembersInputOptions`, `bindGlobalGroupMemberSearchInputs`, `bindGlobalGroupMemberSelectsToggle`, `bindMultiSelectToggle`, `filterUserSelectOptions`, `getGlobalGroupMembersSelectId`, `readSelectedUserIdsFromSelect`, `toDomSafeKey`, expositions `window.*` associées ;
  - les liaisons correspondantes dans `js/taskmda-admin-ui.js`, `js/taskmda-project.js` et `js/taskmda-action-ui-harmonizer.js` ;
  - les champs HTML correspondants.
- Vérification :
  - `node --check` OK sur les 6 fichiers JS modifiés ; retrait vérifié par diff (suppressions uniquement, blocs complets) ;
  - test isolé sur les vraies fonctions (`convertLocalGroupsToWorkflow`, `listGroupReferentialRows`) et contrôle statique : 6 échecs avant ; 6/6 OK après. Couvre : création et fusion par nom, agents créés, appartenance des deux côtés, liens remappés, suppression des groupes locaux, conversion ciblée, identifiants identiques sur deux postes, refus sans droit, unités proposées, absence de tout reste du code retiré ;
  - non-régression OK (9 suites).

## Mise à jour incrémentale - Décembre 2026 (Groupes : unités Workflow comme groupes communs ; appartenance agent ↔ groupe cohérente)

- Catalogue commun des groupes (`js/taskmda-team.js`, `groupCatalog`, construit par `refreshGlobalTaxonomyCache`) : unités Workflow (communautés, services, groupes) **puis** groupes métier locaux existants (conservés, marqués `source: 'local'`) :
  - `buildWorkflowUnitGroups` : une entrée par unité, nommée « Communauté · … », « Service · … », « Groupe · … » ;
  - membres = comptes reliés aux agents de l'unité ou d'une unité qu'elle contient, selon la règle de la diffusion ciblée du fil (`getWorkflowAgentsForIdentity`, puis `computeFeedMemberUnitKeys`) : lien `metadata.userId` ou `handle`, appartenance par `groupIds` ou `memberAgentIds`, remontée groupe → service → communauté.
- Utilisent désormais ce catalogue : groupe d'une tâche projet (sélecteur et ajout des membres), canaux de groupe de la messagerie (liste, ouverture, nom du canal), préréglages des groupes projet (retrouvés aussi par nom).
  - Les conversations existantes sont conservées : leur identifiant dépend de l'ensemble des membres, pas de la clé du groupe.
- Inchangés, toujours sur les groupes métier locaux : gestion dans Référentiels (ajout, modification, membres, suppression) et recherche globale, pour qu'une action de gestion n'agisse jamais sur une unité Workflow.
- Appartenance agent ↔ groupe (`js/taskmda-workflow.js`) : enregistrée des deux côtés (`agent.groupIds`, `group.memberAgentIds`), jusqu'ici sans lien entre les deux.
  - Affichage en union sur les deux fiches (`getGroupMembersUnion`, `getAgentGroupsUnion`).
  - Synchronisation des deux côtés à chaque enregistrement (`syncGroupMembership`) : seuls les agents ou groupes réellement modifiés sont écrits.
  - Sans l'union à l'affichage, enregistrer un groupe dont la liste était incomplète aurait retiré des agents de leur groupe.
- Reste à décider (voir `CONNEXIONS_RUBRIQUES.md`) : conversion des groupes métier locaux en groupes Workflow, retrait de leur gestion dans Référentiels, arrêt de leur création automatique à chaque groupe de projet.
- Vérification :
  - `node --check` OK sur `js/taskmda-team.js` et `js/taskmda-workflow.js` ;
  - test isolé sur les vraies fonctions extraites (`buildWorkflowUnitGroups`, `resolveTaskSelectedGroupContext`, `getGroupMembersUnion`, `getAgentGroupsUnion`, `syncGroupMembership`) : 7 échecs avant implémentation ; 7/7 OK après. Couvre : unités et noms, membres par rattachement et remontée hiérarchique, agent sans compte, rattachement par `handle`, résolution d'un groupe de tâche, bascule des consommateurs (contrôle statique), union, synchronisation groupe → agents et agent → groupes, écritures limitées aux éléments modifiés ;
  - non-régression OK (crypto, câblage, identifiants partagés, logiciels, analyse inerte, procédures, sélecteurs).

## Mise à jour incrémentale - Décembre 2026 (Workflow : liens par sélection au lieu d'identifiants ; correctif des plans de contingence)

- Workflow, fiches de détail (`js/taskmda-workflow.js`) : les 21 champs de liaison saisis en « csv ids », « csv keys » ou « (id) » deviennent des sélections parmi les éléments existants :
  - sélection multiple (cases à cocher) : services liés, membres d'un groupe, logiciels liés (étape, tâche, procédure), prérequis et dépendants (la tâche elle-même exclue), tâches globales, documents globaux, thèmes et groupes du référentiel, tâches workflow liées (procédure, plan de contingence), documents liés (plan) ;
  - sélection simple : compte local d'un agent (utilisateurs et annuaire), tâche workflow liée d'une étape, logiciel lié d'un plan de contingence ;
  - un lien vers un élément introuvable (supprimé, ou pas encore synchronisé depuis un autre poste) reste affiché (« Element introuvable (id) ») et sélectionné : enregistrer la fiche ne retire jamais un lien en silence ;
  - filtre de recherche au-dessus des listes de plus de 8 éléments ;
  - cases désactivées en lecture seule, enregistrées automatiquement à chaque changement en modification (auparavant uniquement via « Enregistrer » ; s'applique aussi aux cases existantes de la fiche agent) ;
  - format enregistré inchangé (listes d'identifiants), donc aucune migration. Seul l'ordre des identifiants suit désormais l'ordre d'affichage ; ces liens sont des ensembles.
- Workflow, fenêtres de création : les 7 champs « csv ids » (services liés, membres, logiciels liés de l'étape et de la procédure, prérequis, dépendants, tâches liées de la procédure) deviennent des listes à sélection multiple (`multiSelectHtml`, relue en CSV par `readMultiSelectCsv` : code de création inchangé).
- Nouveaux types de champ dans `fieldHtml` : `select-options` (sélection simple sur une liste fournie) ; filtre dans `multi-checkbox`.
- Correctif (bug préexistant) : les modifications de la fiche « Plan de contingence » n'étaient pas enregistrées. `saveCurrentDetail` n'avait pas de branche pour ce type, et seule la date de mise à jour changeait. Ajout de la branche : titre (précédent conservé si vide), code, description, périmètre, statut et criticité (normalisés), version (≥ 1), responsable, suppléant, service, processus, logiciel, déclencheurs, impacts, dates de revue et de test, niveau de préparation (borné 0–100), documents et tâches liés.
- Correctif associé : au déclenchement d'un plan, les tâches générées recevaient `Object.keys(plan.linkedDocumentIds)` (les indices 0, 1… d'un tableau) au lieu des identifiants des documents.
- Vérification :
  - `node --check js/taskmda-workflow.js` OK ;
  - test Chrome headless sur les vraies fonctions extraites (`fieldHtml`, `buildLinkOptions`, `linkFieldHtml`, `singleLinkFieldHtml`, `multiSelectHtml`, `readMultiSelectCsv`, `readFieldMap`, `initWorkflowDetailInlineEditing`, `saveCurrentDetail`) : échec avant implémentation ; 23/23 OK après (tri, exclusion de soi-même, sélection, lien introuvable conservé, aller-retour identique, sélection simple, filtre, lecture seule, sauvegarde automatique, fenêtres de création, enregistrement et normalisation du plan de contingence, échappement des libellés) ;
  - contrôle statique : plus aucun champ de liaison par identifiant (restent des listes libres : tags, compétences, « Outils », traité en phase 2 Logiciels) ;
  - non-régression OK (crypto, câblage, identifiants partagés, logiciels, analyse inerte, procédures).

## Mise à jour incrémentale - Décembre 2026 (Logiciels : Workflow › Logiciels métiers relié à l'État du SI, phase 1)

- Symptôme : un logiciel saisi dans l'État du SI (via une version) n'apparaissait pas dans Workflow › Logiciels métiers (« Aucun logiciel metier ») ; il fallait le ressaisir pour avoir une fiche. Les deux rubriques rapprochaient aussi fiches et versions selon des règles différentes.
- La fiche Workflow devient le référentiel des logiciels (`js/taskmda-team.js`) :
  - `upsertSoftwareVersionCatalogEntry` crée la fiche Workflow d'un logiciel qui n'en a pas (`ensureWorkflowSoftwareFiches`). Couvre les 3 points de saisie des versions : État du SI, Référentiels › Versions logicielles, fiche Workflow ;
  - la fiche est diffusée au dossier partagé par le même chemin que les saisies du Workflow. Ce chemin est extrait de l'API du module en `putWorkflowRowAndShare`, sans changement de comportement ;
  - identifiant déterministe (`wf-software-auto-` + nom normalisé en hexadécimal) : deux postes créent la même fiche, fusionnée à la synchronisation ; identifiant accepté par la validation des fichiers partagés ;
  - rattrapage des versions existantes (`backfillWorkflowSoftwareFromVersions`) à l'ouverture de l'État du SI ou du Workflow, **une seule fois par poste** (clé locale `taskmda_software_fiche_backfill_v1`), par le premier profil autorisé à saisir. Une fiche supprimée ou renommée ensuite n'est pas recréée, sauf si une nouvelle version est enregistrée sous ce nom.
- Règle de rapprochement unique fiche ↔ versions (`js/taskmda-workflow.js`, `getMatchedSoftwareVersionEntries`) : nom exact normalisé, comme l'État du SI. La sous-chaîne d'au moins 5 caractères (« Agenda » captait les versions d'« AgendaPro ») est supprimée.
- Limites (phase 2, voir `CONNEXIONS_RUBRIQUES.md`) : lien par nom (un renommage détache versions et tâches) ; versions de l'État du SI non partagées entre postes ; champs « Logiciels liés (csv ids) » et « Logiciel lié (id) » à remplacer par des sélecteurs ; un nom saisi uniquement dans une tâche ne crée pas de fiche.
- Vérification :
  - `node --check` OK sur `js/taskmda-team.js` et `js/taskmda-workflow.js` ;
  - test isolé sur les vraies fonctions extraites (`upsertSoftwareVersionCatalogEntry`, `ensureWorkflowSoftwareFiches`, `backfillWorkflowSoftwareFromVersions`, `putWorkflowRowAndShare`, `getMatchedSoftwareVersionEntries`) : échecs avant correctif ; 7/7 OK après (fiche créée et diffusée, pas de doublon casse/accents, rattrapage idempotent, identifiants identiques sur deux postes, sûrs et sans collision, rien sans droit de saisie, rattrapage unique sans recréation d'une fiche supprimée, rapprochement exact) ;
  - non-régression OK (crypto, câblage, identifiants partagés, analyse inerte, procédures Workflow).

## Mise à jour incrémentale - Décembre 2026 (Documentation : connexions entre rubriques)

- Nouveau document `CONNEXIONS_RUBRIQUES.md` : état des lieux des liaisons entre rubriques pour éviter la double saisie, constats, plan avec critères de vérification et ordre proposé.
- Décision consignée : la structure Workflow (communautés › services › groupes) fait référence pour les groupes. Les groupes métier des Référentiels sont locaux à chaque poste, plats, limités aux comptes et sans contrôle de droit visible.
- Constat consigné : versions de l'État du SI, thématiques et groupes métier ne sont pas partagés entre postes.
- Aucun changement de code.

## Mise à jour incrémentale - Décembre 2026 (Documentation : décisions de sécurité en attente)

- Nouveau document `DECISIONS_SECURITE.md` : constats, options, recommandations et critères de vérification pour :
  - le point 4 (export JSON en clair, clés partagées et passphrases incluses) ; recommandation : chiffrer tout l'export par un mot de passe d'export ;
  - le point 5 (authenticité des auteurs dans le dossier partagé) ; recommandation : pas de signatures pour l'instant, mais refus du JSON clair pour les projets chiffrés, super-admin reconnu par identifiant, modèle de confiance documenté.
- Aucun changement de code.

## Mise à jour incrémentale - Décembre 2026 (Sécurité : XSS dans les procédures du Workflow)

- Symptôme : le HTML d'une procédure (`wikiBodyHtml`, stocké et synchronisé via le dossier partagé) était injecté sans assainissement à 4 endroits de `js/taskmda-workflow.js`, qui exécutaient donc un `<img onerror>` contenu dans la procédure :
  - lecture seule (`host.innerHTML`), donc à la simple ouverture de la procédure ;
  - éditeur Quill 1.3.7 (`dangerouslyPasteHTML`, qui passe le HTML par un conteneur attaché à la page) ;
  - éditeur de secours sans Quill ;
  - aperçu wiki (`renderProcedureWikiPanels` → `wikifyProcedureHtml`).
- Correctif :
  - `js/taskmda-workflow.js` : nouvelle fonction `sanitizeProcedureHtml`, appliquée au contenu initial de la procédure (couvre lecture, éditeurs et premier aperçu) et à chaque rendu de l'aperçu (couvre les modifications en cours). Si l'assainisseur n'est pas fourni, le contenu s'affiche comme texte ;
  - `js/taskmda-team.js` : l'API du module Workflow expose `sanitizeRichHtml` (assainisseur existant `sanitizeRichTextHtmlPreserve`, mise en forme Quill conservée).
- Effets visibles : les images de procédure reçoivent le gabarit standard des textes riches (largeur, classe d'alignement) ; une procédure saisie en texte brut s'affiche en paragraphes au lieu d'un texte replié.
- Précision sur la revue précédente : dans le Workflow, seules les procédures portent du HTML riche ; les autres affichages échappent leurs champs (`esc`). La limite « aperçu des procédures sans assainissement » de l'entrée précédente est levée.
- Vérification :
  - `node --check` OK sur `js/taskmda-workflow.js` et `js/taskmda-team.js` ;
  - test Chrome headless sur les vraies fonctions (`initProcedureRichEditor`, `renderProcedureWikiPanels`, `wikifyProcedureHtml`), avec le vrai Quill 1.3.7 et le vrai assainisseur : gestionnaires exécutés sur les 4 chemins avant correctif ; 12/12 OK après (titre, sommaire, liens wiki `[[...]]`, mise en forme `ql-align-center` et listes, éditeur de secours, aperçu d'une modification piégée, texte brut, repli sans assainisseur, aucun gestionnaire exécuté, témoin de détection exécuté) ;
  - non-régression : tests précédents (crypto, câblage, analyse inerte, identifiants partagés) toujours OK.

## Mise à jour incrémentale - Décembre 2026 (Sécurité : perte de données au changement de clé, XSS, identifiants partagés)

Correctifs issus de la revue de code du 22/12/2026 (points 1 à 3).

- Perte de données après « Mot de passe oublié » ou migration au déverrouillage (`js/taskmda-crypto.js`, `js/taskmda-team.js`) :
  - cause : la récupération par clé (`recoverAccessWithRecoveryCode`) et la migration automatique des paramètres (sel legacy, nombre d'itérations) changeaient la clé maître sans rechiffrer IndexedDB ; toutes les lignes devenaient illisibles, puis étaient purgées automatiquement (hors `localState`, `events`, `users`, `sharedKeys`). Le changement de mot de passe depuis le profil n'était pas concerné ;
  - correctif : tout changement de clé hors profil passe par un handler fourni par l'application (`TaskMDACrypto.setKeyChangeHandler`), qui applique la même séquence que le changement de mot de passe : instantané déchiffré → changement de clé → restauration rechiffrée ;
  - sans handler, la récupération est refusée (clé et données inchangées) et la migration est ignorée ; si la migration échoue avant le changement de clé, le déverrouillage continue avec la clé actuelle ;
  - purge automatique supprimée : une ligne illisible est ignorée et signalée une fois par session (`reportUnreadableEncryptedRow`), mais conservée en base. Un échec de déchiffrement peut venir d'une clé transitoirement différente (rechiffrement en cours) : supprimer la ligne pouvait effacer une donnée valide.
- XSS par analyse de HTML dans le document actif (`js/taskmda-core-utils.js`, `js/taskmda-team.js`, `js/taskmda-feed-digest-content.js`, `js/taskmda-global-doc-ref-utils.js`, `js/taskmda-workflow.js`, `js/taskmda-email-generator.js`) :
  - cause : `document.createElement('div').innerHTML = html` exécute les gestionnaires (`<img onerror>`), même si l'élément n'est jamais affiché. Contenus concernés : posts du fil reçus du dossier partagé (page d'accueil : image, titre, sous-titre), emails importés dans le digest, références de documents, commentaires de variantes, sommaire des procédures, générateur d'emails ;
  - correctif : nouvel utilitaire `TaskMDACoreUtils.parseHtmlInert(html)` (analyse dans un document `DOMParser` sans contexte de navigation), utilisé dans ces 13 sites ;
  - `sanitizeDigestHtmlFragment` ne renvoie plus le HTML brut quand l'assainissement produit un résultat vide (repli `|| source` supprimé).
- Identifiants piégés reçus du dossier partagé (`js/taskmda-team.js`) :
  - cause : les identifiants sont interpolés dans des `onclick` en ligne, où `escapeHtml` ne protège pas (`&#39;` est décodé avant l'exécution du JS) ; un `postId` comme `x');alert(1);//` exécutait du code au clic ;
  - correctif : `isUnsafeSharedRecord` ignore tout enregistrement partagé dont un identifiant (`id`, `mentions`, `…Id`, `…Ids`, y compris imbriqués) contient `'` `"` `` ` `` `\` `<` `>` ou un caractère de contrôle ou de fin de ligne. Rejet signalé une fois par fichier ;
  - appliqué à la découverte des projets (nom de dossier), aux événements projet, au fil d'info, à la messagerie, au Workflow et à la configuration partagée.
- Limites connues (non traitées ici) :
  - les `onclick` en ligne qui interpolent des libellés (ex. noms de thématiques) restent vulnérables ; le correctif définitif est le remplacement des gestionnaires en ligne par des attributs `data-*` et une délégation d'événements ;
  - l'aperçu des procédures du Workflow (`renderProcedureWikiPanels` → `wikifyProcedureHtml`) injecte le HTML de la procédure sans assainissement ;
  - la restauration d'instantané (changement de mot de passe, récupération, import JSON) reste non atomique : vidage puis réécriture ligne par ligne. Les lignes illisibles conservées ne sont pas reprises par un instantané.
- Vérification :
  - `node --check` OK sur les 7 fichiers modifiés ;
  - test de reproduction (vrai module crypto sous Node) : lignes illisibles après récupération et après migration avant correctif ; 6/6 OK après (récupération, refus sans handler, migration, échec de migration, migration sans handler, création/déverrouillage inchangés) ;
  - test de câblage sur les vraies fonctions extraites de `taskmda-team.js` (`putEncrypted`, `getAllDecrypted`, `buildUserDataSnapshot`, `restoreUserDataSnapshot`, handler) : stores relus avec la nouvelle clé, index `events.projectId` conservé, ligne illisible conservée et signalée une seule fois ;
  - test Chrome headless sur les vrais modules et fonctions : 11/11 OK, aucun gestionnaire exécuté, rendus inchangés, témoin de l'ancien motif bien exécuté ;
  - test des identifiants sur les vraies fonctions de synchronisation (faux dossier partagé) : cas piégés rejetés avant correctif ; 6/6 OK après. Valeurs légitimes acceptées : `*`, `%`, CSV `s1, s2`, apostrophes dans les libellés ;
  - non-régression sur les données réelles : 841 lignes d'une sauvegarde JSON (54 stores) analysées, aucune rejetée.

## Mise à jour incrémentale - Décembre 2026 (Fil d'info : diffusion ciblée par unité et transmission entre services)

- Unités de diffusion = structure existante du Workflow (`Communauté › Service › Groupe › Agent`), sans nouvelle saisie :
  - appartenance d'un utilisateur calculée depuis ses fiches agent (lien `metadata.userId`, ou identifiant/nom égal au `handle`) : services, groupes, communautés de la fiche + groupes dont il est membre (`memberAgentIds`), étendus vers le haut (groupe → service → communauté) ;
  - `js/taskmda-workflow.js` : nouvelle fonction partagée `getWorkflowAgentsForIdentity()` (exposée sur `TaskMDAWorkflow`), réutilisée par `isWorkflowManagerForIdentity()` (comportement inchangé).
- Publication ciblée (`taskmda-team.html`, `js/taskmda-global.js`, `js/taskmda-team.js`) :
  - nouveau champ `Destinataires` dans l'éditeur du fil : ajout d'unités (communautés, services, groupes) en pastilles ; sans destinataire, l'information reste publique ;
  - champ de publication `audienceUnits` (`{ key, type, label }`), repris en modification ;
  - pastilles `Pour : Service · …` sur la carte.
- Visibilité (filtre d'affichage) : information ciblée visible par les membres des unités ciblées et des unités qu'elles contiennent, l'auteur, les personnes mentionnées et le super-admin. Appliquée au fil, aux actualités de l'accueil, à la recherche globale et à la fenêtre de lecture. **Pas une confidentialité** : les fichiers du dossier partagé restent lisibles.
- Nouvel onglet de filtre `Mes unités` (informations adressées à mes unités), géré par les options de vues.
- Transmission (« push ») : bouton `Transmettre` sur les posts manuels, fenêtre `Transmettre l'information` (unités destinataires, commentaire facultatif) :
  - crée une **nouvelle publication** (les modifications de posts ne sont pas resynchronisées entre postes) : même titre, contenu, références et pièces jointes ; nouvelles unités destinataires ; trace `Transmis par … — information d'origine : auteur, date` et commentaire ;
  - l'auteur d'origine est conservé le long d'une chaîne de transmissions ; les personnes mentionnées dans l'original ne sont pas renotifiées ;
  - ouverte à toute personne qui voit l'information, vers toute unité.
- Synchronisation du dossier partagé (`syncGlobalFeedFromSharedFolder`) : transporte désormais `title` (auparavant perdu à la réception), `audienceUnits` (normalisées) et `relay` ; notification `Nouvelle information pour …` / `Information transmise pour …` aux membres des unités ciblées (hors auteur, hors mention déjà notifiée).
- Limites connues (préexistantes, non modifiées) : une publication modifiée après envoi n'est pas resynchronisée sur les autres postes (y compris ses destinataires) ; les pièces jointes (`linkedDocIds`) ne sont pas transportées par la synchronisation du fil.
- Vérification :
  - `node --check` OK sur `js/taskmda-team.js`, `js/taskmda-global.js`, `js/taskmda-workflow.js`, `js/taskmda-comms-ui.js`
  - test isolé OK sur les fonctions réelles (module Workflow chargé) : identité agent, appartenance (CSV, `memberAgentIds`, remontée hiérarchique, utilisateur sans fiche), visibilité (public, communauté → service, groupe voisin et service voisin exclus, pas d'héritage vers le haut, auteur, mention, super-admin), filtre `Mes unités`, normalisation et échappement, sélecteur, transmission (refus si invisible, unité obligatoire, contenu repris, mentions non reprises, original intact, origine conservée en chaîne, écriture dossier partagé), synchronisation (titre, unités, relais, notifications ciblées), câblage
  - non-régression OK (État du SI : documents, tâches/PDF, vue ; accès rapides, images, pièces jointes, calendrier, épinglage, tiers, Cartes, super-admin, alertes fichiers)

## Mise à jour incrémentale - Décembre 2026 (État du SI : documents de version)

- Chaque version de logiciel peut porter des documents afférents :
  - fichiers (notes de version, plans, procès-verbaux...) : versés dans la rubrique `Documents` (thème `État du SI`, partagés si un dossier partagé est connecté), via le circuit de stockage existant (`readDocumentFilesFromInput`) ; aperçu et téléchargement par les fonctions existantes ;
  - liens web (`http://` / `https://` uniquement, ouverts dans un nouvel onglet) avec intitulé facultatif ;
  - notes de travail courtes, avec auteur et date, de la plus récente à la plus ancienne.
- Rubrique `État du SI` (`js/taskmda-team.js`, `taskmda-team.html`, `css/taskmda-team.css`) :
  - bouton `N documents` dans chaque case Production / Recette / Test (version en vigueur) et nouvelle colonne `Documents` dans l'historique (toutes les versions, y compris à venir) ;
  - nouvelle fenêtre `Documents de la version` (`modal-si-docs`) : fichiers, liens, notes ; ajout et retrait réservés aux mêmes profils que la saisie des versions (Admin application, super-admin, managers Workflow), consultation et téléchargement pour tous ;
  - le bouton n'apparaît pour un lecteur que si la version a des documents ;
  - fenêtre en `z-40` pour que l'aperçu de document (`z-50`) s'affiche par-dessus.
- Données : la fiche version (`softwareVersions`) gagne `docIds` (identifiants de documents), `links` et `workNotes`. `upsertSoftwareVersionCatalogEntry()` les conserve toujours (modification de la version depuis la rubrique ou le Workflow).
- Règles de suppression (prudentes) :
  - `Retirer` un fichier le détache de la version ; il reste dans la rubrique `Documents` ;
  - supprimer une version laisse ses fichiers dans `Documents` (le message de confirmation le précise) ;
  - un fichier supprimé depuis `Documents` disparaît simplement de la version (non compté, non affiché) ;
  - si la version a disparu pendant l'envoi, les fichiers déjà créés sont nettoyés.
- Vérification :
  - `node --check js/taskmda-team.js` OK
  - test isolé OK sur les fonctions réelles : compteur (fichiers disparus ignorés), visibilité du bouton selon les droits, filtrage des URL (`javascript:`, `data:`, guillemets refusés), HTML de la fenêtre (échappement, aperçu seulement si prévisualisable, formulaires et retraits absents en lecture seule), ajout/retrait de liens et notes, conservation des autres champs, conservation par `upsertSoftwareVersionCatalogEntry`, envoi de fichiers (thème, partage, chemin de stockage), retrait sans suppression, nettoyage si version disparue, refus sans droits, câblage
  - non-régression OK (tâches/PDF État du SI, État du SI, accès rapides, images, pièces jointes, calendrier, épinglage, tiers, Cartes, super-admin, alertes fichiers)

## Mise à jour incrémentale - Décembre 2026 (État du SI : tâches rattachées et export PDF)

- Rattachement d'une tâche à un logiciel :
  - nouveau champ `Logiciel concerné` (optionnel, suggestions = logiciels de l'État du SI) dans la fenêtre de création/modification de tâche (`taskmda-team.html`), pour les tâches projet et hors projet ;
  - nouveau champ de tâche `softwareName` (nom du logiciel, rapproché sans tenir compte de la casse ni des accents) : lu/écrit par `js/taskmda-task-lifecycle-domain.js` (payload, tâche hors projet), conservé par `normalizeNexusTask` ; les tâches projet le transportent via les événements `CREATE_TASK` / `UPDATE_TASK`.
- Rubrique `État du SI` (`js/taskmda-team.js`, `css/taskmda-team.css`) :
  - chaque ligne logiciel affiche le nombre de tâches ouvertes (ni suspendues, ni terminées, ni archivées : `isSiOpenTask`) et leur liste dépliable (titre cliquable vers le détail de la tâche, projet, statut) ;
  - bouton `+ Tâche` par logiciel, ouvert à tous : fenêtre `Nouvelle tâche hors projet` avec le logiciel prérempli ;
  - un logiciel cité uniquement dans une tâche apparaît aussi dans le tableau ;
  - `buildSiOverviewModel(software, versions, today, { openTasks, upcomingWindowDays })` : options regroupées en objet (seul appelant : la rubrique) ;
  - la vue se rafraîchit après l'enregistrement d'une tâche hors projet si elle est affichée.
- Export PDF de l'état global du SI : bouton `Export PDF` (accessible à tous), document A4 paysage (`buildSiPrintHtml`) avec nom de l'application, date d'édition, indicateurs et tableau complet (tous les logiciels, sans tenir compte de la recherche et du filtre affichés), versions en vigueur et à venir, repères, tâches ouvertes. Même mécanisme que l'export PDF des notes : fenêtre d'impression du navigateur, choisir `Enregistrer en PDF`. L'historique des versions n'est pas repris.
- Vérification :
  - `node --check` OK sur `js/taskmda-team.js`, `js/taskmda-task-lifecycle-domain.js`
  - test isolé OK sur les fonctions réelles : filtre des tâches ouvertes, rattachement insensible à la casse, ligne créée pour un logiciel hors catalogue, modèle inchangé sans tâches, HTML de la ligne (singulier/pluriel, échappement, actions), document imprimable (format, date, contenu, échappement), câblage formulaire/enregistrement/rafraîchissement/export
  - non-régression OK (État du SI, accès rapides, images, pièces jointes, calendrier, épinglage, tiers, Cartes, super-admin, alertes fichiers)

## Mise à jour incrémentale - Décembre 2026 (Nouvelle rubrique « État du SI »)

- Nouvelle rubrique transverse `État du SI` (navigation latérale, icône `dns`), lisible d'un coup d'œil :
  - indicateurs : logiciels suivis, logiciels en production, mises en production prévues sous 30 jours, évolutions en validation (version en recette ou en test différente de la production) ;
  - tableau `Logiciel × Production / Recette / Test` : version en vigueur et date d'effectivité par environnement (code couleur vert / ambre / bleu), version à venir signalée en violet avec sa date ;
  - repères par logiciel : `Évolution en validation`, `Mise en prod. le …` ; historique dépliable de toutes les versions ;
  - recherche, filtre (`Évolutions en validation`, `Mises en production à venir`), légende ;
  - saisie via la modale `Nouvelle version` (logiciel avec suggestions, environnement, version, date d'effectivité, notes), bouton `+` au survol de chaque case, modification et suppression depuis l'historique.
- Règles de calcul (`buildSiOverviewModel`, `js/taskmda-team.js`) :
  - logiciels = logiciels déclarés dans Workflow > Logiciels métiers + noms présents dans l'historique des versions (fusion casse/accents ignorés) ;
  - version en vigueur = date d'effectivité la plus récente ≤ aujourd'hui (à défaut, version sans date la plus récemment modifiée) ; version à venir = prochaine date future ;
  - les entrées sans environnement sont signalées dans l'historique (`N sans environnement`).
- Données : enrichissement du référentiel existant `softwareVersions` avec `environment` (`production` / `recette` / `test`) et `effectiveDate` ; `upsertSoftwareVersionCatalogEntry()` conserve ces champs quand l'appelant ne les fournit pas (modification depuis le Workflow). Aucune migration : les anciennes entrées apparaissent comme « sans environnement ».
- Droits : saisie réservée aux mêmes profils que le Workflow (Admin application, super-admin, managers Workflow), consultation pour tous.
  - `js/taskmda-workflow.js` : la règle « manager Workflow » est extraite dans `isWorkflowManagerForIdentity()` (exposée sur `TaskMDAWorkflow`), utilisée à l'identique par le Workflow et par la rubrique.
- Workflow > fiche logiciel : historique des versions enrichi des colonnes `Environnement` et `Effective le` ; formulaire d'ajout complété (environnement, date d'effectivité).
- Intégration : `VIEW_SECTION_META`, profil de vues essentiel, réglage de largeur, navigation active (`js/taskmda-team.js`, `js/taskmda-shell.js`), liaison de navigation (`js/taskmda-admin-ui.js`), styles clair/sombre (`css/taskmda-team.css`).
- Vérification :
  - `node --check` OK sur `js/taskmda-team.js`, `js/taskmda-workflow.js`, `js/taskmda-shell.js`, `js/taskmda-admin-ui.js`
  - test isolé OK sur les fonctions réelles : modèle (union Workflow/historique, fusion des doublons, version en vigueur/à venir, fenêtre de 30 jours, validation, entrées sans date ou sans environnement, indicateurs), règle manager partagée (module Workflow chargé), conservation de l'environnement et de la date à l'enregistrement, rejet des valeurs invalides, câblage navigation/HTML
  - non-régression OK (accès rapides, images, pièces jointes, calendrier, épinglage, tiers, Cartes, super-admin, alertes fichiers)

## Mise à jour incrémentale - Décembre 2026 (Accès rapides sur la page d'accueil)

- Bloc `Démarrage rapide` de la page d'accueil (`taskmda-team.html`, `js/taskmda-team.js`, `css/taskmda-team.css`) :
  - nouvelle rangée `Accès rapides` (`dashboard-quick-links`) affichant les liens d'accès rapide paramétrés dans `Référentiels` ;
  - liens compacts en pastilles, ouverts dans un nouvel onglet (`noopener noreferrer`), infobulle « catégorie — description » (ou URL à défaut), nom tronqué au-delà de 220 px ;
  - affichage limité à 6 liens, puis bouton `+N autres` / `Réduire` pour déplier le reste ;
  - rangée masquée lorsqu'aucun lien n'est paramétré ;
  - ordre identique à la liste des Référentiels ; rendu rafraîchi à chaque affichage de l'accueil (`renderDashboardQuickLinks()` dans `renderProjects`).
- Vérification :
  - `node --check js/taskmda-team.js` OK
  - test isolé OK : aucun lien (masqué), quelques liens, limite à 6 et dépliage/repli, singulier/pluriel, échappement du nom et de l'infobulle, ouverture sécurisée, câblage dans le bloc Démarrage rapide
  - non-régression OK (images, pièces jointes, calendrier, épinglage, tiers, Cartes, super-admin, alertes fichiers)

## Mise à jour incrémentale - Décembre 2026 (Correctif : ReferenceError sur les images des textes riches)

- Symptôme : `Uncaught (in promise) ReferenceError: parseImageWidthPercentFromStyle is not defined` (ou `normalizeProjectImageWidthPercent`) dès qu'un texte riche contenant une image est nettoyé (`sanitizeProjectDescriptionHtml`, `js/taskmda-team.js`) : enregistrement ou affichage interrompu (tâches, projets, notes, fil d'info).
- Cause : régression du refactor « Editor module boundary » (mai 2026). L'encapsulation de `js/taskmda-editor.js` dans une IIFE a rendu ces deux fonctions privées, sans les ré-exposer parmi les alias globaux de compatibilité, alors que `safeImageWidthPercent()` de `js/taskmda-team.js` les appelle toujours.
- Correctif (`js/taskmda-editor.js`) : ré-exposition de `normalizeProjectImageWidthPercent` et `parseImageWidthPercentFromStyle` avec les autres alias globaux.
- Contrôle complémentaire : aucune autre fonction privée du module éditeur n'est appelée depuis `js/taskmda-team.js` sans définition locale.
- Vérification :
  - test de reproduction (module éditeur réel + `safeImageWidthPercent` réel) : `ReferenceError` avant correctif, OK après (largeur via style, attribut `data-desc-image-width`, attribut `width` borné, défaut)
  - `node --check js/taskmda-editor.js` OK ; non-régression OK (glisser-déposer)

## Mise à jour incrémentale - Décembre 2026 (Pièces jointes enregistrées visibles en modification)

- Modale de modification d'une tâche (`taskmda-team.html`, `js/taskmda-task-lifecycle-domain.js`, `js/taskmda-team.js`) :
  - la section `Pièces jointes de travail` affiche désormais les pièces jointes déjà enregistrées (`task-existing-attachments`), sous forme de liens d'ouverture/téléchargement ;
  - les fichiers restent accessibles en modification même si leur lien `📎` a été retiré du texte ;
  - liste masquée pour une nouvelle tâche ou une tâche sans pièce jointe.
- Refactor sans changement visuel : `buildTaskAttachmentLinkHtml(file, index)` mutualise le lien de pièce jointe entre la modale de lecture (`renderGlobalTaskDetailAttachments`) et la nouvelle liste `renderTaskEditAttachments(task)`.
- Non concerné : la suppression d'une pièce jointe reste disponible depuis la modale de lecture.
- Vérification :
  - `node --check` OK sur `js/taskmda-team.js` et `js/taskmda-task-lifecycle-domain.js`
  - test isolé OK : lien fichier stocké (échappement, activation), lien de données intégrées, pièce jointe incomplète (désactivée), liste en modification (affichée, masquée, vidée), câblage création/modification, réutilisation par la modale de lecture
  - non-régression OK (glisser-déposer, calendrier, épinglage, tiers, Cartes, super-admin, alertes fichiers)

## Mise à jour incrémentale - Décembre 2026 (Correctif : fichiers glissés-déposés dans le texte d'une tâche)

- Cause :
  - aucun traitement applicatif du dépôt sur l'éditeur de description de tâche : le navigateur y insérait une référence locale temporaire (`blob:` / `file:`), affichée pendant la saisie mais supprimée à l'enregistrement par le filtre de Quill et par `sanitizeProjectDescriptionHtml` ;
  - de plus, en `file://`, le filtre de liens de Quill remplace tout lien interne `#…` par `about:blank`.
- Correctif (`js/taskmda-team.js`) :
  - `handleTaskDescriptionFileDrop()` : le dépôt sur le texte de la tâche est pris en charge (navigateur neutralisé) ; chaque fichier est ajouté aux pièces jointes de la tâche (champ `task-files`, sélection existante conservée) ;
  - dans le texte, à l'endroit du dépôt : image affichée (intégrée), autre fichier inséré sous forme de lien `📎 nom` vers `#task-attachment:<id>` ;
  - `readTaskFiles()` reporte l'identifiant sur la pièce jointe enregistrée (champ `id`) ;
  - clic sur un lien `📎` (modale de modification comme de lecture) : `openTaskInlineAttachment()` ouvre le fichier stocké dans le dossier partagé, ou le fichier pas encore enregistré ;
  - sans dossier partagé (pièces jointes indisponibles) : les images sont insérées dans le texte, les autres fichiers sont refusés avec un message.
- Éditeur (`js/taskmda-editor.js`) : le filtre de liens de Quill accepte les liens `#task-attachment:<id>` (identifiant strictement contrôlé) ; les autres liens gardent le filtrage d'origine.
- Limites :
  - une image déposée est à la fois intégrée au texte et enregistrée en pièce jointe (stockage en double) ;
  - les fichiers déposés avant ce correctif ne peuvent pas être réaffichés dans le texte (la référence avait été supprimée) ; ils restent dans les pièces jointes ;
  - le collage (Ctrl+V) d'un fichier n'est pas concerné.
- Vérification :
  - `node --check` OK sur `js/taskmda-team.js` et `js/taskmda-editor.js`
  - test isolé OK : construction/lecture des liens (identifiant non sûr rejeté), conservation par le nettoyage HTML (`blob:`/`file:` toujours supprimés), correctif du filtre Quill (idempotent, liens normaux et `javascript:` inchangés), report des identifiants dans l'ordre des fichiers, neutralisation synchrone du navigateur, cas sans dossier partagé
  - non-régression OK (calendrier, épinglage, tiers, Cartes, super-admin, alertes fichiers)
  - le glisser-déposer réel n'est pas simulable hors navigateur : à valider en conditions réelles

## Mise à jour incrémentale - Décembre 2026 (Calendrier : tâches étalées sur toute leur période)

- Helpers (`js/taskmda-team.js`) :
  - `getTaskCalendarPeriod(task)` : période `{ start, end }` d'une tâche à échéance « période » (début ≠ fin, bornes réordonnées si inversées) ; `null` pour les échéances date/mois/année, les périodes d'un seul jour et les tâches récurrentes ;
  - `isTaskOnCalendarDay(task, dayKey)` : présence d'une tâche sur un jour (plage pour une période, échéance sinon).
- Calendrier transverse (`renderGlobalCalendar`) :
  - les tâches « période » sont affichées sur chaque case de leur période, avec le même rendu que le jour d'échéance (titre, couleur collaborative/privée, compteurs, couleur de case), comme les informations hors projet ;
  - visibles dans chaque mois et chaque année qu'elles chevauchent (vues Mois, Liste, Année) ; tri par date de début ;
  - libellé de date `début → fin` dans le détail du jour, la vue Année et la Liste (pris en compte par la recherche) ; pastille `Période tâche` en vue Liste.
- Calendrier projet (onglet Timeline, `renderCalendar`) :
  - compteur de chaque case et agenda du jour incluant les tâches « période » sur toute leur durée ;
  - vue Année : tâche comptée dans chaque mois chevauché ;
  - filtre de la Timeline par jour sélectionné : inclut les tâches dont la période couvre ce jour.
- Non concerné : échéances au mois ou à l'année (non étalées, pour ne pas encombrer chaque case du mois) ; tâches récurrentes (restent sur leur prochaine échéance, la période d'origine n'étant pas replanifiée).
- Vérification :
  - `node --check js/taskmda-team.js` OK
  - test isolé OK sur les fonctions réelles : détection de période (date, période d'un jour, bornes inversées, récurrente, mois), présence jour par jour (bornes incluses), découpage sur deux mois, câblage des vues transverse et projet
  - non-régression OK (épinglage, tiers, masquage Cartes, super-admin)

## Mise à jour incrémentale - Décembre 2026 (Date sur les alertes de fichiers)

- Surveillance de fichiers (`js/taskmda-file-watcher.js`) :
  - ajout de `formatEventDateLabel(event)` : date/heure de modification du fichier sur le disque (`modifié le JJ/MM/AAAA à HH:MM`), ou date de détection (`détecté le …`) si aucune date disque n'est disponible (fichier supprimé) ;
  - la notification de la cloche affiche désormais `Fichier - modifié le … - Observateur : …` ;
  - le toast temps réel affiche `… : Fichier (modifié le …)`.
- Effet attendu : la date réelle du changement est visible même quand la détection intervient plus tard (vérification périodique, application fermée entre-temps).
- Vérification :
  - `node --check js/taskmda-file-watcher.js` OK
  - test isolé OK : priorité à la date disque (créé/modifié), repli sur la date de détection (supprimé), données incomplètes, format français, câblage notification et toast

## Mise à jour incrémentale - Décembre 2026 (Projet épinglé en tête du carrousel d'accueil)

- Carrousel de la page d'accueil (`js/taskmda-team.js`) :
  - un projet peut être épinglé : il s'affiche en première position (à gauche, page 1), les autres suivent dans l'ordre habituel ; le carrousel conserve 9 projets au maximum ;
  - un seul projet épinglé : en épingler un autre remplace le précédent ; recliquer désépingle ;
  - un projet épinglé absent des 9 plus récents entre dans le carrousel ; un projet épinglé supprimé, archivé ou inaccessible est ignoré.
- Stockage : épinglage personnel, enregistré dans `appSettings` (clé `homePinnedProject`) ; inclus dans l'export/import JSON, non propagé aux autres utilisateurs.
- Boutons (`js/taskmda-team.js`, `taskmda-team.html`, `css/taskmda-team.css`) :
  - icône punaise (`project-pin-btn`) dans l'en-tête des cartes du carrousel et de la liste Projets, pleine et ambrée quand le projet est épinglé ; le clic n'ouvre pas le projet ;
  - bouton `Épingler` / `Désépingler` (`btn-pin-project`) dans l'en-tête du projet ouvert ;
  - helpers `loadHomePinnedProjectId()`, `orderProjectsWithPinnedFirst()`, `buildProjectPinButtonHtml()`, `updateProjectPinHeaderButton()`, `toggleHomePinnedProject()` (exposé sur `window`) ;
  - libellés et infobulles mis à jour selon l'état ; styles clair/sombre.
- Non concerné : l'ordre de la liste Projets reste inchangé (seul le carrousel d'accueil est réordonné).
- Point signalé, non modifié : `goToCarouselPage` est appelé par les indicateurs de page du carrousel (`onclick`) sans être exposé sur `window`, ce qui rend probablement ces indicateurs inopérants (les flèches précédent/suivant fonctionnent).
- Vérification :
  - `node --check js/taskmda-team.js` OK
  - test isolé OK : ordre (aucun épinglage, déjà premier, hors des 9 plus récents, projet inconnu), épinglage unique, bascule, persistance et relecture, rafraîchissement, bouton (état, accessibilité, clic sans ouverture), câblage carrousel/liste/en-tête
  - non-régression OK (tiers, masquage Cartes, super-admin)

## Mise à jour incrémentale - Décembre 2026 (Choix du tiers d'une tâche)

- Modale tâche (`taskmda-team.html`, `js/taskmda-task-lifecycle-domain.js`) :
  - champ optionnel `Tiers` (`task-third-party-name`, saisie libre, 120 caractères max) affiché uniquement quand `Réalisée par un tiers` est cochée ;
  - suggestions (`datalist` `task-third-party-options`) alimentées par les noms de tiers déjà utilisés dans les tâches projet et hors projet ;
  - nouveau champ `thirdPartyName` enregistré pour les tâches projet et hors projet ; vidé (`null`) si la case est décochée ;
  - helpers `syncTaskThirdPartyFields()` et `handleTaskThirdPartyChange()` (focus sur le champ à l'activation de la case).
- Affichage et recherche (`js/taskmda-team.js`, `css/taskmda-team.css`) :
  - `collectThirdPartyNames()` / `refreshTaskThirdPartySuggestions()` : suggestions dédoublonnées (casse/accents ignorés) et triées ;
  - badge `Tiers : Nom` (nom échappé, tronqué au-delà de 180 px, nom complet en infobulle), `Tiers` seul si aucun nom ;
  - le nom du tiers est pris en compte par la recherche des tâches (transverse, Archives, projet).
- Import de tâches (`normalizeNexusTask`) : `thirdPartyName` conservé.
- Compatibilité : les tâches déjà marquées « tiers » sans nom affichent `Tiers` comme avant.
- Vérification :
  - `node --check` OK sur `js/taskmda-team.js`, `js/taskmda-project.js`, `js/taskmda-task-lifecycle-domain.js`
  - test isolé OK : badge avec/sans nom et échappement HTML, nom ignoré si case décochée, suggestions (dédoublonnage, tri, vides), lecture/écriture modale, liaisons, champs de recherche, unicité des identifiants HTML
  - non-régression OK (super-admin, masquage Cartes)

## Mise à jour incrémentale - Décembre 2026 (Tâches réalisées par un tiers)

- Choix de conception : un indicateur indépendant du statut plutôt qu'un nouveau statut « Prévue ».
  - Les 4 statuts (`todo`, `en-cours`, `suspendu`, `termine`), le Kanban et les statistiques restent inchangés ;
  - l'avancement réel de l'action confiée au tiers reste suivi par le statut, et l'information « tiers » est conservée une fois la tâche terminée.
- Modale tâche (`taskmda-team.html`, `js/taskmda-task-lifecycle-domain.js`) :
  - case `Réalisée par un tiers` (`task-third-party`), au-dessus de `Tâche récurrente` ;
  - champ `thirdParty` (booléen) enregistré pour les tâches projet (événements `CREATE_TASK` / `UPDATE_TASK`) et hors projet (store `globalTasks`) ; pré-rempli à l'édition, décoché à la création.
- Affichage (`js/taskmda-team.js`, `css/taskmda-team.css`) :
  - helpers `isThirdPartyTask()`, `matchesThirdPartyFilter()`, `buildTaskThirdPartyBadgeHtml()` ;
  - badge `Tiers` (style `task-third-party-chip`, clair/sombre) affiché à côté du badge récurrence dans les cartes, la liste, le Kanban et la Timeline (transverse et projet), ainsi que dans l'en-tête du détail de tâche.
- Filtres (`taskmda-team.html`, `js/taskmda-team.js`, `js/taskmda-project.js`) :
  - nouveau filtre `Toutes réalisations / Hors tiers / Réalisées par un tiers` dans `Tâches transverses` (`global-task-third-party`, y compris Archives, pris en compte par `Réinitialiser`) et dans `Projet` (`project-task-third-party`, appliqué aux Cartes, Liste, Kanban, Gantt, Timeline) ;
  - grille des filtres transverses passée à 5 colonnes (recherche sur toute la largeur entre 981 et 1280 px) ; grille des filtres projet passée à `md:grid-cols-4 xl:grid-cols-8`.
- Import de tâches (`normalizeNexusTask`) : le champ `thirdParty` est conservé.
- Comportement inchangé pour les échéances : rappels de retard, statut « en retard » et relances s'appliquent normalement aux tâches réalisées par un tiers. Elles restent visibles dans la sous-vue Cartes.
- Compatibilité : les tâches existantes (sans champ) sont considérées « hors tiers ».
- Vérification :
  - `node --check` OK sur `js/taskmda-team.js`, `js/taskmda-project.js`, `js/taskmda-task-lifecycle-domain.js`
  - test isolé OK : détection du champ (y compris tâches anciennes), 3 modes de filtre, badge, couplage badge récurrence/badge tiers (7 emplacements + détail), lecture/écriture modale, préservation à l'import, unicité des identifiants HTML
  - non-régression OK sur les tests des interventions précédentes (super-admin, masquage Cartes)

## Mise à jour incrémentale - Décembre 2026 (Cartes : tâches suspendues et terminées masquées par défaut)

- Sous-vue `Cartes` des rubriques `Tâches transverses` et `Projet` (`js/taskmda-team.js`) :
  - ajout de `splitClosedTasksForCards()` : les tâches au statut `suspendu` ou `termine` sont masquées par défaut ;
  - elles restent visibles si l'option `Afficher suspendues et terminées` est cochée ou si un statut précis est choisi dans le filtre de statut ;
  - compteur `(N masquée(s))` à côté de l'option, et message d'état vide explicite quand toutes les tâches filtrées sont masquées ;
  - préférence mémorisée séparément par rubrique (`localStorage` : `taskmda_global_cards_show_closed`, `taskmda_project_cards_show_closed`) via `setGlobalCardsShowClosedTasks()` / `setProjectCardsShowClosedTasks()` (retour en page 1 au changement).
- Interface (`taskmda-team.html`, `css/taskmda-team.css`, `js/taskmda-project.js`) :
  - case à cocher ajoutée dans la barre `Affichage cartes` (visible uniquement en sous-vue Cartes), styles clair/sombre ;
  - liaisons `change` ajoutées dans `TaskMDAProjectViewsUI` (projet) et `TaskMDALayoutTogglesUI` (transverse).
- Non concernés : sous-vues Liste, Kanban, Timeline, Gantt, Calendrier et Archives (affichage inchangé).
- Vérification :
  - `node --check js/taskmda-team.js` OK
  - `node --check js/taskmda-project.js` OK
  - test isolé de `splitClosedTasksForCards` (masquage par défaut, option cochée, filtre de statut explicite, liste vide) OK

## Mise à jour incrémentale - Décembre 2026 (Identité du super-admin configurable)

- Référentiels > Identité application (`taskmda-team.html`, `js/taskmda-admin-ui.js`, `js/taskmda-action-ui-harmonizer.js`) :
  - ajout du champ `app-super-admin-name-input` et du bouton `Definir Super-admin` (`btn-save-super-admin`) ;
  - champ et bouton actifs pour tout Admin application (super-admin inclus), en lecture seule sinon.
- Configuration (`js/taskmda-team.js`) :
  - `normalizeAppBrandingConfig()` intègre `superAdminName` (repli sur `DEFAULT_SUPER_ADMIN_DISPLAY_NAME` = `Frédérick MURAT`) ;
  - `isSuperAdmin()` compare le nom affiché de l'utilisateur à `appBranding.superAdminName` via le helper `normalizePersonName()` ;
  - ajout de `saveSuperAdminNameFromSettings()` : contrôle Admin application, nom non vide et différent, confirmation, enregistrement local + synchronisation dans `config/app-branding.json` du dossier partagé ;
  - le nom est inclus dans l'export/import JSON (store `appSettings`) ; l'import recharge désormais la configuration (`loadAppBrandingConfig`) pour appliquer immédiatement le super-admin restauré.
- Correctif (`loadAppBrandingConfig`) :
  - la configuration générée par défaut sur un poste neuf est datée `updatedAt: 1` au lieu de l'heure courante ;
  - effet : à la connexion du dossier partagé, la configuration partagée existante (super-admin, Admin application, identité, habilitations) n'est plus ignorée au profit de la config par défaut locale.
- Effet attendu :
  - l'identité du super-admin est modifiable depuis l'application et s'applique à tous les postes connectés au dossier partagé ;
  - sans aucune configuration disponible, `Frédérick MURAT` reste super-admin par défaut.
- Points d'attention :
  - tout Admin application peut modifier ce nom, donc s'attribuer tous les droits (choix assumé) ;
  - l'ancien super-admin perd ses droits étendus dès l'enregistrement (sauf s'il reste Admin application).
- Vérification :
  - `node --check` OK sur `js/taskmda-team.js`, `js/taskmda-admin-ui.js`, `js/taskmda-action-ui-harmonizer.js`, `js/taskmda-global.js`
  - test isolé OK : repli par défaut, nom configuré, perte des droits de l'ancien nom, non-escalade d'un autre `userId`, priorité de la config partagée sur la config générée d'un poste neuf, priorité conservée d'une config locale plus récente

## Mise à jour incrémentale - Décembre 2026 (Super-administrateur natif Frédérick MURAT)

- Droits (`js/taskmda-team.js`) :
  - ajout de `SUPER_ADMIN_DISPLAY_NAME` et `isSuperAdmin(user)` : l'utilisateur dont le nom affiché est `Frédérick MURAT` (casse, accents et espaces ignorés) est super-administrateur ;
  - `isAppAdmin()` retourne `true` pour le super-administrateur, indépendamment de `adminUserId` (branding local ou `config/app-branding.json` du dossier partagé) ;
  - `getMyProjectRole()` retourne `owner` pour le super-administrateur sur tout projet : édition/suppression du projet, des tâches, notes, documents, messages, membres, invitations, groupes, épics/features, lecture de l'activité ;
  - `hasProjectAccess()` donne au super-administrateur l'accès à tout projet présent localement (y compris ceux dont il n'est pas membre) ;
  - messagerie transverse : édition/suppression des messages des autres utilisateurs (gardes + boutons) ;
  - fil d'info : édition/suppression des posts manuels des autres utilisateurs (gardes) ; action `isSuperAdmin` transmise au module `TaskMDAGlobalFeed`.
- Fil d'info (`js/taskmda-global.js`) :
  - boutons `Éditer` / `Supprimer` affichés au super-administrateur sur les posts manuels des autres utilisateurs.
- Effet attendu :
  - les droits sont recouvrés automatiquement après perte des données navigateur et rechargement d'un export JSON (le nom est restauré avec le profil) ;
  - workflow, RGPD, référentiels, réglages applicatifs, notes globales privées des autres : couverts via `isAppAdmin()`.
- Limites :
  - seules les données présentes et déchiffrables sur le poste sont concernées (pas d'accès aux données restées sur le navigateur d'un autre utilisateur ni aux projets partagés dont la clé n'est pas importée) ;
  - les verrous d'édition concurrente détenus par un autre utilisateur restent respectés ;
  - identification par nom affiché : tout utilisateur qui se renomme `Frédérick MURAT` obtient ces droits sur son poste (choix assumé, pas d'authentification centrale).
- Vérification :
  - `node --check js/taskmda-team.js` OK
  - `node --check js/taskmda-global.js` OK
  - test isolé de `isSuperAdmin` / `isAppAdmin` (variantes de nom, non-escalade d'un autre `userId`, admin historique conservé) OK

## Mise à jour incrémentale - Juin 2026 (Dashboard: retours ligne cartes fil d'info)

- Dashboard / Actualités majeures (`js/taskmda-team.js`) :
  - conservation des retours à la ligne du sous-texte des cartes du fil d'info ;
  - le fallback texte affiche désormais les lignes métier sur des lignes distinctes au lieu de les concaténer.
- Effet attendu :
  - les cartes respectent l'affichage `Nouvelle tâche créée: ...` puis `Projet: Hors projet` avec le retour ligne attendu.
- Vérification :
  - `node --check js/taskmda-team.js` OK

## Mise à jour incrémentale - Juin 2026 (Harmonisation visuelle des statuts de présence)

- Discussion projet (`js/taskmda-team.js`, `css/taskmda-team.css`) :
  - `En ligne` conserve la pastille et le libellé verts ;
  - `Actif récemment` dispose maintenant d'une teinte ambre distincte ;
  - `Absent` reste grisé.
- Effet attendu :
  - meilleure distinction visuelle entre présence active et activité récente.
- Vérification :
  - `node --check js/taskmda-team.js` OK

## Mise à jour incrémentale - Juin 2026 (Intitulé discussion projet clarifié)

- Discussion projet (`taskmda-team.html`) :
  - le titre latéral passe de `Membres actifs` à `Membres du projet`.
- Effet attendu :
  - l'intitulé ne suggère plus à tort que toute la liste représente uniquement des membres actuellement actifs.
- Vérification :
  - contrôle ciblé du libellé dans l'onglet Discussion.

## Mise à jour incrémentale - Juin 2026 (Libellés de présence discussion projet clarifiés)

- Discussion projet (`js/taskmda-team.js`) :
  - l'utilisateur courant reste affiché `En ligne` ;
  - les autres membres récemment actifs sont désormais affichés `Actif récemment` au lieu de `En ligne`.
- Effet attendu :
  - le libellé correspond mieux à la logique réelle, basée sur l'activité récente dans la discussion projet.
- Vérification :
  - `node --check js/taskmda-team.js` OK

## Mise à jour incrémentale - Juin 2026 (Présence cohérente dans la discussion projet)

- Discussion projet (`js/taskmda-team.js`) :
  - le membre correspondant à l'utilisateur actuellement connecté est désormais toujours affiché `En ligne` dans la liste des membres actifs.
- Effet attendu :
  - suppression du faux statut `Absent` pour l'utilisateur courant lorsqu'il consulte l'onglet Discussion d'un projet.
- Vérification :
  - `node --check js/taskmda-team.js` OK

## Mise à jour incrémentale - Juin 2026 (Pagination du Fil d'info transverse)

- Fil d'info (`taskmda-team.html`, `js/taskmda-team.js`, `js/taskmda-comms-ui.js`, `js/taskmda-global.js`) :
  - ajout d'un conteneur de pagination dédié sous la liste du feed ;
  - pagination des posts filtrés et triés avant rendu ;
  - remise à la page 1 sur recherche, tri et changement de filtre ;
  - rendu complet forcé après insertion, édition ou suppression pour garder une pagination cohérente.
- Effet attendu :
  - la rubrique Fil d'info n'affiche plus tout le flux en un seul bloc.
- Vérification :
  - `node --check js/taskmda-team.js` OK
  - `node --check js/taskmda-comms-ui.js` OK
  - `node --check js/taskmda-global.js` OK

## Mise à jour incrémentale - Juin 2026 (Alignement visuel bouton projet Réalisé)

- Cartes projet (`js/taskmda-team.js`, `css/taskmda-team.css`) :
  - le bouton `Réalisé` adopte la même sémantique visuelle `success` que le bouton `Réalisé` des cartes tâche ;
  - ajout de `card-quick-btn-success` et de `data-action-kind="success"` sur l'action projet.
- Effet attendu :
  - mêmes couleurs de fond et d'icône entre l'action `Réalisé` des cartes projet et tâche.
- Vérification :
  - `node --check js/taskmda-team.js` OK

## Mise à jour incrémentale - Juin 2026 (Correctif encodage badge de visibilité)

- Utilitaire cœur (`js/taskmda-core-utils.js`) :
  - correction des libellés `Visibilité privée`, `Visibilité collaborative` et du badge `Privée`.
- Effet attendu :
  - suppression du mojibake sur le badge de visibilité des cartes de tâche utilisant `sharingModeBadge(...)`.
- Vérification :
  - contrôle ciblé de la source du badge dans le module cœur.

## Mise a jour incrementale - Juin 2026 (Refactor: setters docs globales mutualises)

- Orchestrateur (`js/taskmda-team.js`):
  - extraction de:
    - `setDocBindingInlineSavingState(value)`
    - `setCurrentDocBindingContextState(value)`
    - `setCurrentDocBindingCanEditState(value)`
  - reutilisation dans `TaskMDAGlobalDocs` (`state.setDocBindingInlineSaving`, `state.setCurrentDocBindingContext`, `state.setCurrentDocBindingCanEdit`).
- Effet attendu:
  - reduction de lambdas inline dans le runtime docs globales, sans changement fonctionnel.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Juin 2026 (Refactor: setters calendrier global mutualises)

- Orchestrateur (`js/taskmda-team.js`):
  - extraction de:
    - `setGlobalCalendarSelectedDayState(value)`
    - `setGlobalCalendarSelectedMonthState(value)`
    - `setGlobalCalendarViewModeState(value)`
    - `setGlobalCalendarControlsExpandedState(value)`
    - `setGlobalCalendarEditingItemIdState(value)`
  - reutilisation dans `TaskMDAGlobalCalendar` (`state.setSelectedDay/setSelectedMonth/setViewMode/setControlsExpanded/setEditingItemId`).
- Effet attendu:
  - reduction de lambdas inline sur l etat calendrier global, sans changement fonctionnel.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Juin 2026 (Refactor: setters reactions messages mutualises)

- Orchestrateur (`js/taskmda-team.js`):
  - extraction de:
    - `setProjectReactionPickerMessageIdState(value)`
    - `setGlobalReactionPickerMessageIdState(value)`
  - reutilisation dans `TaskMDAMessageReactionsOutsideUI` (`setProjectReactionPickerMessageId`, `setGlobalReactionPickerMessageId`).
- Effet attendu:
  - reduction de lambdas inline sur la gestion d etat des pickers de reactions (projet/global).
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Juin 2026 (Refactor: etat feed runtime mutualise)

- Orchestrateur (`js/taskmda-team.js`):
  - extraction de `setGlobalFeedMentionCatalogCacheState(value)`.
  - reutilisation dans `TaskMDAGlobalFeed` (`setGlobalFeedMentionCatalogCache`).
  - simplification de `setGlobalFeedFilterMode` en reference directe vers `setGlobalFeedFilterModeState`.
- Effet attendu:
  - reduction de lambdas inline dans le runtime feed global, sans changement fonctionnel.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Juin 2026 (Refactor: filtre thematique notes globales mutualise)

- Orchestrateur (`js/taskmda-team.js`):
  - extraction de `setGlobalNotesThemeFilterState(value)`.
  - reutilisation dans `TaskMDAGlobalNotesFiltersUI` (`setGlobalNotesThemeFilter`).
- Effet attendu:
  - suppression d une affectation inline dupliquee et centralisation du contrat de normalisation (`all` par defaut).
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Juin 2026 (UI notes: fond bloc documents lies en lecture)

- Notes (lecture modale, projet/global) (`css/taskmda-team.css`):
  - ajout du meme habillage visuel sur `#project-note-read-links` et `#global-read-links` quand non vides (`:not(:empty)`).
  - fond + bordure + radius harmonises avec les cartes de notes (clair/sombre).

## Mise a jour incrementale - Juin 2026 (UI notes: fond bloc documents lies)

- Notes globales (`js/taskmda-global-notes-card-builder.js`, `css/taskmda-team.css`):
  - ajout d un conteneur dedie `note-linked-docs-block` autour de la liste des documents lies dans les cartes de notes.
  - ajout d un fond + bordure + rayon pour mieux distinguer visuellement ce bloc (theme clair/sombre).
- Verification:
  - `node --check js/taskmda-global-notes-card-builder.js` OK

## Correctif - Mai 2026 (Regression TDZ recherche globale)

- Orchestrateur (`js/taskmda-team.js`):
  - correction d une regression `ReferenceError` sur `setGlobalSearchQueryState`.
  - passage du setter en fonction hoistee pour garantir sa disponibilite avant binding runtime.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Refactor: focus modal note globale mutualise)

- Orchestrateur (`js/taskmda-team.js`):
  - extraction de `setGlobalReadModalNoteIdState(value)`.
  - reutilisation dans `TaskMDAGlobalNotesReadModalContent` (`setGlobalReadModalNoteId`).
- Effet attendu:
  - suppression d une affectation inline sur le focus de note en lecture modale globale.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Refactor: setters tableur runtime mutualises)

- Orchestrateur (`js/taskmda-team.js`):
  - extraction de:
    - `setDocSpreadsheetColumnsState(value)`
    - `setDocSpreadsheetSheetNameState(value)`
  - reutilisation dans `TaskMDADocEditorUI` (`setSpreadsheetColumns`, `setSpreadsheetSheetName`).
- Effet attendu:
  - simplification du binding runtime de l editeur tableur et centralisation des normalisations d entree.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Refactor: filtres notes projet runtime mutualises)

- Orchestrateur (`js/taskmda-team.js`):
  - extraction de:
    - `setProjectNotesSearchQueryState(value)`
    - `setProjectNotesFilterModeState(value)`
  - reutilisation dans `TaskMDAProjectNotesFiltersUI` (`setProjectNotesSearchQuery`, `setProjectNotesFilterMode`).
- Effet attendu:
  - allègement du binding runtime notes projet et centralisation de la normalisation des filtres.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Refactor: recherche globale runtime mutualisee)

- Orchestrateur (`js/taskmda-team.js`):
  - extraction de `setGlobalSearchQueryState(value)`.
  - reutilisation dans `TaskMDAHeaderSearch` (`setGlobalSearchQuery`) et dans les resets de session/navigation.
- Effet attendu:
  - centralisation de la normalisation de la recherche globale et suppression d affectations directes dupliquees.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Refactor: feed focus runtime mutualise)

- Orchestrateur (`js/taskmda-team.js`):
  - extraction de `setGlobalFeedFocusPostIdState(value)`.
  - reutilisation dans le runtime `TaskMDAGlobalFeed` (`setGlobalFeedFocusPostId`).
- Effet attendu:
  - suppression d une affectation inline dupliquee sur le focus du post feed, sans changement fonctionnel.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Refactor: selection multiple notes globales mutualisee)

- Orchestrateur (`js/taskmda-team.js`):
  - extraction des helpers d etat:
    - `setGlobalNotesBulkSelectionModeState(value)`
    - `addGlobalNotesSelectedNoteState(noteId)`
    - `removeGlobalNotesSelectedNoteState(noteId)`
    - `clearGlobalNotesSelectedNotesState()`
  - reutilisation dans le runtime `TaskMDAGlobalNotes` (`setBulkSelectionMode`, `addSelectedNote`, `removeSelectedNote`, `clearSelectedNotes`).
- Effet attendu:
  - suppression de lambdas inline dupliquees dans la gestion de selection multiple notes globales.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Refactor: recherche notes globales mutualisee)

- Orchestrateur (`js/taskmda-team.js`):
  - extraction de `setGlobalNotesSearchQueryState(value)`.
  - reutilisation dans le runtime `TaskMDAGlobalNotes` (`setSearchQuery`).
- Effet attendu:
  - suppression d une affectation inline dupliquee dans le bloc runtime notes globales.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Refactor: filtres notes globales mutualises)

- Orchestrateur (`js/taskmda-team.js`):
  - extraction de setters dedies:
    - `setGlobalNotesScopeFilterState(value)`
    - `setGlobalNotesOriginFilterState(value)`
    - `setGlobalNotesSortModeState(value)`
    - `setGlobalNotesTabModeState(value)`
  - reutilisation dans le runtime `TaskMDAGlobalNotes` (`setScopeFilter`, `setOriginFilter`, `setSortMode`, `setTabMode`).
- Effet attendu:
  - reduction de duplication locale des affectations de filtres notes, sans changement fonctionnel.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Refactor: setActivityPage unifie complet)

- Orchestrateur (`js/taskmda-team.js`):
  - `setActivityPage(page)` reutilise maintenant `setActivityPageState(page)` au lieu de recalculer localement.
  - `setActivityPageState` passe en declaration de fonction pour securiser l appel (hoisting).
- Effet attendu:
  - coherence complete du setter de pagination activite et elimination du dernier doublon local associe.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Refactor: feed sort mode runtime normalise)

- Orchestrateur (`js/taskmda-team.js`):
  - ajout de `setGlobalFeedSortModeState(value)` pour normaliser strictement le tri feed (`asc`/`desc`).
  - reutilisation dans le runtime comms (`setFeedSortMode`).
- Effet attendu:
  - suppression d une affectation brute et alignement du tri feed sur un contrat explicite.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Refactor: feed filter mode runtime mutualise)

- Orchestrateur (`js/taskmda-team.js`):
  - extraction de `setGlobalFeedFilterModeState(value)` pour centraliser la normalisation du filtre feed global.
  - reutilisation dans les points d entree runtime `setGlobalFeedFilterMode` et `setFeedFilterMode`.
- Effet attendu:
  - coherence du mode filtre feed (`all` par defaut) et suppression de duplication locale.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Refactor: focus notes runtime mutualise)

- Orchestrateur (`js/taskmda-team.js`):
  - extraction de `setGlobalNotesFocusNoteIdState(value)` et `setProjectNotesFocusNoteIdState(value)`.
  - reutilisation dans les runtimes notes concernes (`setGlobalNotesFocusNoteId`, `setFocusNoteId`, `setProjectNotesFocusNoteId`).
- Effet attendu:
  - reduction de duplication intra-fichier sur les setters de focus notes, sans impact fonctionnel.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Refactor: setGlobalNotesPage runtime mutualise)

- Orchestrateur (`js/taskmda-team.js`):
  - extraction de `setGlobalNotesPageState(value)` pour mutualiser la pagination notes globales.
  - reutilisation dans `TaskMDAGlobalNotesFiltersUI` (`setGlobalNotesPage`) et dans le runtime `TaskMDAGlobalNotes` (`setPage`).
- Effet attendu:
  - suppression de duplication locale intra-fichier, sans changement fonctionnel.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Refactor: setActivityPage runtime mutualise)

- Orchestrateur (`js/taskmda-team.js`):
  - extraction de `setActivityPageState(value)` pour mutualiser le calcul `activityPage`.
  - reutilisation dans les runtimes `TaskMDAProjectNavUI` et `TaskMDAProjectActivityFiltersUI`.
- Effet attendu:
  - suppression d une duplication locale intra-fichier, sans changement fonctionnel.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Refactor: bindGlobalNav mutualise admin/comms)

- UI admin/comms (`js/taskmda-admin-ui.js`, `js/taskmda-comms-ui.js`):
  - extraction d un helper partage `bindGlobalNavWithOptions(options, buttonId, view)` cote admin.
  - `taskmda-comms-ui.js` reutilise ce helper quand disponible, avec fallback local conserve.
- Effet attendu:
  - reduction de duplication sur la navigation globale sans impact fonctionnel.
- Verification:
  - `node --check js/taskmda-admin-ui.js` OK
  - `node --check js/taskmda-comms-ui.js` OK

## Mise a jour incrementale - Mai 2026 (Refactor: caret inline notes unifie)

- Orchestrateur (`js/taskmda-team.js`):
  - `placeCaretAtEnd(...)` delegue desormais vers `placeCaretAtEndOfElement(...)`.
  - `placeCaretAtEndOfElement(...)` privilegie le runtime `globalNotesReadInlineEditRuntime` et conserve un fallback local identique.
- Effet attendu:
  - suppression d une duplication locale de logique caret, sans changement fonctionnel.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Refactor: thematiques notes projet/global factorisees)

- Orchestrateur (`js/taskmda-team.js`):
  - factorisation locale de la logique commune des labels thematiques de notes via `getNoteThemeLabels(note)`.
  - `getProjectNoteThemeLabels(...)` et `getGlobalNoteThemeLabels(...)` deleguent desormais a ce helper unique.
- Effet attendu:
  - reduction de duplication interne sans impact fonctionnel (appelants inchanges).
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Refactor: normalisation workflow harmonisee)

- Workflow (`js/taskmda-workflow.js`):
  - harmonisation de `normalizeText(...)` (module graph) et `normalize(...)` (module principal) vers `TaskMDACoreUtils.normalizeSearch(...)`.
  - fallback local conserve dans les deux cas pour robustesse en cas d ordre de chargement inattendu.
- Effet attendu:
  - reduction de duplication de logique de normalisation et coherence des recherches workflow.
- Verification:
  - `node --check js/taskmda-workflow.js` OK

## Mise a jour incrementale - Mai 2026 (Refactor: accessors etat mutualises)

- Core utils (`js/taskmda-core-utils.js`):
  - ajout de `createStateAccessors(state)` pour mutualiser `getCurrentUser`, `getCurrentProjectId`, `getCurrentProjectState`.
- Domaines (`js/taskmda-project-members-domain.js`, `js/taskmda-task-lifecycle-domain.js`, `js/taskmda-app-init.js`, `js/taskmda-doc.js`):
  - remplacement des wrappers locaux dupliques par delegation vers `TaskMDACoreUtils.createStateAccessors(...)` avec fallback local conserve.
- Effet attendu:
  - baisse de duplication et maintenance simplifiee, sans modification des appelants.
- Verification:
  - `node --check js/taskmda-core-utils.js` OK
  - `node --check js/taskmda-project-members-domain.js` OK
  - `node --check js/taskmda-task-lifecycle-domain.js` OK
  - `node --check js/taskmda-app-init.js` OK
  - `node --check js/taskmda-doc.js` OK

## Correctif - Mai 2026 (fil d'info: liens HTML en lecture)

- Fil d'info (`js/taskmda-team.js`):
  - correction de `renderGlobalFeedContentHtml(...)` pour éviter la corruption des balises `<a>` (ex: `mailto:`) dans la modale de lecture.
  - les mentions (`@...` / `@[Nom]`) sont désormais appliquées uniquement sur les noeuds texte rendus, et plus sur le HTML brut/attributs.
- Verification:
  - `node --check js/taskmda-team.js` OK.

## Correctif - Mai 2026 (warning Tailwind CDN local)

- UI shell (`taskmda-team.html` + `vendor/tailwindcss.js`):
  - suppression du warning console runtime Tailwind:
    - `cdn.tailwindcss.com should not be used in production...`
  - correction locale sans serveur/npm, sans impact fonctionnel sur le rendu existant.
- Verification:
  - warning Tailwind non affiche au chargement.

## Mise a jour incrementale - Mai 2026 (Lot 5: mini probe collaboratif executable - passe 45)

- Orchestrateur (`js/taskmda-team.js`):
  - ajout d un mini protocole executable de verification sync:
    - `runSharedQueueDebugProbe(durationMs)` (debug),
    - exposition `window.runSharedQueueDebugProbe`.
  - comportement:
    - capture snapshot files avant/apres une fenetre d observation,
    - calcule `deltaDropped`,
    - produit un verdict synthétique (`ok`/`warn`) + report detaille.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 5: integrity guard debug files - passe 44)

- Orchestrateur (`js/taskmda-team.js`):
  - ajout d un controle d integrite leger en mode debug:
    - `validateSharedQueueIntegrityInDebug()`.
  - controles:
    - tailles invalides/negatives des files et sets in-flight,
    - warning si `isSharedWriteProcessing` actif avec file vide,
    - warning si cardinalite `sharedWriteQueuedIds` < profondeur file principale.
  - integration dans le reporter periodique (`startSharedQueueDebugReporter`).
- Effet attendu:
  - detection precoce d etats incoherents pendant les tests collaboratifs sans impact production.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 5: reset metrics + export debug - passe 43)

- Orchestrateur (`js/taskmda-team.js`):
  - ajout de `resetSharedQueueMetrics()` pour reinitialiser les compteurs queue au reconnect/deconnect dossier partage.
  - ajout de `exportSharedQueueDebugSnapshot()` pour export compact de l etat agrege des 3 files en debug.
  - exposition debug globale: `window.exportSharedQueueDebugSnapshot`.
- Effet attendu:
  - comparaison de sessions collaborative plus fiable (compteurs remis a zero par session) + extraction rapide des metriques.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 5: health guard debug queue - passe 42)

- Orchestrateur (`js/taskmda-team.js`):
  - ajout d un garde-fou sante des files collaboratives (mode debug uniquement):
    - detection d augmentation rapide des `dropped` agregees (3 files),
    - seuil: `SHARED_QUEUE_HEALTH_DROP_ALERT_THRESHOLD = 3`,
    - cooldown anti-spam: `SHARED_QUEUE_HEALTH_ALERT_COOLDOWN_MS = 30000`.
  - comportement:
    - toast discret debug (`Debug sync: hausse des echecs queue (+N)`),
    - log detaille `[sync-queue:health-alert]` avec snapshot agrege.
- Effet attendu:
  - detection rapide des degradations de synchronisation en tests collaboratifs, sans bruit excessif.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 5: rapport debug agrege des files - passe 41)

- Orchestrateur (`js/taskmda-team.js`):
  - ajout d un rapport debug periodique agrege pour les 3 files collaboratives:
    - file evenements projet (`sharedWriteQueue`),
    - file messages globaux,
    - file workflow.
  - cadence: `SHARED_QUEUE_DEBUG_REPORT_INTERVAL_MS = 15000` (15s).
  - activation uniquement en mode debug (`taskmda_debug=1`) via:
    - `startSharedQueueDebugReporter()` au demarrage polling,
    - `stopSharedQueueDebugReporter()` a l arret polling.
- Effet attendu:
  - meilleure observabilite continue (debit, retries, drops, profondeur) pendant les tests collaboratifs.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 5: dedup in-flight workflow/messages - passe 40)

- Orchestrateur (`js/taskmda-team.js`):
  - ajout de deduplication in-flight pour les files auxiliaires:
    - `globalMessageSharedQueuedIds` pour `globalMessageSharedDeleteQueue`,
    - `workflowSharedQueuedChangeIds` pour `workflowSharedWriteQueue`.
  - les enqueues ignorent desormais les doublons tant que le meme `messageId`/`changeId` est deja en attente.
  - nettoyage des ids in-flight apres traitement (succes/echec) + reset explicite lors de connexion/deconnexion dossier partage.
- Effet attendu:
  - reduction de la contention I/O et des ecritures redondantes en mode collaboratif.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 5: files workflow/messages harmonisees - passe 39)

- Orchestrateur (`js/taskmda-team.js`):
  - extension de la discipline queue/backoff/metriques aux files auxiliaires:
    - `globalMessageSharedDeleteQueue`
    - `workflowSharedWriteQueue`
  - ajouts:
    - retry borné + backoff homogène via:
      - `writeGlobalMessageToSharedFolderWithRetry(...)`
      - `writeWorkflowChangeToSharedFolderWithRetry(...)`
    - métriques debug dédiées:
      - `globalMessageSharedQueueMetrics`
      - `workflowSharedQueueMetrics`
    - logging debug unifié via `logAuxSharedQueueMetrics(...)`.
- Effet attendu:
  - meilleure robustesse aux erreurs d ecriture transitoires et observabilite homogène des files collaboratives.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 5: queue sync collaborative v1 - passe 38)

- Orchestrateur (`js/taskmda-team.js`):
  - optimisation de la file d ecriture collaborative `sharedWriteQueue`:
    - priorisation des enqueues par type d evenement (`DELETE_*` > `UPDATE_*` > `CREATE_*`),
    - backoff homogène centralisé avec jitter (`getSharedWriteBackoffDelayMs`),
    - métriques debug de file (`sharedWriteMetrics`) + snapshots via `logSharedWriteMetrics(...)`.
  - conservation du contrat fonctionnel existant (retry borne, fallback notification).
- Effet attendu:
  - meilleure stabilité de la synchronisation en charge et meilleure observabilité en mode debug.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 3: instrumentation perf renderGlobalTasks - passe 37)

- Orchestrateur (`js/taskmda-team.js`):
  - ajout d une instrumentation legere en mode debug sur le wrapper `renderGlobalTasksWithEmptyState()`:
    - mesure de `renderGlobalTasksBase` via log `[perf] renderGlobalTasksBase(ms)= ...`
    - meta `viewMode`.
  - aucune incidence fonctionnelle hors mode debug (`taskmda_debug=1`).
- Effet attendu:
  - mesure objective des gains Lot 3 sur le rendu taches globales.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 3: instrumentation perf renderProjects - passe 36)

- Orchestrateur (`js/taskmda-team.js`):
  - ajout d une instrumentation legere en mode debug dans `renderProjects()`:
    - timing global `[perf] renderProjects(ms)= ...`
    - meta de contexte (`reason`, `totalProjects`, `pageItems`, `currentPage`, `viewMode`).
  - aucune incidence fonctionnelle hors mode debug (`taskmda_debug=1`).
- Effet attendu:
  - mesure objective des gains Lot 3 sur les parcours liste projets.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 3: patch incremental suppression bulk projets - passe 35)

- Orchestrateur (`js/taskmda-team.js`):
  - ajout de `tryRemoveProjectCardsIncremental(projectIds)` pour supprimer localement plusieurs cartes projet visibles.
  - integration dans `deleteSelectedProjectsBulk()`:
    - collecte des `projectId` supprimes,
    - tentative de patch DOM bulk,
    - fallback unique `renderProjects()` si patch incomplet/non applicable.
- Effet attendu:
  - suppression en masse plus fluide sur la liste projets, avec rerender complet reserve aux cas necessaires.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 3: patch incremental suppression carte projet - passe 34)

- Orchestrateur (`js/taskmda-team.js`):
  - ajout de `tryRemoveProjectCardIncremental(projectId)` pour retirer localement une carte projet visible dans `#projects-container`.
  - integration dans `deleteCurrentProject(...)` (flux dashboard): tentative de suppression DOM cible avant fallback `renderProjects()`.
- Effet attendu:
  - suppression projet plus fluide en vue liste, avec rerender complet seulement si le patch n est pas applicable.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 3: extension patch statut projet via edition - passe 33)

- Orchestrateur (`js/taskmda-team.js`):
  - extension du patch incrementel carte projet au flux `saveProjectEdits()`.
  - quand le statut projet change (incluant `termine` -> `en-cours`), tentative de patch DOM cible via `tryPatchProjectCardStatusIncremental(...)` avant fallback `renderProjects()`.
- Effet attendu:
  - transitions de statut plus fluides en vue liste, y compris les retours depuis `termine`.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 3: patch incremental carte projet statut - passe 32)

- Orchestrateur (`js/taskmda-team.js`):
  - ajout de helpers incrementaux carte projet:
    - `getProjectStatusChipHtml(...)`
    - `getProjectStatusProgressClass(...)`
    - `tryPatchProjectCardStatusIncremental(projectId, nextStatus)`
  - `markProjectCompleted(...)` tente desormais un patch DOM cible (badge statut, barre de progression, libelle, bouton `Realise`) avant fallback `renderProjects()`.
- Effet attendu:
  - mutation de statut projet plus fluide en vue liste, avec rerender complet seulement si patch impossible.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 3: extension gating sync/import projets - passe 31)

- Orchestrateur (`js/taskmda-team.js`):
  - extension de `isProjectsListViewActive()` sur des rafraichissements post-sync/import:
    - sync/chargement evenements
    - connexion dossier partage
    - bascule visibilite privee
    - import JSON
    - lecture dossiers projets
  - `renderProjects()` est desormais execute uniquement si la liste projets est visible.
- Effet attendu:
  - reduction de rerenders projets non visibles apres operations de sync/import.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 3: extension gating renderProjects - passe 30)

- Orchestrateur (`js/taskmda-team.js`):
  - extension de `isProjectsListViewActive()` sur plusieurs flux de mutation pour eviter des `renderProjects()` hors vue liste:
    - notification nouvel evenement projet (`notifyNewEvent`)
    - edition projet (`saveProjectEdits`)
    - suppression projet (`deleteProject`)
    - completion projet (`markProjectCompleted`)
- Effet attendu:
  - reduction de rerenders complets non visibles lors d operations en contexte detail/global.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 3: gating ciblé renderProjects - passe 29)

- Orchestrateur (`js/taskmda-team.js`):
  - ajout du helper `isProjectsListViewActive()`:
    - `workspaceMode === 'dashboard'`
    - ou `workspaceMode === 'project'` sans projet detail ouvert.
  - application sur le flux `conversion tache -> projet` pour eviter `renderProjects()` quand la liste projets n est pas visible.
- Effet attendu:
  - reduction d un rerender complet inutile apres conversion depuis contextes non-liste.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 3: gating rerender taches globales - passe 28)

- Orchestrateur (`js/taskmda-team.js`):
  - ajout du helper `isGlobalTasksViewActive()`.
  - remplacement de plusieurs conditions directes `workspaceMode/globalWorkspaceView` pour ne rerendre `renderGlobalTasks()` que si la vue `tasks` globale est active.
  - application sur des parcours de mutation taches (archive/restaure/supprime/termine/deplacement), auto-archivage et rafraichissements UI.
- Effet attendu:
  - reduction des rerenders complets inutiles quand l utilisateur est sur une autre vue globale.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 6: nettoyage final flags bound editor/workflow - passe 27)

- Editeur (`js/taskmda-editor.js`):
  - `dataset.boundEditorAction` -> `dataset.editorActionBound`
  - `dataset.boundDescriptionImageSelection` -> `dataset.editorDescriptionImageSelectionBound`
  - `dataset.boundDescriptionImage` -> `dataset.editorDescriptionImageBound`
- Workflow (`js/taskmda-workflow.js`):
  - `dataset.boundWorkflowWikiHelper` remplace par des flags explicites par bouton:
    - `dataset.workflowWikiSectionHelperBound`
    - `dataset.workflowWikiLinkHelperBound`
    - `dataset.workflowWikiPreviewHelperBound`
  - `dataset.boundWorkflowProcedureEditor` -> `dataset.workflowProcedureEditorActionBound`
- Verification:
  - `node --check js/taskmda-editor.js` OK
  - `node --check js/taskmda-workflow.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 6: guard partage doc preview clarifie - passe 26)

- Documents preview (`js/taskmda-team.js`, `js/taskmda-doc.js`):
  - conservation du guard partage `inlineDocPreviewBound` pour eviter les double-bindings entre orchestrateur et bundle doc.
  - clarification par constante locale `DOC_PREVIEW_SHARED_BIND_FLAG` + commentaire d intention dans les deux fichiers.
- Effet attendu:
  - meilleure lisibilite du contrat inter-modules, sans changement de comportement.
- Verification:
  - `node --check js/taskmda-team.js` OK
  - `node --check js/taskmda-doc.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 6: hygiene marker editor overlay - passe 25)

- Module editeur (`js/taskmda-editor.js`):
  - remplacement du marqueur generique `dataset.bound` sur l overlay image par `dataset.editorImageOverlayBound`.
- Effet attendu:
  - baisse du risque de collision de marquage et intention de binding plus explicite.
- Verification:
  - `node --check js/taskmda-editor.js` OK
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 6: hygiene flags toggles/select - passe 24)

- Orchestrateur (`js/taskmda-team.js`):
  - remplacement de marqueurs `dataset` semi-generiques par des noms explicites:
    - `dataset.toggleBound` -> `dataset.multiSelectToggleBound`
    - `dataset.toggleClickBound` -> `dataset.projectDocToggleClickBound`
    - `dataset.changeBound` -> `dataset.projectDocTaskChangeBound`
- Effet attendu:
  - marqueurs de binding plus lisibles et moins sujets aux collisions inter-zones.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 6: hygiene guards dataset docs projet - passe 23)

- Orchestrateur (`js/taskmda-team.js`):
  - remplacement de `dataset.bound` par des flags explicites dans le selecteur de taches des documents projet:
    - `dataset.projectDocSelectAllBound`
    - `dataset.projectDocClearSelectionBound`
    - `dataset.projectDocTaskOptionsBound`
    - `dataset.projectDocTaskFilterBound`
- Effet attendu:
  - suppression des marqueurs generiques restants sur cette zone et reduction du risque de collision de bindings.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Correctif - Mai 2026 (notes globales: recursion cache)

- Orchestrateur (`js/taskmda-team.js`):
  - correction de `getAllGlobalNotesCached()` qui appelait par erreur `getAllGlobalNotesCached()` (recursion infinie).
  - lecture source restauree vers `getAllDecrypted('globalNotes', 'noteId')`.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 6: hygiene guards dataset notes projet - passe 22)

- Notes projet (`js/taskmda-team.js`):
  - remplacement des flags dataset generiques/restants par des noms explicites:
    - `dataset.boundThemeSync` -> `dataset.projectNoteThemeInputBound` / `dataset.projectNoteThemeKnownBound`
    - `dataset.noteAutosaveBound` -> `dataset.projectNoteAutosaveBound`
    - `dataset.noteDraftBound` -> `dataset.projectNoteDraftBound`
- Effet attendu:
  - reduction du risque de collisions de marquage entre modales et bindings heterogenes.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 6: harmonisation guards dataset notes globales - passe 21)

- Notes globales (`js/taskmda-team.js`):
  - remplacement de guards generiques `dataset.bound` par des flags explicites:
    - `dataset.globalNoteTagsKnownBound`
    - `dataset.globalNoteLinkedTaskBound`
  - zone concernee: binding des listeners `tags connus` + `tache liee` dans l ouverture de la modale note globale.
- Effet attendu:
  - reduction du risque de collision de marquage entre bindings heterogenes.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 6: micro-factorisation scans DOM feed - passe 20)

- Fil d info (`js/taskmda-global.js`):
  - factorisation des scans DOM repetes des menus export feed dans un helper local:
    - `forEachOpenGlobalFeedExportMenu(visitor)`
  - reutilisation de ce helper dans:
    - `toggleGlobalFeedExportMenu(...)`
    - `handleGlobalFeedExportMenuDocumentClick(...)`
- Effet attendu:
  - suppression de duplication, maintenance plus simple, logique de fermeture centralisee.
- Verification:
  - `node --check js/taskmda-global.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 6: hygiene listeners global-messages - passe 19)

- Module messages globaux (`js/taskmda-global.js`):
  - ajout d une garde d idempotence dans `TaskMDAGlobalMessages.createModule(...).bindDom()`:
    - `let bound = false`
    - `if (bound) return; bound = true;`
- Effet attendu:
  - evite les double-bindings de listeners en cas de rebind involontaire.
- Verification:
  - `node --check js/taskmda-global.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 3: patch DOM feed creation - passe 18)

- Fil d info (`js/taskmda-global.js`):
  - `publishGlobalFeedPost(...)` (branche creation) tente desormais une insertion incrementale de la carte au lieu d un rerender complet direct.
  - ajout du helper `tryInsertGlobalFeedPostIncremental(post)`:
    - recalcul scope feed courant,
    - generation de la carte du nouveau post,
    - insertion DOM selon l ordre du scope filtre/tri (ancre suivante disponible, sinon append),
    - support du cas liste vide (remplacement de l etat vide),
    - mise a jour du resume feed (`renderGlobalFeedSummary`).
  - fallback automatique conserve vers `actions.renderGlobalFeed()` si insertion impossible.
- Verification:
  - `node --check js/taskmda-global.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 3: patch DOM feed edition - passe 17)

- Fil d info (`js/taskmda-global.js`):
  - `publishGlobalFeedPost(...)` (branche edition) tente desormais un patch incremental de la carte editee avant fallback rerender complet.
  - ajout du helper `tryPatchGlobalFeedPostEditIncremental(post)`:
    - recalcul scope feed courant,
    - regeneration de la carte cible uniquement (`buildGlobalFeedCardsHtml([post])`),
    - remplacement DOM de la carte `#global-feed-post-*`,
    - mise a jour du resume feed (`renderGlobalFeedSummary`).
  - fallback automatique conserve vers `actions.renderGlobalFeed()` si patch impossible (carte absente, post filtre, etc.).
- Verification:
  - `node --check js/taskmda-global.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 3: patch DOM feed suppression - passe 16)

- Fil d info (`js/taskmda-team.js`):
  - ajout de `tryPatchGlobalFeedPostDeleteIncremental(postId)`:
    - suppression locale de la carte `#global-feed-post-*` quand la vue feed est active,
    - mise a jour du resume feed via runtime (`renderGlobalFeedSummary`) quand possible,
    - fallback automatique sur `renderGlobalFeed()` complet si patch non applicable ou vue vide.
  - `deleteGlobalFeedPost(...)` utilise maintenant ce patch incremental avant fallback complet.
- Effet attendu:
  - suppression plus fluide des posts visibles, moins de rerenders complets.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 4: read-model documents globaux - passe 15)

- Documents globaux (`js/taskmda-team.js`):
  - ajout d un read-model memoire court (`GLOBAL_DOCS_READ_MODEL_TTL_MS = 1200ms`) avec cache liste + index `byId`.
  - ajout des helpers:
    - `invalidateGlobalDocsReadModel()`
    - `getAllGlobalDocsCached()`
    - `getGlobalDocByIdCached(docId)`
  - branchement des principaux consommateurs Notes/Feed/Read-modal vers `getAllGlobalDocsCached()`.
  - invalidation explicite ajoutee sur ecritures/suppressions `globalDocs` dans les parcours edition/liaison/docs.
  - invalidation defensive apres `deleteGlobalDocument(...)` et `addStandaloneDocuments(...)`.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 4: read-model notes globales - passe 14)

- Notes globales (`js/taskmda-team.js`):
  - ajout d un read-model memoire court (`GLOBAL_NOTES_READ_MODEL_TTL_MS = 1200ms`) avec cache liste + index `byId`.
  - ajout des wrappers centralises:
    - `getAllGlobalNotesCached()`
    - `getGlobalNoteByIdCached(noteId)`
    - `putGlobalNoteCached(note)` (avec invalidation)
    - `deleteGlobalNoteByIdCached(noteId)` (avec invalidation)
  - branchement des parcours notes (edition/suppression/migration + actions runtime modules) vers ces wrappers.
- Effet attendu:
  - diminution des lectures IndexedDB redondantes dans les cycles UI notes.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 4: read-model feed global - passe 13)

- Fil d info (`js/taskmda-team.js`):
  - ajout d un read-model memoire court pour le scope de rendu feed (`GLOBAL_FEED_READ_MODEL_TTL_MS = 1200ms`).
  - `renderGlobalFeed()` reutilise `getGlobalFeedRenderScopeCached(...)` au lieu de relire systematiquement le scope.
  - invalidation explicite du cache sur ecritures `globalPosts` (creation, mise a jour, suppression logique, sync dossier partage) et sur la passerelle runtime `putGlobalPost`.
- Effet attendu:
  - reduction des lectures redondantes IndexedDB lors des interactions feed rapprochées.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 3: harmonisation rerender feed - passe 12)

- Fil d info (`js/taskmda-team.js`):
  - ajout du helper `isGlobalFeedViewActive()` (source unique de verite).
  - remplacement des conditions repetees `workspaceMode/globalWorkspaceView` sur les rerenders `renderGlobalFeed()` post-mutation/sync.
  - harmonisation de deux injections runtime `isGlobalFeedView` pour reutiliser le helper.
- Effet attendu:
  - moins de duplication conditionnelle, maintenance plus simple, risque de divergence reduit.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Correctif - Mai 2026 (messages projet: allMessages undefined)

- Correction dans `js/taskmda-team.js`:
  - suppression d un bloc residuel hors fonction qui referencait `allMessages` sans declaration, provoquant `Uncaught ReferenceError`.
  - reintegration du controle de coherences `projectReactionPickerMessageId` au debut de `renderMessages(messages)`.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 3: rendu incremental fil d info global - passe 11)

- Fil d info global (`js/taskmda-team.js`):
  - `deleteGlobalFeedPost(...)` n impose plus un rerender complet hors vue active `Feed`.
  - rendu conserve a l identique quand la vue `Feed` est visible.
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 3: rendu incremental notes globales - passe 10)

- Notes globales (`js/taskmda-global.js`):
  - ajout de `isGlobalNotesViewActive()` et `rerenderGlobalNotesViewIfActive()`.
  - les mutations `favori`, `publication fil` et `suppression multiple` evitent desormais le rerender complet quand la rubrique `Notes` globale n est pas visible.
  - comportement conserve quand la vue Notes est active (rerender normal).
- Verification:
  - `node --check js/taskmda-global.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 2: audit code mort post-refactor - passe 9)

- Orchestrateur (`js/taskmda-team.js`):
  - suppression de fonctions orphelines non referencees apres verification:
    - `escapeOdsWhereValue`
    - `isProjectResourceLockedByOther`
    - `refreshGlobalMessageHiddenPeersForCurrentUser`
    - `renderMessagesLegacy`
    - `triggerWorkspaceRevealAnimation`
  - correction de structure locale suite a suppression (retrait d un bloc residuel legacy dans la zone messages).
- Verification:
  - `node --check js/taskmda-team.js` OK

## Mise a jour incrementale - Mai 2026 (Lot 2: centralisation utilitaires purs - passe 8)

- Orchestrateur:
  - suppression de `getSubtaskProgress` devenu orphelin dans `js/taskmda-team.js` (logique sous-taches deja deleguee au module `js/taskmda-tasks.js`).
- Effet attendu:
  - reduction d entropie (code mort retire) apres harmonisation sous-taches.

## Mise a jour incrementale - Mai 2026 (Lot 2: centralisation utilitaires purs - passe 7)

- Orchestrateur:
  - simplification des helpers sous-taches dans `js/taskmda-team.js` (`parseSubtasks`, `getSubtaskProgress`, `buildSubtaskProgressHtml`, `mergeSubtasksWithExisting`) vers des delegations directes `TaskMDATasks`.
  - suppression des fallbacks metier locaux dupliques; fallback minimal de surete conserve.
- Effet attendu:
  - reduction nette du code duplique entre orchestrateur et module `js/taskmda-tasks.js`.
  - maintenance concentree dans le module taches.

## Mise a jour incrementale - Mai 2026 (Lot 2: centralisation utilitaires purs - passe 6)

- Module taches (`js/taskmda-tasks.js`):
  - `formatExportDateTag` delegue desormais prioritairement a `TaskMDACoreUtils.formatExportDateTag`.
  - adaptation de format conservee (`_` -> `-`) pour garder la nomenclature de fichier historique cote export taches.
  - fallback local conserve si core-utils indisponible.
- Effet attendu:
  - reduction de duplication de logique de tag date d export.
  - convergence progressive des utilitaires d export.

## Mise a jour incrementale - Mai 2026 (Lot 2: centralisation utilitaires purs - passe 5)

- Core utils:
  - ajout de `formatDateTime(dateValue, emptyLabel)` dans `js/taskmda-core-utils.js`.
- Modules:
  - `js/taskmda-project.js`: `formatDateTime` delegue a `TaskMDACoreUtils.formatDateTime(..., '-')`.
  - `js/taskmda-file-watcher.js`: `formatDate` delegue a `TaskMDACoreUtils.formatDateTime(..., 'Jamais')`.
- Effet attendu:
  - alignement du formatage date/heure entre modules avec etiquette vide parametrable.
  - reduction de duplication locale.

## Mise a jour incrementale - Mai 2026 (Lot 2: centralisation utilitaires purs - passe 4)

- Projet notes (`js/taskmda-project.js`):
  - harmonisation des wrappers `escapeHtml` et `normalizeSearch` avec references `TaskMDACoreUtils` resolues une seule fois au chargement du module.
  - fallback local conserve (comportement stable) si `TaskMDACoreUtils` indisponible.
- Effet attendu:
  - reduction du bruit repetitif dans les helpers projet-notes.
  - alignement style delegation core avec les autres modules.

## Mise a jour incrementale - Mai 2026 (Lot 2: centralisation utilitaires purs - passe 3)

- Core utils:
  - ajout de `formatDate(dateValue)` dans `js/taskmda-core-utils.js`.
- Orchestrateur:
  - `js/taskmda-team.js` delegue `formatDate` a `TaskMDACoreUtils`.
- Effet attendu:
  - alignement du formatage de date sur un utilitaire unique.
  - baisse de duplication locale dans l orchestrateur.

## Mise a jour incrementale - Mai 2026 (Lot 2: centralisation utilitaires purs - passe 2)

- Modules:
  - `js/taskmda-file-watcher.js`: `escapeHtml` et `formatFileSize` deleguent desormais prioritairement a `TaskMDACoreUtils` (fallback local conserve).
  - `js/taskmda-notes-shared.js`: `escapeHtml` delegue desormais prioritairement a `TaskMDACoreUtils` (fallback local conserve).
- Effet attendu:
  - reduction des duplications de helpers transverses.
  - comportements alignes entre modules UI.

## Mise a jour incrementale - Mai 2026 (Lot 2: centralisation utilitaires purs - passe 1)

- Core utils:
  - ajout de `sharingModeBadge`, `matchesQuery`, `sanitizeFilenameSegment` dans `js/taskmda-core-utils.js`.
- Orchestrateur:
  - `js/taskmda-team.js` delegue maintenant ces fonctions a `TaskMDACoreUtils` (suppression de logique locale dupliquee).
- Effet attendu:
  - reduction des duplications structurelles et du risque d incoherence entre vues.

## Mise a jour incrementale - Mai 2026 (Lot 1: cloture extraction rendu digest)

- Orchestrateur:
  - extraction des derniers blocs digest restants (`split email body/signature`, `buildDigestContentHtml`, sanitation fragment) vers `js/taskmda-feed-digest-content.js`.
  - `js/taskmda-team.js` conserve des delegations minces via `feedDigestContentRuntime`.
  - ajout du script `taskmda-feed-digest-content.js` dans `taskmda-team.html` avant l orchestrateur.
- Effet attendu:
  - cloture du gisement digest du Lot 1 (UI + editor + MIME + PDF + content).
  - reduction supplementaire de la taille et du couplage de `js/taskmda-team.js`.

## Mise a jour incrementale - Mai 2026 (Lot 1: extraction loader pdf2md)

- Orchestrateur:
  - deplacement de `ensurePdf2MdModule` et de la logique `extractPdfMarkdownWithCdn` vers `js/taskmda-feed-digest-pdf.js`.
  - `js/taskmda-team.js` conserve une delegation mince de `extractPdfMarkdownWithCdn` via `feedDigestPdfRuntime`.
- Effet attendu:
  - amincissement supplementaire du bloc digest dans l orchestrateur.
  - centralisation complete des concerns PDF digest dans un module unique.

## Mise a jour incrementale - Mai 2026 (Lot 1: extraction digest PDF/render helpers)

- Orchestrateur:
  - extraction des helpers de structuration/rendu digest PDF vers `js/taskmda-feed-digest-pdf.js` (`buildPdfStructuredPage`, liens de page, trim compact, rendu markdown).
  - `js/taskmda-team.js` conserve des delegations minces via `feedDigestPdfRuntime`.
  - ajout du script `taskmda-feed-digest-pdf.js` dans `taskmda-team.html` avant l orchestrateur.
- Effet attendu:
  - nouvelle reduction du volume du bloc digest dans le fichier central.
  - meilleure maintenabilite des regles de rendu PDF dans un module dedie.

## Mise a jour incrementale - Mai 2026 (Lot 1: extraction digest MIME/email)

- Orchestrateur:
  - extraction du parsing MIME/email (`parseEmlDigest`, fallback `msg`, pont `postal-mime`) vers `js/taskmda-feed-digest-mime.js`.
  - `js/taskmda-team.js` conserve des delegations minces via `feedDigestMimeRuntime`.
  - suppression dans l orchestrateur des fonctions MIME devenues obsoletes (`postal-mime` loader + normalisation en-tetes email associee).
  - ajout du script `taskmda-feed-digest-mime.js` dans `taskmda-team.html` avant l orchestrateur.
- Effet attendu:
  - reduction nette du bloc digest dans le fichier central.
  - maintenance facilitee du parsing email dans un module metier dedie.

## Mise a jour incrementale - Mai 2026 (Lot 1: extraction digest editor)

- Orchestrateur:
  - extraction de `appendDigestBlocksToRichEditor` et `importProjectNoteDigestFromFiles` vers `js/taskmda-feed-digest-editor.js`.
  - `js/taskmda-team.js` conserve des wrappers de delegation minces via `feedDigestEditorRuntime`.
  - ajout du script `taskmda-feed-digest-editor.js` dans `taskmda-team.html` avant l orchestrateur.
- Effet attendu:
  - baisse supplementaire de la taille et du couplage du fichier central.
  - logique d import digest des editeurs centralisee dans un module metier/UI dedie.

## Mise a jour incrementale - Mai 2026 (Lot 1: extraction UI digest fil d info)

- Orchestrateur:
  - extraction des helpers UI digest (`normalizeGlobalFeedDigestView`, `pickGlobalFeedDigestImportMode`, `summarizeDigestText`) vers `js/taskmda-feed-digest-ui.js`.
  - `js/taskmda-team.js` conserve des delegations runtime minces via `feedDigestUiRuntime`.
  - ajout du script `taskmda-feed-digest-ui.js` dans `taskmda-team.html` avant l orchestrateur.
- Effet attendu:
  - reduction du bruit metier/UI digest dans le fichier central.
  - point unique de maintenance pour le comportement compact/complet des imports digest.

## Mise a jour incrementale - Mai 2026 (Lot 1: extraction utilitaires refs docs inline)

- Orchestrateur:
  - extraction des helpers docs inline (`buildInlineAttachedDocumentHtml`, `extractLinkedGlobalDocIdsFromHtml`, `stripInlineAttachedDocumentBlocksFromHtml`) vers un module dedie `js/taskmda-global-doc-ref-utils.js`.
  - `js/taskmda-team.js` conserve des delegations minces via `globalDocRefUtilsRuntime`.
  - ajout du script `taskmda-global-doc-ref-utils.js` dans `taskmda-team.html` avant l orchestrateur.
- Effet attendu:
  - reduction du volume et du couplage dans `js/taskmda-team.js`.
  - regroupement metier plus lisible pour la gestion des references documents inline.

## Mise a jour incrementale - Mai 2026 (Lot 1: global feed wrappers + fiabilisation scope)

- Global feed (orchestrateur):
  - suppression du wrapper one-liner local `publishGlobalFeedDigestFromFiles`; delegation inline dans le binding `TaskMDACommsUI`.
  - suppression du wrapper mort `resolveLinkedDocsForFeedPost` dans `js/taskmda-team.js`.
  - ajout de fonctions nommees locales `openGlobalFeedReference` et `openGlobalFeedPost`, puis exposition `window.*` associee.
  - harmonisation de `openGlobalFeedPostReadModal` et `openGlobalHubAggregatedNoteRead` en fonctions nommees locales avec exposition `window.*`.
  - factorisation des assignations `window.*` pass-through vers runtimes (`global-notes`, `global-feed`, `project-read-actions-ui`, `global-calendar`, `global-docs`) via helper unique `exposeRuntimeActionsToWindow(...)`.
  - objectif: reduire le bruit orchestrateur et fiabiliser les injections cross-modules (scope lexical explicite).

## Mise a jour incrementale - Mai 2026 (Lot 2: harmonisation utilitaire recherche)

- Projet notes (`js/taskmda-project.js`):
  - harmonisation de `normalizeSearch` avec `TaskMDACoreUtils.normalizeSearch` (delegation prioritaire + fallback local).
  - comportement conserve (`trim` final) pour eviter toute regression de filtrage.
  - harmonisation de `escapeHtml` avec `TaskMDACoreUtils.escapeHtml` (delegation prioritaire + fallback local).
  - micro-factorisation de `buildUnifiedCardHtml`: suppression de normalisations repetitives de `noteId` via variable locale unique `noteIdRaw`.
  - micro-factorisation de `defaultProjectActionsRenderer`: normalisation `noteIdRaw` centralisee avant echappement HTML.
  - micro-factorisation de `buildUnifiedCardHtml`: centralisation de `createdByRaw` pour eviter la repetition de conversions lors de la resolution auteur.
  - micro-factorisation de `buildUnifiedCardHtml`: pre-normalisation de `linkedTaskIds` (`linkedTaskIdsNormalized`) pour simplifier la resolution des labels de taches liees.
  - micro-factorisation de `buildUnifiedCardHtml`: extraction de `authorLabel` et `createdAtLabel` pour simplifier le template de carte.
  - micro-factorisation de `renderUnifiedNotesList`: extraction du blob de recherche dans `buildNoteSearchBlob(...)` pour reduire la duplication de logique de filtrage.

## Mise a jour incrementale - Mai 2026 (Lot 3: rendu incrementel notes projet - phase 1)

- Notes projet (`js/taskmda-team.js`):
  - ajout du helper `rerenderProjectNotesViewIfActive(...)`.
  - les mutations `pin/feed/archive/restore/delete` n imposent plus de rerender complet si la vue active n est pas `notes`.
  - le rendu reste coherent: l entree dans l onglet `notes` declenche deja `renderProjectNotes(...)`.
  - objectif: reduire les rerenders inutiles et ameliorer la fluidite hors vue Notes.
  - phase 2: patch incrementel carte unique sur `toggleProjectNoteFeedPublish` via `tryPatchProjectNoteCardIncremental(...)` quand les filtres n impactent pas presence/ordre (sinon fallback rerender complet).
  - phase 3: `renderProjectNotes(...)` differe le rendu complet hors onglet `notes` (conserve la mise a jour des options de liaison taches), pour reduire les recalculs inutiles.
  - phase 4: consolidation de garde via helper `isProjectNotesViewActive()` reutilise par `renderProjectNotes`, `rerenderProjectNotesViewIfActive` et la strategie incrementale.
  - phase 5: factorisation de la preparation des maps de rendu notes dans `buildProjectNotesRenderContext(...)` (reuse rendu complet + patch incremental carte).
  - phase 6: micro-optimisation `renderProjectNotes(...)`: construction du contexte de rendu retardee apres verification de disponibilite du renderer Notes.
  - phase 7: `tryPatchProjectNoteCardIncremental(...)` reutilise le contexte de la vue filtree (`visibleNotes`) pour eviter un recalcul partiel divergent.
  - phase 8: extraction d un helper commun `filterVisibleProjectNotes(...)` pour unifier le filtrage thematique entre rendu complet et patch incremental.
  - phase 9: suppression d une lecture redondante des notes dans `tryPatchProjectNoteCardIncremental(...)` (source unique `notesAll` pour la recherche note + filtrage visible).

## Mise a jour incrementale - Mai 2026 (Revue code: suppression doublon critique)

- Orchestrateur:
  - suppression d une definition dupliquee de `discoverAndLoadExistingProjects` dans `js/taskmda-team.js`.
  - suppression d une definition dupliquee de `renderProjectGroups` dans `js/taskmda-team.js`.
  - conservation de la version robuste (stats de chargement, gestion legacy shared-key, rattachement de cle, reconstruction locale).
  - conservation de la version `renderProjectGroups` la plus complete (membres, selection, edition groupe).
  - objectif: eliminer un risque d entropie et de divergence fonctionnelle silencieuse.

## Mise a jour incrementale - Mai 2026 (Lot 1: orchestrateur aminci)

- Groupes projet:
  - extraction du rendu `renderProjectGroups` vers `js/taskmda-project-members-domain.js`.
  - `js/taskmda-team.js` conserve un wrapper de delegation mince vers `projectMembersDomainRuntime`.
  - injection explicite des dependances de rendu (membres resolus, echappement HTML, fallback annuaire) dans le module domaine.
- Groupes utilisateurs projet:
  - extraction du rendu `renderProjectUserGroups` vers `js/taskmda-project-members-domain.js`.
  - `js/taskmda-team.js` conserve un wrapper de delegation mince vers `projectMembersDomainRuntime`.
- Invitations projet:
  - extraction du rendu `renderProjectInvitations` vers `js/taskmda-project-members-domain.js`.
  - `js/taskmda-team.js` conserve un wrapper de delegation mince vers `projectMembersDomainRuntime`.
- Membres projet:
  - extraction du rendu `renderProjectMembers` vers `js/taskmda-project-members-domain.js`.
  - `js/taskmda-team.js` conserve un wrapper de delegation mince vers `projectMembersDomainRuntime`.
- Thematiques projet:
  - extraction du rendu `renderProjectThemes` vers `js/taskmda-project-members-domain.js`.
  - `js/taskmda-team.js` conserve un wrapper de delegation mince vers `projectMembersDomainRuntime`.
- Matrice des droits projet:
  - extraction du rendu `renderProjectPermissionMatrix` vers `js/taskmda-project-members-domain.js`.
  - conservation de l etat `projectPermissionDetailsOpen` dans l orchestrateur, injecte en lecture au module domaine.
  - `js/taskmda-team.js` conserve un wrapper de delegation mince vers `projectMembersDomainRuntime`.
  - extraction de l action `toggleProjectPermissionDetails` vers le module domaine, avec listener orchestrateur deleguant prioritairement au runtime.
- Selecteurs de roles projet:
  - extraction du rendu `renderProjectRoleSelectors` vers `js/taskmda-project-members-domain.js`.
  - `js/taskmda-team.js` conserve un wrapper de delegation mince vers `projectMembersDomainRuntime`.
- Attribution des roles projet:
  - extraction de `getAssignableProjectRolesForUser` vers `js/taskmda-project-members-domain.js`.
  - `js/taskmda-team.js` supprime sa version locale et injecte `getProjectRoleCatalog` + `normalizeProjectRoleBase` au module domaine.
- Autocompletion annuaire des membres:
  - extraction de `renderMemberDirectoryAutocomplete` vers `js/taskmda-project-members-domain.js`.
  - `js/taskmda-team.js` conserve un wrapper de delegation mince vers `projectMembersDomainRuntime`.
- Binds DOM collaboration projet:
  - extraction des listeners `membres/invitations/groupes/thematiques/permissions` vers `bindDom()` dans `js/taskmda-project-members-domain.js`.
  - simplification de `js/taskmda-team.js` avec un appel unique `projectMembersDomainRuntime.bindDom()`.
  - extraction des listeners d onglets `settings` projet (`overview/members/collab/themes/permissions/structure`) vers `bindDom()` du module domaine.
  - extraction de `setProjectSettingsTab` vers `js/taskmda-project-members-domain.js` (validation onglet + application vue via dependances injectees).
  - `js/taskmda-team.js` conserve un wrapper de delegation avec fallback local.
  - reduction des wrappers pass-through restants (`removeProjectMember`, `selectUserGroup`, `deleteUserGroup`) en assignations globales directes vers le runtime.
  - suppression du bloc de wrappers pass-through `invitations/groupes/thematiques` dans `js/taskmda-team.js`; remplacement par appels runtime directs + exposition `window.*` minimale pour les handlers `onclick`.
  - nettoyage mecanique de doublons consecutifs `refreshLinkedPendingSummaries()` dans `js/taskmda-team.js` (notes/projets/global), sans changement fonctionnel attendu.
  - suppression d un doublon d appel `populateProjectDeadlineForm('project', null)` dans `openNewProjectModal` (`js/taskmda-team.js`).
  - suppression des derniers wrappers de rendu collaboration dans `js/taskmda-team.js` (`renderProjectRoleSelectors`, `renderProjectMembers`, `renderProjectUserGroups`, `renderProjectPermissionMatrix`) au profit d appels runtime directs.
  - correctif de compatibilite handlers inline: exposition globale `window.deleteProjectGroup` restauree pour les actions `onclick` rendues par le module domaine.
  - factorisation du rendu collaboration projet dans `renderProjectCollaborationPanels(...)` (`js/taskmda-team.js`) pour supprimer les blocs de delegation repetes.
- Global notes/feed (orchestrateur):
  - suppression de wrappers one-liner morts (non utilises) pour les actions bulk notes globales (`setGlobalNotesPage` local, bulk selection/delete helpers, favorite helper, ouverture modal export).
  - conservation des points d entree globaux actifs via `window.*` relies directement au runtime.
  - suppression du wrapper local `closeGlobalNotesBulkExportModal` et bascule vers appels runtime directs.
  - suppression des wrappers locaux `openGlobalFeedReference` / `openGlobalFeedPost`; remplacement par appels runtime directs (locaux + `window.*`).
  - suppression de wrappers feed non utilises (`refreshGlobalFeedFilterButtons`, `renderGlobalFeedSummary`) et inline de `publishGlobalFeedPost` dans `TaskMDACommsUI.bind`.
  - suppression du wrapper local `openGlobalFeedPostReadModal`; exposition `window.*` directement branchee sur le runtime.
  - suppression de wrappers notes/federation non utilises (`buildGlobalNoteCardHtml`, `buildGlobalHubProjectNoteRef`, `parseGlobalHubProjectNoteRef`, `openGlobalHubAggregatedNoteRead` local), avec exposition `window.*` directe runtime conservee pour l ouverture agregée.

## Mise a jour incrementale - Mai 2026 (Refactor Editor module boundary)

- Editeur projet:
  - encapsulation de `js/taskmda-editor.js` dans une IIFE stricte `initTaskMDAEditorModule(global)` pour aligner le pattern module du projet.
  - suppression du monkey-patching direct de `applyProjectDescriptionEditorAction`; remplacement par une fonction explicite `applyProjectDescriptionEditorActionEnhanced`.
  - exposition d une API module `window.TaskMDAEditor` (`insertHtmlAtCursor`, `ensureProjectDescriptionQuillEditor`, `initProjectDescriptionEditors`, actions editor) avec alias globaux de compatibilite pour ne pas casser l orchestrateur existant.
  - conservation du comportement `emoji` via appel explicite a la version enhanced dans les binds toolbar.
  - correction interop digest: dans `appendDigestBlocksToEditorById` (`js/taskmda-team.js`), appel explicite de `window.TaskMDAEditor.insertHtmlAtCursor` pour eviter le conflit de signature avec le helper local `insertHtmlAtCursor(editable, html)`.
  - extraction de l interop digest-editeur vers `js/taskmda-editor-interop.js` (`TaskMDAEditorInterop.createModule`) avec delegation runtime depuis `js/taskmda-team.js`.
  - chargement du module `taskmda-editor-interop.js` dans `taskmda-team.html` avant `taskmda-team.js`.
  - extraction de `requestDigestImportForEditor` vers `TaskMDAEditorInterop` (picker fichiers + extraction digest + insertion + post-traitements), avec wrapper de delegation dans `js/taskmda-team.js`.
  - suppression des fallbacks dupliques dans `js/taskmda-team.js` pour `appendDigestBlocksToEditorById` et `requestDigestImportForEditor`: wrappers runtime purs, logique conservee uniquement dans `TaskMDAEditorInterop`.
  - simplification de wrappers `globalFeedRuntime` dans `js/taskmda-team.js` (`publishGlobalFeedDigestFromFiles`, `resolveLinkedDocsForFeedPost`, `publish/open/reference`, `refresh/render summary`) avec appels optionnels directs pour reduire le bruit orchestration.
  - `renderGlobalFeed` (`js/taskmda-team.js`) bascule en orchestration pure: suppression de la branche fallback locale (filtrage/tri/rendu scope) et delegation complete a `TaskMDAGlobalFeed.prepareGlobalFeedRenderScope` + `buildGlobalFeedCardsHtml`, avec garde explicite "module indisponible".
  - `renderGlobalNotes` bascule egalement en orchestration pure: extraction du scope/rendu vers `TaskMDAGlobalNotes.renderGlobalNotes` (`js/taskmda-global.js`) et conservation dans `js/taskmda-team.js` du pre-hook migration + layout seulement.
  - enrichissement de l etat injecte a `TaskMDAGlobalNotes` (getters `search/scope/origin/sort/theme`) et injection de `renderGlobalNotesThemeTabs` pour une orchestration Notes complete cote module.
  - harmonisation de wrappers orchestrateur `TaskMDAAppInit` dans `js/taskmda-team.js` (`initApp`, `handleSelectFolder`, `handleContinueWithoutFolder`, `handleLogout`) vers des delegations compactes avec fallback d erreur identique.
  - simplification des wrappers `discussionInputUiRuntime` dans `js/taskmda-team.js` (`insertTextAtCursor`, `setDiscussionInputPlaceholder`, `getDiscussionInputPlainText`, `getDiscussionInputHtml`, `clearDiscussionInput`) avec delegation prioritaire module et fallback minimal.
  - simplification des wrappers `attachmentsUiRuntime` dans `js/taskmda-team.js` (`readMessageFiles`, `renameFileExtension`, `optimizeMessageAttachment`, `buildInlineMessageImageHtml`, `insertImageFilesIntoDiscussionInput`) avec delegations compactes et fallback conserve.
  - simplification du lot wrappers `docStorageBindingRuntime` a fallback trivial dans `js/taskmda-team.js` (`resetDocumentPreviewInlineEditingState`, `canUseSharedFilesystemDocumentStorage`, `resolve/hydrateDocumentDataForRuntime`, `inferStorage*FromPath`, `maybeRelocateStoredDocumentByTheme`) avec delegations compactes.
  - harmonisation des wrappers `docPreviewInlineUiRuntime` dans `js/taskmda-team.js` (`normalize/getFieldValue`, `mergeContextDoc`, `refreshInlineDisplay`, `start/init inline edit`) en style delegation compacte, sans changement de logique fallback.
  - harmonisation d un lot `taskLifecycleDomainRuntime` dans `js/taskmda-team.js` (`close/open task convert modal`, `open task create modal with status`, `openTaskModal`, `archive/toggleSubtask/removeAttachment`) en delegations compactes.
  - harmonisation d un lot `projectMembersDomainRuntime` dans `js/taskmda-team.js` (invitations, groupes projet, themes projet, membres projet, groupes utilisateurs) en delegations compactes.
  - harmonisation d un lot `shellUiRuntime` / `viaAnnuaireUiRuntime` dans `js/taskmda-team.js` (delegations compactes avec fallback UI conserve quand necessaire).
  - harmonisation du lot preview modal (`docPreviewModalUiRuntime` / `docStorageBindingRuntime`) dans `js/taskmda-team.js` avec delegations compactes sur `resolve/open/close` preview et fallback modal conserve.
  - harmonisation d un lot `globalDocsRuntime` / `docStorageBindingRuntime` dans `js/taskmda-team.js` (upload modal, preview/download by ref, binding modal/read mode/actions, readDocumentFilesFromInput) en delegations compactes avec fallbacks conserves.
  - harmonisation complementaire `taskLifecycleDomainRuntime` / `docStorageBindingRuntime` / `appInitRuntime` / `viaAnnuaireUiRuntime` dans `js/taskmda-team.js` (wrappers et handlers evenements compactes, comportement conserve).
  - harmonisation finale des wrappers restants `globalNotesRuntime` / `editorInteropRuntime` dans `js/taskmda-team.js` (delegations compactes, comportement conserve).
  - passe finale de ce cycle: reduction supplementaire des wrappers runtime (app init, message group channel, storage path display) et baisse du compteur `if (runtime?....)` de 46 a 40.
  - factorisation de la fermeture modale tache (escape + backdrop) via helper unique `closeTaskModalAndResetWithFallback`, reduction de duplication et compteur wrappers runtime a 39.
  - passe de compactage supplementaire: remplacement de checks runtime inline par delegations via references locales (global docs/feed/preview + calendar/notes render bridges), compteur `if (runtime?....)` reduit de 39 a 23.
  - passe de balayage final des wrappers: conversion massive en delegations via references locales (`shell`, `annuaire`, `preview inline/modal`, `attachments`, `discussion input`), compteur `if (runtime?....)` reduit de 23 a 3.

## Mise a jour incrementale - Mai 2026 (Refactor Global Notes: selection multiple deleguee au module)

- Orchestrateur / Notes globales:
  - extraction de la logique de selection multiple des notes globales hors `js/taskmda-team.js` vers le module `TaskMDAGlobalNotes` dans `js/taskmda-global.js`.
  - deplacement des comportements `toggle/select all/delete` de la selection bulk et de la mise a jour UI associee dans le module domaine.
  - deplacement des actions `favori` et `publication/retrait fil` (`toggleGlobalNoteFavorite`, `toggleGlobalNoteFeedPublish`) dans le module domaine.
  - deplacement des exports de note globale (`exportGlobalNote`, `exportGlobalNoteAsPdf`, `exportGlobalNoteAsDocx`) dans le module domaine.
  - deplacement de la gestion du menu export note (`toggleGlobalNoteExportMenu`, `closeGlobalNoteExportMenu`) dans le module domaine.
  - deplacement de la fermeture au clic exterieur des menus export de notes (`handleGlobalNotesExportMenuDocumentClick`) dans le module domaine.
  - deplacement de l export multiple des notes selectionnees (`exportSelectedGlobalNotesAsZip`) dans le module domaine, incluant les formats HTML/TXT/PDF/DOCX.
  - deplacement du helper PDF notes (`generatePdfBlobForNote`) dans le module domaine, avec wrapper de compatibilite dans l orchestrateur.
  - deplacement des exports du fil d information (`exportGlobalFeedPost`, `exportGlobalFeedPostAsPdf`, `exportGlobalFeedPostAsDocx`) dans le module domaine `TaskMDAGlobalFeed`.
  - deplacement de la gestion du menu export du fil (`toggleGlobalFeedExportMenu`, `closeGlobalFeedExportMenu`) et de sa fermeture au clic exterieur (`handleGlobalFeedExportMenuDocumentClick`) dans le module domaine.
  - suppression des wrappers feed redondants dans `js/taskmda-team.js`; exposition `window.*` des actions export feed directement depuis `globalFeedRuntime` (pattern aligne avec `globalNotesRuntime`).
  - extension de `TaskMDAProjectReadActionsUI` (`js/taskmda-project.js`) pour exposer `exportProjectNote`, `toggleProjectNoteExportMenu`, `closeProjectNoteExportMenu`.
  - alignement orchestrateur: exposition `window.*` des actions export note projet via `projectReadActionsUiRuntime` (suppression des affectations globales en dur pre-runtime).
  - deplacement complet du corps metier export note projet (HTML/TXT/PDF/DOCX) dans `TaskMDAProjectReadActionsUI` avec injections explicites; suppression du bloc volumineux equivalent dans `js/taskmda-team.js` et retrait du chemin transitoire `exportProjectNoteRaw`.
  - deplacement de `openGlobalFeedPostReadModal` vers `TaskMDAGlobalFeed` (lecture detail post + refs/documents lies + binder actions inline), avec delegation runtime dans `js/taskmda-team.js`.
  - deplacement de `buildGlobalNoteCardHtml` vers `TaskMDAGlobalNotes` (rendu carte notes globales, badges, docs lies, actions inline), avec wrapper de delegation dans `js/taskmda-team.js`.
  - deplacement de `buildGlobalHubProjectNoteRef`, `parseGlobalHubProjectNoteRef` et `openGlobalHubAggregatedNoteRead` vers `TaskMDAGlobalNotes`, avec wrappers de delegation dans l orchestrateur.
  - extraction de l agregation des notes globales + notes projet proprietaire (`collectGlobalNotesAggregationContext`) dans `TaskMDAGlobalNotes`, avec consommation directe depuis `renderGlobalNotes`.
  - extraction du bloc de filtrage/tri de `renderGlobalNotes` vers `TaskMDAGlobalNotes.filterAndSortGlobalNotes` (filtres origine/visibilite/theme/recherche + tris recent/oldest/favorites/alpha).
  - extraction du rendu pagine de `renderGlobalNotes` vers `TaskMDAGlobalNotes.renderGlobalNotesResults` (comptage, etat vide, branche selection multiple, branche renderer unifie, fallback cartes, pagination).
  - extraction du post-traitement UI de `renderGlobalNotes` vers `TaskMDAGlobalNotes.finalizeGlobalNotesRenderUi` (tabs actives, focus scroll, refresh bulk UI, bind preview/download inline docs).
  - extraction du pre-traitement des documents lies des notes globales vers `TaskMDAGlobalNotes.collectGlobalNotesLinkedDocsContext` (maps `linkedDocsByNoteId` / `linkedDocCountByNoteId`).
  - segmentation supplementaire par outil: creation de `js/taskmda-global-notes-renderer.js` avec classe `TaskMdaGlobalNotesRenderer` (pipeline notes globales), utilisee par `TaskMDAGlobalNotes` pour l agregation, les docs lies et le filtrage/tri.
  - delegation complete du rendu/finalisation des notes globales depuis `TaskMDAGlobalNotes` vers `TaskMdaGlobalNotesRenderer` (`renderGlobalNotesResults`, `finalizeGlobalNotesRenderUi`) pour garder `js/taskmda-global.js` plus mince.
  - ajout d un builder de cartes dedie `js/taskmda-global-notes-card-builder.js` (`TaskMdaGlobalNotesCardBuilder`) et delegation de `buildGlobalNoteCardHtml` pour separer la composition HTML du pipeline de rendu.
  - ajout d un utilitaire dedie `js/taskmda-global-notes-ref.js` (`TaskMDAGlobalNotesRef`) pour `buildGlobalHubProjectNoteRef` / `parseGlobalHubProjectNoteRef`, consomme depuis `TaskMDAGlobalNotes`.
  - regroupement thematique UI (Notes): extraction du menu export vers `js/taskmda-global-notes-export-menu.js` (`toggle/close/outside-click`), avec delegation depuis `TaskMDAGlobalNotes`.
  - regroupement thematique UI (Read Modal): extraction de `TaskMDAGlobalReadActionsUI` et `TaskMDAGlobalReadInlineUI` de `js/taskmda-global.js` vers `js/taskmda-global-read-actions-ui.js` et `js/taskmda-global-read-inline-ui.js`.
  - regroupement thematique UI (Notes Filters): extraction de `TaskMDAGlobalNotesFiltersUI` de `js/taskmda-global.js` vers `js/taskmda-global-notes-filters-ui.js`.
  - regroupement thematique Notes (Navigation): extraction de la navigation des refs notes projet (`build/parse/openGlobalHubAggregatedNoteRead`) vers `js/taskmda-global-notes-navigation.js` avec delegation depuis `TaskMDAGlobalNotes`.
  - lot Notes-Read: extraction du contenu de `openGlobalNoteReadModal` hors `js/taskmda-team.js` vers `js/taskmda-global-notes-read-modal-content.js` (hydration read modal, docs lies, binds preview/download/delete), avec delegation runtime.
  - lot Notes-Read (suite): extraction de `closeGlobalReadModal` dans le meme module `js/taskmda-global-notes-read-modal-content.js`, avec delegation runtime depuis `js/taskmda-team.js`.
  - lot Notes-Read (suite): extraction de `beginGlobalReadInlineEdit` et `saveGlobalReadInlineEdit` vers `js/taskmda-global-notes-read-inline-edit.js`, avec delegation runtime et conservation des helpers inline existants.
  - lot Notes-Read (suite): extraction de `canInlineEditGlobalReadModal` et `cancelGlobalReadInlineEdit` dans `js/taskmda-global-notes-read-inline-edit.js`, avec delegation runtime depuis `js/taskmda-team.js`.
  - lot Notes-Read (suite): extraction de `isElementInsideGlobalReadInlineEdit` et `placeCaretAtEndOfElement` vers `js/taskmda-global-notes-read-inline-edit.js`, avec wrappers de delegation dans `js/taskmda-team.js`.
  - lot Notes-Read (suite): extraction de `ensureGlobalReadInlineQuillUi` et `resetGlobalReadInlineEditState` vers `js/taskmda-global-notes-read-inline-edit.js`, avec wrappers de delegation et etat Quill injecte (`setInlineQuill`).
  - exposition des wrappers globaux associes (`window.exportGlobalNote*`) depuis le runtime module pour conserver la compatibilite des handlers `onclick`.
  - `js/taskmda-team.js` conserve des wrappers fins de delegation (`updateGlobalNotesBulkDeleteUi`, `setGlobalNotesBulkSelectionMode`, `toggleGlobalNoteBulkSelection`, `selectAllVisibleGlobalNotesForBulkDelete`, `deleteSelectedGlobalNotes`).
  - injection explicite des dependances metier via `createModule` (etat bulk, selection courante, droits de suppression, suppression store, desindexation feed, rafraichissement feed).
  - objectif: reduire le poids de l orchestrateur et poursuivre la trajectoire de refactor par domaines sans changement fonctionnel attendu.

## Mise a jour incrementale - Mai 2026 (Annuaire: recherche par numero FINESS dans le champ texte)

- Referentiels / Annuaire ESMS:
  - le champ texte de recherche (`Nom etablissement`) accepte maintenant explicitement la saisie d un numero FINESS.
  - ajout d un chemin de recherche direct par FINESS (`nofinesset` / `nofinessej`) en complement du filtrage departemental.
  - fusion + dedoublonnage des resultats pour garantir la remontee de l etablissement cible quand un FINESS est saisi.
  - mise a jour du placeholder UI: `Nom etablissement ou FINESS (optionnel)`.

## Mise a jour incrementale - Mai 2026 (Miniatures automatiques des documents)

- Documents (global + projet):
  - generation locale automatique d une miniature a l import pour les images (`image/*`) et les PDF (`application/pdf`, page 1 via `pdf.js`).
  - stockage de la miniature dans les metadonnees document (`thumbnailDataUrl`) pour affichage immediat dans les cartes.
  - fallback conserve sur icone document quand aucune miniature n est disponible (formats non pris en charge ou echec rendu).
  - affichage de la miniature a gauche des cartes documents dans les vues `Documents` (transverse et projet), avec style dedie clair/sombre.
  - correctif de propagation: la miniature est maintenant conservee dans tous les flux de persistence concernes (`globalDocs` et creation/lecture des cartes projet), ce qui corrige les cas ou elle etait generee mais non affichee.
  - fallback icone par type active (image, PDF, tableur, Word, presentation, texte, archive, generique).

## Mise a jour incrementale - Mai 2026 (Dashboard fil d info: retour ligne Projet)

- Dashboard / fil d information:
  - correctif du parsing des retours ligne dans `renderDashboardNews` (`split('\n')` au lieu de `split('\\n')`) pour conserver la separation entre le titre de tache et la ligne `Projet: ...`.
  - normalisation defensive du titre de carte pour forcer un retour ligne avant `Projet:` quand la mention est collee au titre.
  - ajustement CSS `.dashboard-news-text` avec `white-space: pre-line` pour afficher correctement le saut de ligne.

## Mise a jour incrementale - Mai 2026 (Bouton general projet contextuel)

- Projet / ergonomie:
  - le bouton general `Nouvelle Tache` (`#btn-add-task`) adapte maintenant son action a l onglet projet actif.
  - onglet `Notes` -> ouverture de la modale `Nouvelle note`.
  - onglet `Documents` -> ouverture de la modale d ajout de document.
  - onglet `Discussion` -> focus automatique du composeur de message.
  - autres onglets de travail -> creation de tache (comportement historique conserve).
  - le libelle/icone/etat desactive du bouton sont synchronises selon la vue active et les droits.
  - correctif UX: infobulle/tooltip du bouton synchronisee avec l action contextuelle (plus de tooltip fige `Nouvelle Tache`).

## Mise a jour incrementale - Mai 2026 (Fil d info: fallback titre references)

- Fil d information transverse:
  - quand un post n a pas de titre explicite, le titre affiche prend desormais en priorite la reference tache, puis la reference projet, avant le fallback `Sans titre`.
  - correction appliquee dans le module domaine `js/taskmda-global.js` (`taskmda-global-feed`).

## Mise a jour incrementale - Mai 2026 (Reference interne projets/taches)

- Projets:
  - ajout d un champ `Reference interne` dans les modales `Nouveau projet` et `Modifier le projet`.
  - sauvegarde de la reference dans les payloads `CREATE_PROJECT` et `UPDATE_PROJECT`.
- Taches:
  - ajout d un champ `Reference interne` dans la modale de creation/edition de tache.
  - sauvegarde de la reference pour les taches projet (`CREATE_TASK` / `UPDATE_TASK`) et les taches hors projet (`globalTasks`).

## Mise a jour incrementale - Mai 2026 (Refactor documentaire taskmda-team.js)

- Orchestrateur:
  - ajout de commentaires de maintenance sur le bloc indicateurs UI de chargement/synchronisation (`showLoading`, `runWithLoading`, `runWithoutGlobalLoading`, `setInlineSaveIndicator`, `updateSyncStatus`, `updateBackgroundSyncStatus`).
  - objectif: preparer l extraction modulaire progressive sans modifier le comportement fonctionnel.
  - extraction du bloc harmonisation modales vers `js/taskmda-modal-ui-harmonizer.js` (icones labels modaux + normalisation boutons fermer).
  - `js/taskmda-team.js` conserve des wrappers fins pour limiter l impact et garder l orchestration centrale stable.
  - extraction du bloc harmonisation boutons d action/tooltips vers `js/taskmda-action-ui-harmonizer.js` (decor action buttons, catalogues semantiques, couche tooltip, observers DOM).
  - `js/taskmda-team.js` conserve des wrappers de compatibilite et injecte les dependances UI (`normalizeAction*`, mode d affichage, option tooltips).

## Mise a jour incrementale - Mai 2026 (Export annuel taches accomplies Excel)

- Taches (rubrique transverse):
  - ajout d un bouton `Export accomplies (Excel)` dans la barre d actions de la vue Taches.
  - export annuel des taches au format `.xlsx` (projets + hors projet), avec saisie de l annee cible (`YYYY`).
  - filtre metier sur les taches accomplies (`status = termine`) et conservation des metadonnees utiles (source, projet, responsable, thematique, dates, visibilite, archivage, description).
  - implementation regroupee dans le module domaine `js/taskmda-tasks.js` via `exportCompletedTasksYearXlsx`.

## Mise a jour incrementale - Mai 2026 (Refactor ciblé taskmda-team.js)

- Orchestrateur:
  - ajout d un helper `getGlobalTasksRenderContext` pour mutualiser la collecte des taches globales et des etats projet associes.
  - reduction des lectures IndexedDB redondantes lors du rendu de la rubrique `Taches` (base + post-traitement empty state).
  - ajout de commentaires de maintenance sur le cycle de rendu global des taches (cache contexte + post-traitement UI).
  - aucun changement fonctionnel attendu sur les vues/filters existants.
  - lot 2: factorisation de la modale detail tache avec helpers `getGlobalTaskDetailModalElements` et `renderGlobalTaskDetailCommonSection` pour reduire la duplication entre `openGlobalTaskDetails` et `openProjectTaskDetails` (sans changement de comportement attendu).
  - lot 3: factorisation du rendu des pieces jointes de la modale detail tache via `renderGlobalTaskDetailAttachments` (cas piece jointe simple + cas documents projet lies), sans changement fonctionnel attendu.
  - lot 4: factorisation du wiring des actions footer de la modale detail tache (`convert/email/edit/archive/delete`) via `wireGlobalTaskDetailActions`, avec callbacks injectes par contexte (global/projet), sans changement fonctionnel attendu.
  - lot 5: factorisation de l initialisation du contexte detail tache (`currentGlobalTaskDetailContext`, `currentGlobalTaskDetailResolved`, `currentGlobalTaskDetailRef`) via `buildTaskDetailContextPayload` et `setAndRenderTaskDetailContext`, sans changement fonctionnel attendu.
  - lot 6: factorisation de la preparation commune des variables de modale (`canEdit/canArchive/canDelete`, `sourceProjectName`, `groupName`, `canToggleSubtasks`) via `buildTaskDetailModalCommonMeta`, sans changement fonctionnel attendu.
  - lot 7: factorisation de la construction du bloc `resolved` projet via `buildProjectTaskResolved`, reutilise dans `openProjectTaskDetails` et `setAndRenderTaskDetailContext`.

## Mise a jour incrementale - Mai 2026 (Correctif Mes documents: AbortError showOpenFilePicker)

- Documents:
  - correction de `pickLinkedDocuments` dans `js/taskmda-team.js` pour intercepter `AbortError` (annulation utilisateur de la boite de dialogue `showOpenFilePicker`).
  - l annulation est maintenant traitee comme un cas normal (retour `[]`) sans erreur non capturee en console.

## Mise a jour incrementale - Mai 2026 (Durcissement securite chiffrement partage)

- Securite:
  - suppression de la persistance de cle partagee en clair dans le dossier partage (`shared-key.json` n est plus ecrit ni importe).
  - suppression du fallback d ecriture d evenements en JSON clair quand la cle partagee est indisponible.
  - ecriture partagee strictement chiffree: si la cle partagee manque, l ecriture est refusee.
  - activation du mode partage durcie: passphrase requise lorsqu aucune cle partagee locale n existe.
  - micro-lot migration legacy: detection des fichiers historiques `shared-key.json` dans les projets partages, ignorage volontaire de ces fichiers et alerte UI explicite (toast + notification).
  - action UI ajoutee dans la notification legacy: bouton `Marquer comme traite` qui enregistre localement les projets deja audites et evite la reaffichage de l alerte a la reconnexion.
  - correctif runtime: correction d un `ReferenceError` sur `auditedLegacySharedKeys` lors de la connexion dossier partage (scope de variable dans `discoverAndLoadExistingProjects`).
  - correctif collaboration: lors de la decouverte d un projet avec evenements `v1-e2e-encrypted` sans cle locale, demande de passphrase pour deriver/rattacher la cle partagee localement, puis chargement du projet.
  - ajout d une UI dediee `Rattacher un projet partage` (projectId + passphrase) dans Referentiels > Identite pour eviter les prompts successifs lors du premier rattachement.
  - fiabilisation rattachement partage: validation de la passphrase contre les evenements chiffrés avant persistance de la cle locale, et lecture des evenements tolerante fichier par fichier (skip des payloads invalides/incompatibles).
  - UX rattachement partage: message d erreur inline explicite dans la modale (`Passphrase incorrecte pour ce projectId`) a la place d un toast generique.
  - clarification UX collaboration: renommage des libelles `Mode de collaboration` / `Visibilite lecture` pour distinguer clairement partage inter-utilisateurs vs regle d acces, et repositionnement visuel de `Visibilite lecture` sous `Mode de collaboration` dans la modale d edition projet.
  - stabilisation lecture partagee: en cas de mismatch de cle (OperationError/DataError), marquage local du projet en etat `cle invalide`, limitation des warnings console (throttle) et arret des tentatives de lecture `onlyNew` jusqu a nouveau rattachement valide.
  - correctif UX modale edition projet: la `Phrase secrete` est maintenant pre-remplie avec la valeur deja enregistree (`joinPassphrase`) quand le projet est en mode collaboratif.
  - hygiene logs console: deduplication session des warnings `legacy shared-key.json` et `project not accessible` (une seule emission par projectId).
  - robustesse acces projets collaboratifs: si un projet est en lecture privee mais qu une cle partagee locale valide existe deja pour ce `projectId`, le projet reste visible apres reconnexion dossier (evite les disparitions dues aux derives d identite locale).
  - UX explicite: ajout d un badge `Acces par cle locale` sur les cartes projet (grille + carrousel) quand l acces est accorde via cle partagee locale en contexte collaboratif.
  - ajustement UX: badge `Acces par cle locale` rendu plus discret (icone cle compacte + infobulle) pour reduire la charge visuelle.
  - correctif fallback local chiffre: en mode reconstruction collaborative, l etat local `localState` n est plus supprime tant que l historique partage n est pas lisible/complet (presence `CREATE_PROJECT`), avec restauration automatique du snapshot local si la reconstruction produit un etat incomplet.
  - indicateur UI sync: ajout d une notification explicite `Reconstruction ignoree (historique incomplet)` avec liste des `projectId` concernes, pour diagnostic sans console.
  - hygiene console complementaire: messages attendus `legacy shared-key` et `project not accessible` passes en `console.info` (toujours deduplices) pour reduire les faux signaux d alerte.
  - robustesse liaison dossier: gestion explicite du `NotFoundError` si le dossier collaboratif a ete supprime/deplace (toast + notification utilisateur + nettoyage automatique de la liaison sauvegardee, sans boucle silencieuse).
  - fiabilisation creation collaborative: le bootstrap de copie vers l espace partage est maintenant attendu et verifie (plus de fire-and-forget), avec retour utilisateur explicite en cas de synchro incomplete.
  - correctif anti-duplication collaborative: ingestion `CREATE_TASK` rendue idempotente par `taskId` (evite la creation de doublons lors de reconnexions/synchronisations).
  - clarte UX detail projet: affichage explicite `Cree par ...` dans l en-tete projet (en plus des avatars/membres), et enrichissement du `CREATE_PROJECT` avec `createdByName` a la source.
  - garde-fou diagnostic evenements: trace dedupe `CREATE_TASK` par `eventId` (replay) et `taskId` (doublon logique), avec throttling console pour identifier rapidement une source amont qui reemet des creations.
  - correctif affichage createur projet: les cartes projet resolvent desormais le nom du createur en priorite depuis `members[].displayName`, puis `createdByName`, puis fallback identifiant (au lieu d afficher trop souvent `Utilisateur <id>`).
  - retro-correction auto identite createur: quand le createur ouvre un projet et que son nom manque, l application publie un `ADD_MEMBER` de backfill avec `displayName` (sync partagee), et `ADD_MEMBER` devient upsert (mise a jour du nom si le membre existe deja).
  - UX discrete: micro-notification `Identite createur synchronisee` (dedupee par projet) lors du premier backfill reussi.
  - robustesse identite createur legacy: backfill autorise via alias d utilisateur (pas seulement userId strict), et mise a jour de `project.createdByName` lors de la reception d un `ADD_MEMBER` correspondant au createur.
  - invitation collaborative par email: ajout d un bouton `Preparer email de rattachement (BCC auto)` dans la section Invitations, avec destinataires cibles auto en BCC et option explicite `Inclure la passphrase` (desactivee par defaut recommandee).
  - mailto etendu: support des champs `cc` et `bcc` dans le helper `openMailto`.

## Mise a jour incrementale - Mai 2026 (Dependances frontend localisees)

- Conformite mode local:
  - remplacement des references CDN runtime dans `taskmda-team.html` par des references locales `vendor/*`.
  - ajout des bibliotheques frontend en local dans `vendor/` (idb, marked, tabulator, xlsx, pdfjs, mammoth, quill, html2canvas, html2pdf, tailwind runtime).
  - `pdf.worker.min.js` pointe maintenant vers `vendor/pdf.worker.min.js`.

## Socle runtime courant (modules charges)

- `js/taskmda-crypto.js`
- `js/taskmda-ui.js`
- `js/taskmda-theme.js`
- `js/taskmda-notifications.js`
- `js/taskmda-recurrence.js`
- `js/taskmda-tasks.js`
- `js/taskmda-social.js`
- `js/taskmda-editor.js`
- `js/taskmda-workflow.js`
- `js/taskmda-shell.js`
- `js/taskmda-project.js`
- `js/taskmda-project-members-domain.js`
- `js/taskmda-task-lifecycle-domain.js`
- `js/taskmda-doc.js`
- `js/taskmda-app-init.js`
- `js/taskmda-comms-ui.js`
- `js/taskmda-admin-ui.js`
- `js/taskmda-hierarchy.js`
- `js/taskmda-notes-shared.js`
- `js/taskmda-document-storage.js`
- `js/taskmda-calendar.js`
- `js/taskmda-global.js`
- `js/taskmda-email-generator.js`
- `js/taskmda-file-watcher.js`
- `js/taskmda-core-utils.js`
- `js/taskmda-runtime-contract.js`
- `js/taskmda-via-annuaire.js`
- `js/taskmda-read-modal-zoom.js`
- `js/taskmda-team.js`

## Mise a jour incrementale - Mai 2026 (Correctif critique: stack overflow edition document)

- Correctif bloquant:
  - correction d'une recursion infinie (Maximum call stack size exceeded) lors du clic sur le bouton "Modifier" d'un document dans la vue Documents.
  - cause: le module `TaskMDAGlobalDocs` dans `js/taskmda-global.js` exportait une fonction `resolveDocumentForBinding` non definie localement, creant une boucle circulaire avec l'orchestrateur `js/taskmda-team.js`.
  - solution: ajout de l'implementation manquante de `resolveDocumentForBinding` dans le module `TaskMDAGlobalDocs` (ligne 623).
  - solution: suppression de `resolveDocumentForBinding` des actions passees au runtime `globalDocsRuntime` dans l'orchestrateur (ligne 33715).
  - le module possede desormais sa propre implementation autonome de `resolveDocumentForBinding`, eliminant la dependance circulaire.

## Mise a jour incrementale - Mai 2026 (Zoom de texte dans les modales de lecture)

- UX / Accessibilite:
  - ajout d'un module dedie `js/taskmda-read-modal-zoom.js` pour la gestion du zoom de texte dans les modales de lecture.
  - controles de zoom (A- / A+) ajoutes dans toutes les modales de lecture:
    - `modal-project-note-read` : lecture de notes de projet
    - `modal-global-read` : lecture de notes globales / posts du fil d'info
    - `modal-doc-preview` : previsualisation de documents
  - plage de zoom: 70% a 200% par increments de 10%
  - indicateur visuel du niveau de zoom actuel (100% par defaut)
  - persistance de la preference utilisateur dans localStorage
  - application automatique du zoom lors de l'ouverture des modales
  - boutons desactives automatiquement aux limites min/max

## Mise a jour incrementale - Mai 2026 (Recurrence UI + echeance taches recurrentes)

- Correctif encodage:
  - `js/taskmda-recurrence.js` : libellés et commentaires UTF-8 (remplacement des séquences corrompues par du texte français correct et des séquences Unicode `\u2713` / `\u26A0`).
  - correctifs ponctuels de mojibake dans `js/taskmda-global.js` et `js/taskmda-doc.js` (messages « piece jointe de tache »).
- Correctif echeance affichee (complement):
  - `taskDueDateKey` : pour une tache avec `recurring.enabled`, la date canonique de la prochaine occurrence est desormais `dueDate` (YMD) si presente, avant le calcul flexible `deadlineDate` / `deadlineMode` qui pouvait rester sur l ancienne occurrence.
  - rollover : alignement supplementaire de `deadlineAt` sur la prochaine date.

## Mise a jour incrementale - Mai 2026 (Taches recurrentes: rollover echeance affichee)

- Correctif:
  - apres « Realise » sur une occurrence, le rollover ne mettait a jour que `dueDate` ; l UI et `normalizeTaskOrProjectDeadline` privilegient `deadlineDate` quand le mode echeance est `date`, ce qui laissait cartes / fiche en retard sur l ancienne date.
  - le rollover aligne desormais `deadlineMode`, `deadlineDate` et reinitialise les champs mois/annee/periode pour rester coherent avec la prochaine occurrence.

## Mise a jour incrementale - Mai 2026 (Notes globales: correctif barre latérale Thématiques)

- Correctif bloquant:
  - `renderGlobalNotesThemeTabs` avait été fusionné par erreur dans `TaskMDAMessageReactionsOutsideUI` au lieu de `TaskMDAGlobalNotesFiltersUI` : l’orchestrateur appelait une méthode absente, donc aucun onglet ne s’affichait sous « Thématiques ».
  - fonction déplacée et exportée depuis `TaskMDAGlobalNotesFiltersUI` ; regroupement aligné sur les notes de projet (tags comme facettes, sinon champ `theme`, sinon « Sans thematique ») ; filtre de liste synchronisé dans `renderGlobalNotes`.

## Mise a jour incrementale - Mai 2026 (Notes globales: thématique modale + barre latérale)

- Correctif UX / données:
  - la modale « Nouvelle note » utilisait un champ `global-note-theme` de type `hidden` sans contrôle visible : la thématique saisie n’était pas portée par la note, donc aucun onglet dans la barre latérale « Thématiques » de la rubrique Notes.
  - ajout d’un couple champ texte + liste « Thématiques existantes… » (référentiel + thèmes déjà présents sur des notes), aligné sur le comportement de l’upload documentaire global.
  - branchement des événements de synchronisation champ / liste dans `TaskMDADocThemePickersUI` (shell).
  - harmonisation du thème utilisé pour les pièces jointes : priorité au champ thématique explicite, puis au premier tag, puis `General`.

## Mise a jour incrementale - Mai 2026 (Scission module calendrier)

- Refactor sans impact fonctionnel:
  - extraction du module `TaskMDAGlobalCalendar` hors du bundle `js/taskmda-global.js`,
  - ajout du fichier dedie `js/taskmda-calendar.js` (domaine calendrier transverse),
  - mise a jour du chargement runtime dans `taskmda-team.html` (script calendrier dedie),
  - `js/taskmda-global.js` conserve les domaines transverses hors calendrier (notes/docs/feed/messages).

## Mise a jour incrementale - Mai 2026 (Amincissement orchestrateur calendrier)

- Refactor sans impact fonctionnel:
  - suppression des wrappers `renderGlobalCalendarThemePins` et `initGlobalCalendarPinnedThemesState` dans `js/taskmda-team.js`,
  - suppression des wrappers `setGlobalCalendarControlsExpanded` et `toggleGlobalCalendarThemeActionsMenu` dans `js/taskmda-team.js`,
  - appels directs au runtime `globalCalendarRuntime` aux points d usage.

## Mise a jour incrementale - Mai 2026 (Passe d amaigrissement rapide orchestrateur)

- Refactor sans impact fonctionnel:
  - suppression des wrappers `renderGlobalCalendarDelegated` et `renderGlobalNotesDelegated` dans `js/taskmda-team.js`,
  - remplacement des appels par execution directe runtime avec fallback (`globalCalendarRuntime` / `globalNotesRuntime`),
  - suppression des wrappers sidebar legacy (ouverture/fermeture mobile + collapse) dans `js/taskmda-team.js`,
  - remplacement des appels locaux par appels directs `shellUiRuntime`.

## Mise a jour incrementale - Mai 2026 (Amincissement wrappers calendrier modale)

- Refactor sans impact fonctionnel:
  - suppression des wrappers orchestrateur `setGlobalCalendarItemFormEditing`, `openGlobalCalendarItemModal`, `closeGlobalCalendarItemModal`, `resetStandaloneCalendarForm`,
  - remplacement des appels internes par appels directs runtime `globalCalendarRuntime` (avec garde optionnelle),
  - conservation de l API `window.openGlobalCalendarItemModal` pour compatibilite des actions HTML existantes.

## Mise a jour incrementale - Mai 2026 (Simplification bindings communication)

- Refactor sans impact fonctionnel:
  - simplification du binding `TaskMDACommsUI` dans `js/taskmda-team.js`,
  - suppression des lambdas de relais `runtime ?? local` pour feed/messages au profit de callbacks directs nommes,
  - reduction du bruit orchestration sur le bloc communication transverse.

## Mise a jour incrementale - Mai 2026 (Vague global-notes: onglets thematiques delegues module)

- Refactor sans impact fonctionnel:
  - extraction du rendu des onglets thematiques des notes globales vers `js/taskmda-global.js` (`TaskMDAGlobalNotesFiltersUI.renderGlobalNotesThemeTabs`),
  - `js/taskmda-team.js` conserve une facade delegante avec fallback local minimal,
  - suppression du helper local dedie `updateGlobalNotesThemesToggleMeta` dans l orchestrateur (logique de badge migree cote module),
  - injection explicite de `normalizeCatalogKey` et `escapeHtml` dans le runtime `globalNotesFiltersUiRuntime`.

## Mise a jour incrementale - Mai 2026 (Vague global-calendar: theme pins delegues module)

- Refactor sans impact fonctionnel:
  - extraction du rendu des thématiques epinglees calendrier vers `js/taskmda-global.js` (`TaskMDAGlobalCalendar.renderGlobalCalendarThemePins`),
  - `js/taskmda-team.js` passe en facade delegante stricte (suppression du fallback local de rendu),
  - injection explicite de `escapeHtml` dans le runtime `globalCalendarRuntime` pour le rendu des options/chips.

## Mise a jour incrementale - Mai 2026 (Vague globale: suppression fallbacks orchestrateur)

- Refactor sans impact fonctionnel:
  - suppression du fallback local de `renderGlobalNotesThemeTabs` dans `js/taskmda-team.js`,
  - suppression du fallback local de `renderGlobalCalendarThemePins` dans `js/taskmda-team.js`,
  - l orchestrateur conserve uniquement des facades minces delegant vers les modules globaux.

## Mise a jour incrementale - Mai 2026 (Vague global-calendar: etat pins internalise module)

- Refactor sans impact fonctionnel:
  - migration de l initialisation des pins calendrier vers `TaskMDAGlobalCalendar.initGlobalCalendarPinnedThemesState`,
  - migration de la normalisation + persistance des pins calendrier vers `TaskMDAGlobalCalendar.syncPinnedCalendarThemeState`,
  - suppression dans `js/taskmda-team.js` de la logique locale associee (cles pinned + read/write array + state init/sync),
  - conservation d une facade orchestrateur minimale pour `initGlobalCalendarPinnedThemesState`.

## Mise a jour incrementale - Mai 2026 (Vague global-calendar: controles UI internalises module)

- Refactor sans impact fonctionnel:
  - migration de `setGlobalCalendarControlsExpanded` vers `TaskMDAGlobalCalendar`,
  - migration de `toggleGlobalCalendarThemeActionsMenu` vers `TaskMDAGlobalCalendar`,
  - suppression dans l orchestrateur de la persistance locale associee (`GLOBAL_CALENDAR_CONTROLS_EXPANDED_KEY`),
  - `js/taskmda-team.js` conserve des facades minces delegant vers le runtime calendrier.

## Mise a jour incrementale - Mai 2026 (Vague annuaire: etat internalise module + orchestrateur aminci)

- Refactor sans impact fonctionnel:
  - suppression complete des wrappers legacy ROR dans `js/taskmda-team.js` (delegation module uniquement).
  - suppression d un bloc supplementaire de facades annuaire mortes dans `js/taskmda-team.js` (audit/live-search wrappers non utilises hors module).
  - internalisation de l etat annuaire (live search, cache departements, flags/settings ROR, caches ROR) dans `js/taskmda-via-annuaire.js` via `initialState` + fallback state API.
  - extraction du rendu panneau settings annuaire et du wiring evenements dans `js/taskmda-via-annuaire.js`.
  - simplification de `syncViaAnnuaireDepartmentsFromApi` cote orchestrateur en fallback minimal.
  - reduction des injections `state/actions` annuaire dans l orchestrateur pour limiter le couplage.

## Mise a jour incrementale - Mai 2026 (Vague feed: rendu carte module, orchestrateur allege)

- Architecture:
  - extension du module metier `js/taskmda-global.js` (namespace `TaskMDAGlobalFeed`).
- Refactor sans impact fonctionnel:
  - extraction de la passe A du rendu feed (chargement/recherche/filtres/tri/scope) vers `TaskMDAGlobalFeed.prepareGlobalFeedRenderScope`.
  - extraction de la resolution des documents lies vers `TaskMDAGlobalFeed.resolveLinkedDocsForFeedPost`.
  - extraction de la passe B du rendu des cartes vers `TaskMDAGlobalFeed.buildGlobalFeedCardsHtml` (cartes manuelles, cartes notes, refs, docs lies, menus export).
  - `js/taskmda-team.js` conserve `renderGlobalFeed` comme facade d orchestration et delegue desormais le rendu des cartes au module feed.
  - suppression du bloc legacy de rendu cartes feed dans `js/taskmda-team.js`.
  - simplification du wrapper orchestrateur `resolveLinkedDocsForFeedPost` (delegation module + garde minimale).
  - renforcement du script de coherence doc/code `scripts/check-doc-coherence.ps1`:
    - verification README + CHANGELOG vs scripts charges par `taskmda-team.html`,
    - mode `-StrictChangelog` pour controle bloquant de la coherence CHANGELOG,
    - mode par defaut: README bloquant, CHANGELOG informatif (historique non bloquant).
  - extraction d utilitaires purs supplementaires vers `js/taskmda-core-utils.js`:
    - `getInitials`,
    - `stringToColor`,
    - `normalizeActionButtonLabel`,
    - `normalizeActionToken`.
  - extraction de normalisations annuaire vers `js/taskmda-core-utils.js`:
    - `normalizeViaAnnuaireLiveDomain`,
    - `normalizeViaAnnuaireDepartmentCode`,
    - `normalizeViaAnnuaireLiveSortKey`.
  - extraction supplementaire d utilitaires annuaire purs vers `js/taskmda-core-utils.js`:
    - `buildViaAnnuaireLiveResultRef`,
    - `sortViaAnnuaireLiveResults`,
    - `buildViaAnnuairePublicFicheUrl`,
    - `normalizeViaAnnuaireComparableText`,
    - `normalizeViaAnnuaireComparablePhone`,
    - `normalizeViaAnnuaireComparableEmail`,
    - `tokenizeViaAnnuaireComparableText`,
    - `computeViaAnnuaireTokenOverlap`,
    - `buildViaAnnuaireRecommendedAddress`,
    - `computeViaAnnuaireDiceSimilarity`,
    - `normalizeViaAnnuaireRorEndpoint`,
    - `normalizeViaAnnuaireRorSettings`.
  - extraction du parsing ROR vers `js/taskmda-core-utils.js`:
    - `extractViaAnnuaireRorEmailFromOrganization`,
    - `extractViaAnnuaireRorEmailFromPayload`,
    - `extractViaAnnuaireRorOrganizationFromPayload`,
    - `extractViaAnnuaireRorTelecomValue`,
    - `extractViaAnnuaireRorOrganizationAddress`,
    - `buildViaAnnuaireRorLookupUrlsFromEndpoint`.
  - nouveau module UI `js/taskmda-via-annuaire.js`:
    - extraction du rendu du panneau annuaire live (`renderViaAnnuaireLiveSearchPanel`),
    - extraction de la lecture des entrées UI (`readViaAnnuaireLiveSearchInputs`),
    - extraction du pipeline de recherche live:
      - `mapViaAnnuaireLiveResultItem`,
      - `filterViaAnnuaireRecordsBySearchInput`,
      - `runViaAnnuaireLiveSearch`,
    - extraction du pipeline audit live:
      - `buildViaAnnuaireAuditField`,
      - `computeViaAnnuaireAuditFromRows`,
      - `runViaAnnuaireAuditForRows`,
      - `toggleViaAnnuaireAuditDetails`,
      - `applyViaAnnuaireAuditRecommendedAddress`,
    - extraction de l enrichissement email ROR des lignes live:
      - `enrichViaAnnuaireRowsWithRorEmail`,
    - orchestration par injection depuis `js/taskmda-team.js` (runtime `TaskMDAViaAnnuaireUI`).
  - `js/taskmda-team.js` reutilise ces utilitaires via wrappers `core-utils`.

## Mise a jour incrementale - Mai 2026 (Regroupement docs bundle)

- Architecture:
  - fusion des modules js/taskmda-doc-storage-binding.js, js/taskmda-doc-preview-inline-ui.js, js/taskmda-doc-preview-modal-ui.js en un bundle unique js/taskmda-doc.js,
  - conservation des namespaces runtime (TaskMDADocStorageBinding, TaskMDADocPreviewInlineUI, TaskMDADocPreviewModalUI).
- Refactor sans impact fonctionnel:
  - mise a jour du chargement HTML vers un seul script documents,
  - suppression des trois anciens fichiers taskmda-doc-*.

## Mise a jour incrementale - Mai 2026 (Vague 2: doc storage binding, wrappers documents projet)

- Architecture:
  - extension du module metier `js/taskmda-doc-storage-binding.js`.
  - ajout du module UI `js/taskmda-doc-preview-inline-ui.js`.
  - ajout du module UI `js/taskmda-doc-preview-modal-ui.js`.
- Refactor sans impact fonctionnel:
  - deplacement des wrappers de lecture de fichiers documents projet dans la facade `doc-storage-binding`:
    - `readProjectDocumentFiles`,
    - `readCreateProjectDocumentFiles`,
    - `readEditProjectDocumentFiles`.
  - extraction de la resolution du contexte d apercu document vers la facade `doc-storage-binding`:
    - source `standalone`,
    - source `project-doc`,
    - source `task-attachment`,
    - hydratation runtime + evaluation des droits d edition.
  - extraction de la persistance inline des metadonnees d apercu document (name/theme/notes/sharingMode) vers `doc-storage-binding`, avec anti-redundance d ecriture et publication des evenements projet.
  - extraction du scheduling inline d apercu document (debounce + finalisation + reset timers) vers `doc-storage-binding`.
  - extraction de la couche UI d edition inline d apercu document vers `doc-preview-inline-ui` (rendu editable + interactions clavier/souris).
  - extraction du noyau modal d apercu document vers `doc-preview-modal-ui` (parsing ref, labels source, format path, rendu metadata).
  - extraction du moteur de rendu du contenu d apercu document vers `doc-preview-modal-ui` (image/pdf/texte/fallback).
  - suppression du rendu duplique dans `taskmda-team.js` pour `openDocumentPreview` (delegation principale vers `doc-preview-modal-ui`, fallback minimal conserve).
  - extraction de la fermeture de l apercu document vers `doc-preview-modal-ui` (fermeture modal, reset contexte, rerender post-fermeture via callback).
  - suppression du fallback local de fermeture/rerender dans `taskmda-team.js` pour `closeDocumentPreview` (delegation complete au module modal, fallback minimal de masquage uniquement).
  - suppression des fallbacks locaux metadata/parsing dans `openDocumentPreview` (delegation directe au module `doc-preview-modal-ui`, garde-fou minimal conserve pour le rendu si module absent).
  - suppression des wrappers residuels `parseDocumentPreviewRef`, `getDocumentPreviewSourceLabel`, `formatDocumentStoragePathForDisplay` dans `taskmda-team.js` (appels directs au module `doc-preview-modal-ui`).
  - demarrage extraction `global-docs` hors orchestrateur:
    - migration dans `TaskMDAGlobalDocs` de `resolveDocumentForBinding`,
    - migration de `deleteGlobalDocument`,
    - migration de `addStandaloneDocuments`,
    - delegation prioritaire de `taskmda-team.js` vers le module (fallback local conserve).
  - extraction de `renderGlobalDocs` vers `TaskMDAGlobalDocs` avec delegation prioritaire de l orchestrateur et garde anti-recursion.
  - suppression du fallback local de rendu documents dans `taskmda-team.js` (delegation complete `renderGlobalDocs` -> module `TaskMDAGlobalDocs`, garde minimale si module absent).
  - suppression des fallbacks locaux de `resolveDocumentForBinding`, `deleteGlobalDocument`, `addStandaloneDocuments` dans `taskmda-team.js` (delegation complete vers `TaskMDAGlobalDocs`, garde minimale si module absent).
  - internalisation dans `TaskMDAGlobalDocs` de l inline-edit binding docs (`initDocumentBindingInlineEditing`) et de la copie chemin (`copyDocumentBindingStoragePath`), avec wrappers orchestrateur reduits a la delegation.
  - suppression des fallbacks locaux des wrappers `initDocumentBindingInlineEditing` et `copyDocumentBindingStoragePath` dans `taskmda-team.js` (delegation complete au module `TaskMDAGlobalDocs`).
  - migration vers `TaskMDAGlobalDocs` du flux preview/docs upload:
    - `openGlobalDocUploadModal`,
    - `closeGlobalDocUploadModal`,
    - `openDocumentPreviewByRef`,
    - `downloadDocumentByRef`,
    - wrappers orchestrateur reduits a la delegation.
  - suppression des fallbacks locaux pour ces wrappers dans `taskmda-team.js` (delegation complete au module `TaskMDAGlobalDocs`).
  - `js/taskmda-team.js` delegue desormais ces flux au domaine `doc-storage-binding` (fallback conserve).
## Mise a jour incrementale - Mai 2026 (Vague 2: lifecycle + document storage binding)

- Architecture:
  - ajout du module metier `js/taskmda-doc-storage-binding.js`,
  - ajout du domaine `doc-storage-binding` dans le registre d orchestration.
- Refactor sans impact fonctionnel:
  - extraction et delegation supplementaire du domaine `Tasks lifecycle`:
    - `saveTaskFromModal`,
    - `closeTaskModalAndReset`,
    - handlers annexes de modale tache,
    - `removeAttachment`,
    - flux modale de conversion tache -> projet (open/close/confirm/Enter).
  - delegation de la logique de stockage documents (read/write fallback, hydration runtime, relocation par theme/scope) vers la facade `doc-storage-binding`.

## Mise a jour incrementale - Mai 2026 (Vague 2: Tasks lifecycle, tranche 1)

- Architecture:
  - ajout du module metier `js/taskmda-task-lifecycle-domain.js`, raccorde par injection de dependances depuis l orchestrateur,
  - ajout du domaine `task-lifecycle-domain` dans le registre d orchestration.
- Refactor sans impact fonctionnel:
  - extraction de l ouverture de modale tache (projet/hors projet + mode edition) hors `js/taskmda-team.js`,
  - extraction des transitions lifecycle: `toggleTaskStatus`, `markProjectTaskDone`, `editTask`, `deleteTask`, `archiveTask`, `toggleSubtask`,
  - `js/taskmda-team.js` delegue desormais ces operations au module domaine pour limiter l entropie et alleger l orchestrateur.

## Mise a jour incrementale - Avril 2026 (Referentiels: Generateur email)

- Referentiels:
  - ajout d un nouvel onglet `Generateur email`,
  - ajout d un module dedie `js/taskmda-email-generator.js` pour eviter de surcharger l orchestrateur principal,
  - templates email parametrables (to/cc/bcc, objet, contenu riche),
  - support de variables dynamiques (`{{app_name}}`, `{{user_name}}`, `{{date}}`, `{{project_name}}`, `{{task_title}}`, `{{status}}`),
  - actions d export pratique: copier HTML, copier texte, ouverture pre-remplie via `mailto:`,
  - persistance locale des templates dans `appSettings` (application locale sans serveur/npm).

## Mise a jour incrementale - Avril 2026 (Fil d info / Notes / Dashboard / Activite / UX cartes)

- Fil d info:
  - ajout d un titre optionnel sur les posts manuels (`global-feed-title`) avec persistance creation/edition,
  - affichage du titre dans les cartes + integration dans la recherche du fil,
  - ajout d un bouton `Lire` (modale de lecture confortable, sans edition),
  - ajout d un menu `Exporter` par post avec formats `HTML`, `PDF`, `DOCX`, `TXT`.
- Notes globales:
  - ajout d un bouton `Lire` sur les cartes de notes pour ouverture en modale de lecture.
- Dashboard:
  - ajustement de la logique `Une`:
    - la Une ne peut provenir que d un post manuel redige par un utilisateur,
    - en absence de post manuel, pas de Une; affichage des infos compactes automatiques uniquement.
- Activite projet:
  - correction d un bug de recuperation des evenements en mode chiffre:
    - conservation de champs indexables en clair dans `events` (`projectId`, `timestamp`, `type`, `author`),
    - fallback retrocompatibilite pour anciens enregistrements non indexables.
  - ajout de la pagination du journal d activite (avec conservation des filtres).
- Harmonisation des cartes projet:
  - actions masquables/affichables au survol-focus sur les cartes de taches (liste + kanban),
  - kanban projet aligne sur le comportement de la rubrique `Taches` (actions en overlay, sans espace reserve),
  - extension du meme comportement overlay aux cartes `Documents` (projet + documents transverses).

## Version actuelle - Avril 2026

### Nouvelle fonctionnalité - Avril 2026 (Surveillance de fichiers)

- **Référentiels / Surveillance fichiers**:
  - ajout d'un nouvel onglet `Surveillance fichiers` dans la section Référentiels,
  - création d'observateurs pour surveiller automatiquement les modifications de fichiers dans un dossier,
  - système de polling configurable (intervalle de 30 secondes à 1 heure),
  - détection de 3 types d'événements: création, modification, suppression de fichiers,
  - support de multiples formats de fichiers:
    - Excel (`.xlsx`, `.xls`, `.xlsm`, `.xlsb`)
    - Word (`.docx`, `.doc`, `.docm`)
    - PDF (`.pdf`)
    - CSV (`.csv`)
    - Texte (`.txt`, `.md`)
    - Images (`.png`, `.jpg`, `.jpeg`, `.gif`, `.svg`)
    - Patterns personnalisés (ex: `rapport_*.pdf`)
  - mode récursif pour observer les sous-dossiers,
  - notifications automatiques intégrées au centre de notifications,
  - configuration fine des notifications par type d'événement,
  - interface complète:
    - liste en cartes avec statut visuel (actif/pausé),
    - modale de création/édition avec sélection de dossier (File System Access API),
    - modale de détail avec:
      - informations (statut, fréquence, récursif, dernière vérification),
      - actions rapides (pause/reprise, vérification manuelle, modifier, supprimer),
      - liste des fichiers surveillés (nom, taille),
      - historique complet des changements avec filtres (tous, créés, modifiés, supprimés),
  - modules autonomes:
    - `js/taskmda-file-watcher.js`: moteur de surveillance (polling, détection, notifications),
    - `js/taskmda-file-watcher-ui.js`: interface utilisateur (modales, actions, rendu),
  - migration DB_VERSION 21 avec 3 nouveaux stores IndexedDB:
    - `fileWatchers`: configuration des observateurs,
    - `fileWatcherSnapshots`: état de référence des fichiers (métadonnées),
    - `fileWatcherEvents`: historique des changements détectés,
  - documentation complète:
    - `docs/FILE_WATCHER.md`: documentation technique et architecture,
    - `docs/QUICKSTART_FILE_WATCHER.md`: guide rapide utilisateur avec exemples.

## Version actuelle - Avril 2026

### Correctif - Avril 2026 (Workflow: fin du seed automatique)

- Workflow:
  - suppression de l injection automatique du jeu d exemple au demarrage (`ensureSeedData` n est plus appele dans `init`),
  - apres reinitialisation locale complete, la vue Workflow reste vide (plus de reliquat `Maison de l autonomie / Service Evaluation / Pole instruction / Agent referent`).
  - le bouton d injection manuelle du jeu exemple reste disponible si besoin.

### Micro-lot securite - Avril 2026 (seed exemple Workflow verrouille)

- Workflow:
  - ajout d un flag admin explicite local (`mode seed`) avant toute possibilite d injection de jeu exemple,
  - bouton `Injecter jeu d exemple` masque par defaut, visible uniquement si:
    - utilisateur admin,
    - flag `mode seed` active.
  - ajout d un bouton admin `Activer/Désactiver mode seed`.
  - double confirmation renforcee:
    - activation du mode seed: confirmation + saisie du token `ACTIVER_SEED`,
    - injection du jeu exemple: confirmation + saisie du token `INJECTER`.

### Mise a jour incrementale - Avril 2026 (Notes globales - mini lot qualite UX)

- Rubrique `Notes` (transverse/privee):
  - ajout de l onglet `Favoris` dans les filtres rapides,
  - ajout d un marquage `Favori` par note (action directe depuis la carte),
  - ajout d une action `Exporter` (HTML) depuis chaque carte.
- Selection multiple:
  - ajout du mode `Selection multiple` dans la barre Notes globale,
  - ajout du bouton `Tout selectionner` (toggle auto vers `Tout deselectionner`),
  - suppression en masse des notes selectionnees (avec controle des droits).
- Export multi-notes:
  - remplacement des deux actions directes par un bouton unique `Export ZIP`,
  - ajout d une modale compacte de choix de format (`ZIP HTML` ou `ZIP TXT`),
  - generation d un ZIP local sans serveur/npm (format ZIP standard, non compresse).
- Pagination:
  - pagination dediee a la liste des notes globales (`global-notes-pagination`) pour garder une navigation fluide sur gros volumes.
- Tri:
  - nouveau tri `Favoris d abord` dans la liste des notes globales.
- Navigation:
  - la rubrique `Notes` est placee juste apres `Taches` dans la sidebar.

### Mise a jour incrementale - Avril 2026 (Rubrique Notes transverse + privee)

- Navigation:
  - ajout d une rubrique globale `Notes` dans la sidebar transverse.
- Stockage:
  - nouveau store IndexedDB `globalNotes` (DB_VERSION `20`) avec indexes `createdAt/updatedAt/createdBy/visibility/theme`.
- UX Notes:
  - liste de notes avec recherche, filtres de portee (`privee/transverse`), onglets rapides (`Toutes`, `Mes notes`, `Publiees dans le fil`) et tri.
  - creation/edition via modale dediee avec editeur riche (Quill/fallback), tags, thematique et mode de visibilite.
  - mode lecture pour les notes transverses non proprietaire (edition reservee auteur/admin).
- Integration Fil d info:
  - publication optionnelle d une note globale dans le fil via un post lie (`ref global-note`).
  - references `global-note` cliquables depuis le fil (ouverture directe de la note).
- Recherche globale:
  - indexation des notes transverses/privees dans la recherche d en-tete avec ouverture contextuelle.

### Mise a jour incrementale - Avril 2026 (Lot technique 1 - stockage documents sur disque)

- Documents:
  - ajout d un module dedie `js/taskmda-document-storage.js` pour isoler la logique de stockage fichier.
  - nouvel enregistrement par defaut sur disque partage (quand le dossier est lie) avec chemin structure:
    - horodatage,
    - rubrique source (upload projet/note/global),
    - scope (projet/global),
    - projet,
    - thematique.
  - fallback automatique vers stockage `data:` en base locale si ecriture disque indisponible.
- Compatibilite:
  - apercu et telechargement hydrates a la demande depuis le chemin disque (`storagePath`) si `data` absent.
  - edition document: ouverture compatible avec hydratation automatique du contenu.
  - re-liaison/rattachement de document conserve les metadonnees de stockage (`storageMode`, `storagePath`, etc.).

### Mise a jour incrementale - Avril 2026 (Deadlines flexibles Projets + Taches)

- Projets:
  - ajout d un bloc d echeance configurable a la creation et a l edition:
    - `Date precise`
    - `Mois`
    - `Annee`
    - `Periode (debut / fin)`
  - affichage de l echeance dans l entete projet et sur les cartes projet (dashboard / vue projets).
  - stockage harmonise (`deadlineMode`, `deadlineDate`, `deadlineMonth`, `deadlineYear`, `deadlineStart`, `deadlineEnd`, `deadlineAt`).
- Taches:
  - ajout d un mode d echeance flexible dans la modale de creation/edition avec les memes 4 formats.
  - conservation de la compatibilite avec la logique existante (tri, focus/chrono, timeline, calendrier) via `dueDate` derive automatiquement.
  - affichage adapte dans les rendus (cartes, listes, timeline, detail) pour montrer le format choisi (mois/annee/periode).
  - edition inline de la date limite convertie explicitement en mode `date precise`.
- Import:
  - normalisation des taches importees pour conserver/deriver le nouveau modele d echeance.

### Mise a jour incrementale - Avril 2026 (Workflow UX - alignement filtres Carte)

- Workflow / Carte:
  - correction CSS de la zone filtres des liaisons pour afficher `Rechercher une liaison...` et `Tri` sur la meme ligne en desktop.
  - comportement responsive conserve: retour en empilement sur petits ecrans.
  - ajustement applique dans `css/taskmda-workflow.css` (source de style active Workflow).

### Mise a jour incrementale - Avril 2026 (Hierarchie Epic/Feature finalisee)

- Projets / Structure:
  - KPIs hierarchiques ajoutes dans l onglet `Structure` (taches actives, avec/sans feature, terminees, completion).
  - actions rapides ajoutees:
    - deplacement `Feature -> Epic`
    - reassignment `Tache -> Feature`
  - drag & drop natif dans `Structure`:
    - `Feature -> Epic` par glisser-deposer
    - `Tache -> Feature` via liste de taches draggable et zones de depot par feature
    - zone `Sans feature` pour detacher rapidement une tache
- Taches projet/transverses:
  - affichage du badge `Epic` en plus du badge `Feature` sur les cartes et details.
  - filtres projet enrichis `Epic` + `Feature` (avec dependance dynamique Epic -> Features).
- Exports CSV:
  - export projets enrichi (`epics`, `features`, `taches_avec_feature`, `taches_sans_feature`).
  - export taches enrichi (`epic_id`, `epic`, `feature_id`, `feature`).

### Mise a jour incrementale - Avril 2026 (Annuaire ESMS + Audit divergences + UX)

- Referentiels / Annuaire ESMS:
  - stabilisation du connecteur Annuaire Sante FHIR (`gateway.api.esante.gouv.fr`) avec support endpoint configure + cle API optionnelle selon plan.
  - normalisation automatique des endpoints gateway (`/fhir` converti en `/fhir/v2`).
  - renforcement des requetes FHIR `Organization` (construction via `URLSearchParams`, variantes de recherche FINESS nettoyees).
  - garde-fous anti-bruit reseau:
    - pre-check unique de disponibilite/authentification avant enrichissement,
    - arret des appels d enrichissement en cas de `401/403` ou `400` persistant,
    - affichage explicite de la raison d indisponibilite.
  - ajout d un panneau de configuration API repliable/depliable (toggle) avec persistance locale de l etat.
  - libelle du toggle clarifie avec icones (`Afficher config API` / `Masquer config API`).
- Audit divergences FINESS vs FHIR:
  - ajout d un mode `Audit` activable depuis l annuaire.
  - badge par ligne + detail au clic des champs compares (nom, ville, adresse, telephone, email).
  - statuts introduits: `OK`, `Proche`, `Incomplet`, `Different`.
  - recapitulatif des compteurs par ligne (OK / Proche / Incomplet / Different).
  - moteur de proximite semantique pour limiter les faux positifs:
    - normalisation casse/accents/ponctuation,
    - similarite texte (Dice),
    - overlap de tokens,
    - detection d inclusion.
  - ajout d une recommandation `adresse enrichie` et action locale `Utiliser l adresse enrichie` quand l adresse FHIR est plus informative.
  - correction d un bug de boucle de rendu/audit (stabilisation UX en mode audit ON).
- UI Referentiels:
  - barre d onglets ajustee pour integrer le bouton d aide sur la meme ligne, a droite.
- Taches:
  - animation de completion sur carte (`pouce leve` flottant + fade) lors d un passage a `termine`.

### Mise a jour incrementale - Avril 2026 (UX/UI + Workflow KPI)

- Projets:
  - harmonisation de la vue `Projets` en panneaux separes (zone overview/filtres/actions + zone cartes).
  - fiabilisation du mode `Archives` (bascule, retour dashboard -> projets, etat d affichage).
  - ajustements visuels des cartes (barre top, coherence panel et filtres).
- Projet detail:
  - corrections de visibilite des actions contextuelles (ex: `Restaurer` uniquement pour les archives).
  - harmonisation des fonds `#project-overview-panel` et `#project-work-panel` selon les styles demandes.
- Sidebar/header:
  - integration visuelle du bloc marque dans la sidebar.
  - sidebar etendue sur toute la hauteur de page.
- Fil d info:
  - bloc `Nouveau post d'information` remonte au-dessus du fil et de la recherche.
  - bloc replie par defaut, depliage a la demande.
- Messagerie:
  - panneau `Agents connus` en mode toggle (ouvrir/reduire).
  - ajustement des proportions (panneau agents + zone conversation).
  - barre d envoi modernisee avec bouton `Envoyer` rectangulaire a bords arrondis.
- Onglet `Plus (x)`:
  - menu complementaire epingle au clic.
  - fermeture au second clic.
  - suppression de l ouverture au survol.
- Workflow:
  - ajout de la vue `KPI` dans `Pilotage`.
  - KPI: synthese volume, completion, bloquees, a valider, en cours, priorite haute.
  - KPI: repartitions par statut/priorite + charge par agent (top 8).
  - styles dedies clairs/sombres (`css/taskmda-workflow.css`).

### ✨ Nouvelles fonctionnalités
#### Workflow (MVP integre)
- Ajout de la rubrique principale `Workflow` dans la navigation.
- Nouveau module `js/taskmda-workflow.js` + styles `css/taskmda-workflow.css`.
- Vues disponibles: `Carte`, `Organisation`, `Agents`, `Taches`, `Procedures`, `Logiciels metiers`.
- Panneau detail lateral editable avec sauvegarde/suppression.
- CRUD finalise cote UI pour toutes les entites Workflow:
  - creation `communautes`, `services`, `groupes`, `agents`, `taches`, `procedures`, `logiciels`
  - edition/suppression via panneau detail sur toutes les entites
- Niveau 2 (structuration avancee) ajoute:
  - filtres combines `service` + `groupe` + `agent` persistes dans `workflowLayout`
  - dependances inter-taches (`prerequisiteTaskIds`, `dependentTaskIds`) avec synchronisation des liens reciproques
  - liens transverses inter-services via `relatedServiceIds`
  - hierarchie agents/manager visible dans les vues `Carte`, `Organisation` et `Agents`
  - versioning leger automatique des procedures (incrementation auto + historique en metadata)
  - mode lecture seule Workflow pour non-admin application (edition reservee a l'admin)
- Niveau 3 (workflow enrichi) ajoute:
  - statuts workflow et validation simple des taches (`todo`, `in_progress`, `blocked`, `ready_for_review`, `done`, `approved`)
  - checklist d'execution structuree par tache avec edition et completion rapide
  - actions rapides en fiche tache: demarrer, cocher checklist, valider
  - vue `Kanban` workflow (colonnes par statut) pour pilotage operationnel
  - vue `Journal` basee sur `workflowAudit` pour tracer les evenements
  - notifications internes (toasts + audit `notify`) sur transitions et validations
- Correctifs Niveau 3:
  - correction du layout Kanban (colonnes stables + scroll horizontal) pour eviter le debordement/coupure visuelle
  - correction des libelles Workflow mal encodes (accents dans les boutons/onglets)
  - optimisation performance: ecriture Workflow locale immediate + sync dossier partage en file asynchrone (non bloquante UI)
- Integration transverse modules existants:
  - ponts explicites Workflow <-> taches globales, documents globaux, themes et groupes referentiels
  - liens croises bidirectionnels materialises via `metadata.workflowRefs` dans `globalTasks`, `globalDocs`, `globalThemes`, `globalGroups`
  - affichage des ponts transverses dans la fiche detail des taches/procedures workflow
- Procedures wiki:
  - integration d'un editeur riche (Quill si disponible, fallback contenteditable) dans la fiche procedure
  - persistance HTML wiki via `wikiBodyHtml` sur `workflowProcedures`
  - evolution vers "PAGE WIKI MODE OPERATOIRE" avec:
    - sommaire auto (H1/H2/H3)
    - liens internes type wiki (`[[Titre]]` ou `[[Titre|Libelle]]`)
    - apercu wiki navigable vers les procedures ciblees
    - aide contextuelle sous l'editeur (exemples de syntaxe wiki)
- RBAC Workflow granulaire:
  - edition autorisee pour `admin application` OU `manager workflow` (agent mappe + `rbacHints`)
  - configuration manager workflow depuis la fiche agent (`metadata.userId`, `rbacHints`)
  - migration UI `Auto-lier comptes agents` + migration auto au chargement (une fois) pour pre-remplir `metadata.userId`
- Ergonomie Workflow:
  - remplacement du panneau lateral fixe par une modale detail large et confortable
  - fermeture uniquement explicite (bouton `X` / `Esc`) pour eviter les fermetures involontaires pendant copier-coller
- Lot 3 (demarrage architecture + tracabilite):
  - decoupage initial en modules `taskmda-workflow-store.js`, `taskmda-workflow-graph.js`, `taskmda-workflow-ui.js`
  - ajout du store `workflowHistory` (historique d'entites + restauration simple depuis la fiche detail)
  - journalisation des modifications workflow (save, quick update task, delete, restore)
  - comparaison avant/apres par liste de champs modifies + restauration selective de champs depuis l'historique
- Fil d'info - digestion documentaire:
  - nouveau bouton `Digerer document` dans le composeur du fil d'info
  - ingestion locale de fichiers `.eml/.txt/.html/.pdf/.docx` vers une actualite resumee
  - extraction PDF/DOCX avancee si librairies presentes (`pdfjsLib`, `mammoth`), sinon fallback binaire best-effort
  - chargement direct des librairies `pdf.js` et `mammoth` dans l'interface pour activer l'extraction PDF/DOCX
- Donnees seed de demarrage pour illustrer la structure metier.
- Migration IndexedDB vers `DB_VERSION = 13` avec nouveaux stores:
  - `workflowCommunities`, `workflowServices`, `workflowGroups`
  - `workflowAgents`, `workflowTasks`, `workflowProcedures`
  - `workflowSoftware`, `workflowLayout`, `workflowAudit`, `workflowHistory`

#### 🔎 Récurrence des tâches
- **Tâches récurrentes** : Création de tâches qui se répètent automatiquement
- **Types de récurrence** :
  - Hebdomadaire (avec sélection de plusieurs jours)
  - Mensuelle (avec sélection de plusieurs jours du mois)
  - Annuelle (avec sélection de plusieurs dates MM-DD)
- **Options de fin** :
  - Infini : Récurrence sans limite
  - Nombre d'occurrences : Défini le nombre de fois que la tâche se répète
  - Jusqu'à une date : Termine la récurrence à une date spécifiée
- **Intervalles personnalisables** : Configuration du nombre de périodes (1, 2, 3, etc.)
- **Interface intégrée** : Formulaire de configuration dans le modal de tâche
- **Compatible** : Tâches de projet et tâches hors projet (global)
- **Synchronisable** : Récurrence persistée et synchronisée en mode collaboratif

### 📔 Nouveaux fichiers
- `js/taskmda-recurrence.js` - Moteur de récurrence et utilitaires
- `js/taskmda-recurrence-ui.js` - Gestion UI et formulaire
- `docs/RECURRENCE.md` - Documentation technique complète
- `docs/QUICKSTART_RECURRENCE.md` - Guide rapide et exemples

### 📋 Anciennes nouvelles - Mars 2026

### ✨ Anciennes fonctionnalités

#### Chiffrement E2E et projets privés/partagés
- **Projets privés** : Stockés localement uniquement, non synchronisés
- **Projets partagés** : Synchronisation avec chiffrement E2E (AES-256-GCM)
- **Passphrase optionnelle** : Facilite le partage entre collaborateurs
- **Double chiffrement** : Local (mot de passe utilisateur) + Transport (clé partagée)
- **Badges visuels** : 🔒 PRIVÉ vs 🔥 PARTAGÉ 🔑

#### Amélioration UX
- **Édition du nom d'utilisateur** : Clic sur icône crayon dans l'en-tête
- **Interface de création** : Choix du mode (privé/partagé) avec radio buttons
- **Champ passphrase** : Affiché conditionnellement pour projets partagés

### 🔧 Améliorations techniques

#### Base de données
- **Store `sharedKeys`** : Ajouté pour stocker les clés partagées (chiffrées)
- **DB_VERSION 3** : Migration automatique

#### Synchronisation
- **Chargement automatique** : Découverte des projets existants lors de la connexion
- **Chiffrement E2E** : Tous les événements synchronisés sont chiffrés
- **Format v1-e2e-encrypted** : Nouveau format pour les fichiers du dossier partagé
- **Rétrocompatibilité** : Support des anciens fichiers JSON en clair

#### Module crypto
- 6 nouvelles fonctions pour chiffrement E2E :
  - `generateSharedKey()` - Génération clé AES-256
  - `exportSharedKey()` / `importSharedKey()` - Import/export
  - `deriveSharedKeyFromPassphrase()` - Dérivation PBKDF2
  - `encryptWithSharedKey()` / `decryptWithSharedKey()` - Chiffrement/déchiffrement

### 🐛 Corrections

#### Synchronisation multi-postes
- **Fix** : Les projets existants sont maintenant chargés lors de la connexion
- **Fonction** : `discoverAndLoadExistingProjects()` ajoutée
- **Paramètre** : `onlyNew` dans `readEventsFromSharedFolder()`

#### UUID
- **Fix** : Implémentation UUID en ligne (élimination dépendance CDN)

#### Base de données
- **Fix** : Pattern singleton pour éviter les fermetures de connexion
- **Fix** : `getDatabase()` synchrone

### 📡 Documentation

- README.md : Section sécurité complète et synthétique
- CHIFFREMENT_INDEXEDDB.md : Architecture technique détaillée
- TEST_CHIFFREMENT.md : Plan de test avec 14 scénarios
- PROJET.md : Spécifications event-sourcing

### 🔐 Sécurité

- **Aucune donnée en clair** : Tout est chiffré (local + transport)
- **Zero-knowledge** : Le dossier partagé ne contient que des données chiffrées
- **Clés en mémoire** : Jamais stockées sur disque
- **Standards** : AES-256-GCM, PBKDF2-SHA256, OWASP 2024

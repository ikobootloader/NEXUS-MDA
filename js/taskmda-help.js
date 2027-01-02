/**
 * Aide : une fiche à droite avec une recherche ; l'aide de la rubrique ouverte passe en premier.
 */
(function (global) {
  'use strict';

  const { escapeHtml, matchesQuery } = global.TaskMDACoreUtils;
  const CREDIT = 'Application créée par Frédérick MURAT - licence MIT - 2026';

  /** Rubrique, titre, points. */
  const TOPICS = [
    ['dashboard', 'Accueil', [
      'Mes tâches, agenda du jour, derniers échanges, accès rapides et projets récents.',
      '« Actualités majeures » : ce qu’il vous reste à lire du fil d’info, ce qui vous concerne d’abord, puis les internes avant les externes. Une actualité lue laisse sa place ; elle revient quand sa date approche ou si elle est corrigée.'
    ]],
    ['projects', 'Projets', [
      'Projets pour soi ou partagés : membres, groupes, thématiques et permissions.',
      'Le statut se change dans la liste ; une seule fiche, à droite, sert à créer et à modifier.',
      'Un projet s’archive pour vous seul, ou pour tous.',
      'Un projet partagé se rejoint par une invitation, ou avec sa phrase secrète dans Réglages › Dossier partagé.'
    ]],
    ['tasks', 'Tâches', [
      'Tableau, liste, cartes et calendrier ; regroupement par échéance, projet, personne ou statut.',
      'Plusieurs tâches peuvent être choisies pour une même action.',
      'Une tâche peut revenir chaque semaine, chaque mois ou chaque année, avec un intervalle et une fin.',
      'Une tâche se convertit en projet ou en événement du calendrier depuis son menu ; la conversion s’annule pendant 8 secondes.'
    ]],
    ['calendar', 'Calendrier', [
      'Mois, semaine, année ou liste, avec événements et échéances.',
      'Un événement se glisse vers un autre jour.',
      'Événements, notes et documents hors projet : pour vous seul, ou pour toute l’équipe par le dossier partagé.'
    ]],
    ['docs', 'Documents', [
      'Déposez un fichier n’importe où sur la page.',
      'Liste ou cartes, tri, filtres et groupes ; une seule fiche avec aperçu.',
      'Un PDF se lit en défilant, au besoin en plein écran ; Ctrl + molette agrandit la page, Ctrl + F y cherche un mot, et son texte se copie.',
      'Plusieurs documents peuvent être choisis pour une même action.',
      'Joindre un fichier en garde une copie pour l’équipe. Lier un fichier de ce poste ne copie rien : vous seul pouvez l’ouvrir, sur ce poste.',
      'Texte, tableur et CSS se modifient dans la fiche, avec « Modifier le contenu » ; le dossier partagé doit être relié.',
      '« Déposer une nouvelle version » remplace le fichier sans perdre l’ancien : les 10 dernières versions se consultent, se rétablissent ou s’effacent dans la fiche.'
    ]],
    ['notes', 'Notes', [
      'Enregistrées pendant la frappe, avec étiquettes et favoris.',
      '« Ajouter au calendrier » crée un événement déjà rempli, à la date écrite dans la note s’il y en a une.',
      'Un tableau copié depuis Excel, Word ou un message se colle dans le texte ; dans un tableau, le bouton « Tableau » ajoute ou supprime lignes et colonnes, et Tab passe à la cellule suivante.',
      'Export en page web, PDF, Word ou texte.',
      'Une note de projet s’épingle, s’archive, et un passage se copie dans la description d’une tâche ou du projet.'
    ]],
    ['messages', 'Messagerie', [
      'Personnes, groupes, toute l’équipe et discussions de projets au même endroit.',
      'Entrée envoie, Maj + Entrée va à la ligne.',
      'Recherche dans tous les messages, brouillons gardés, tâche créée depuis un message.'
    ]],
    ['feed', 'Fil d’info', [
      'Publications de l’équipe et activité automatique regroupée ; une fiche pour lire, écrire et modifier.',
      '« Ajouter au calendrier » crée un événement déjà rempli. Si une date à venir est écrite dans le texte, le bouton apparaît sous l’information.',
      'Interne : de la MDA ou du Département. Externe : d’ailleurs, avec sa source, comme la CNSA ou un éditeur ; les deux se filtrent.',
      'Pour lire plus gros, ouvrez l’information : « A+ » en haut de la fiche, ou Ctrl + molette, agrandit son texte jusqu’à 200 %. Le choix est gardé pour les autres fiches, pour vous seul ; le fil garde sa taille.',
      'En écrivant, la taille d’un passage se choisit dans la barre au-dessus du texte ; « Plus de mise en forme » montre les autres réglages.',
      'Le brouillon reste sur ce poste jusqu’à « Publier ».',
      'Le contenu d’un fichier ou d’un e-mail peut être repris dans le texte ; les destinataires se choisissent par unité.'
    ]],
    ['workflow', 'Workflow', [
      'Cinq parties : Organisation (organigramme, arbre, agents, liens), Processus, Tâches, Référentiels (procédures, logiciels, postes, rôles, plans de contingence) et Suivi. La recherche porte sur toute la rubrique.',
      'Une même fiche pour un service, un agent, un processus, une tâche ou un logiciel ; elle dit ce qui cite l’élément et garde son historique.',
      'Schéma d’un processus : une étape s’ajoute après celle choisie, déjà reliée ; une étape se glisse sur une autre pour les relier ; branche oui / non, texte et condition sur chaque liaison.',
      'Tâches : liste groupée, tableau et calendrier ; statut et échéance modifiables dans la liste ; ajout en une ligne ; statut de plusieurs tâches à la fois.',
      'Suivi › À traiter : validations à donner, accès aux logiciels à revoir et fiches incomplètes. Les chiffres du Suivi ouvrent la liste de ce qu’ils comptent.',
      'Suivi › Et si ? : choisissez un logiciel ou une personne et une durée ; NEXUS montre les étapes bloquées, celles qui ont une solution et qui prévenir. Il lit deux champs de chaque étape : « Peut attendre » et « Si le logiciel s’arrête ».',
      '« Et si ? » crée les tâches manquantes, remplit un plan de contingence et s’exporte en PDF, une page par service. Réservé aux gestionnaires Workflow et aux responsables de service.',
      'Validation des processus : plusieurs niveaux, rôles et nombre d’accords par niveau, l’un après l’autre ou non.',
      'Modèles de processus : créés depuis un processus ou vides, publiés, archivés, avec versions et variantes.',
      'Logiciels : versions par environnement, profils, accès, demandes et revues dans leur fiche.',
      'Plans de contingence : actions, exercices et revues ; « Déclencher » crée une tâche urgente par action.',
      'Exports : fiches, organigramme et liens en PDF ; processus, validations et accès pour tableur ; données en JSON. L’administrateur peut ajouter un jeu d’exemple.'
    ]],
    ['si', 'État du SI', [
      'Glissez une version vers un autre environnement pour l’y faire passer.',
      'Une version datée dans le futur s’affiche « à venir » ; la présentation « Dates » les range par jour.',
      'Fichiers, liens et notes se joignent à chaque version ; les fichiers se déposent n’importe où sur sa fiche.',
      'Modules d’un logiciel : ajoutez-les dans la fiche du socle, ou choisissez « Fait partie de » dans celle du module. Chacun garde ses versions, ses tâches et ses accès.',
      '« Compatibilité », dans la fiche d’une version : version minimale du socle pour un module, ou de chaque module pour un socle. NEXUS prévient en orange, sans bloquer.',
      'Supprimer un logiciel, depuis son menu ou sa fiche, retire aussi ses versions et sa fiche Workflow. Impossible tant qu’une tâche ouverte le cite ou qu’il a des modules, ici comme dans Workflow.',
      '« Évolutions métier » montre ce qu’un texte, la CNSA ou l’éditeur change dans le travail. En orange : la règle s’applique, le logiciel ne suit pas encore.',
      'Une évolution se relie à un logiciel, à la version qui l’applique et aux procédures à réviser ; elle s’annonce dans le Fil d’info et s’exporte en PDF.',
      '« À trier » : copiez la page de données de la CNSA et collez-la ; NEXUS garde les actualités qui citent les MDPH. Le relevé se fait aussi depuis le Fil d’info.'
    ]],
    ['proposals', 'Propositions', [
      'Proposez une façon de travailler ou une évolution, et choisissez qui la valide : des agents, des personnes, des groupes, des services ou des communautés de Workflow. Toute l’équipe peut la lire.',
      'Un service ou un groupe compte pour une réponse : celle de la première personne qui la donne. Personne ne valide sa propre proposition.',
      '« Tous doivent être d’accord » : un seul refus suffit à refuser. « Un seul accord suffit » : il faut que tous refusent.',
      'Une précision ou un refus demande un motif. Chacun peut changer son avis tant que la proposition n’est pas acceptée.',
      'Modifier le texte, les documents ou les validateurs redemande tous les avis ; les motifs précédents restent lisibles jusqu’à la nouvelle réponse.',
      'Une proposition acceptée devient une tâche, un projet ou une information du Fil d’info, avec un lien. Une tâche ainsi créée reste sur ce poste, comme toute tâche hors projet.'
    ]],
    ['rgpd', 'RGPD', [
      '« À compléter » réunit les fiches auxquelles il manque un élément obligatoire.',
      'La détection propose ; rien n’entre au registre sans votre accord.',
      'L’historique d’une fiche permet de rétablir une ancienne valeur.',
      'Une activité partagée arrive chez toute l’équipe par le dossier partagé.'
    ]],
    ['settings', 'Réglages', [
      'Onze pages avec une recherche ; les pages de l’équipe sont modifiables par l’administrateur.',
      'Administrateur : gardez une sauvegarde récente. Sans elle, une réinstallation oblige vos collègues à vous accepter de nouveau.',
      'Mon profil, et Mot de passe et sauvegarde : photo, mot de passe, clé de récupération, sauvegarde, export et restauration.',
      'NEXUS se verrouille après 30 minutes d’absence. Le délai se règle dans Mot de passe et sauvegarde, et ce que vous écriviez est rouvert ensuite.',
      'Dossiers surveillés : un nouveau fichier, une modification ou une suppression vous est signalé par la cloche.',
      'Extensions : des rubriques en plus, comme la Cartographie. Chacune s’active ou se coupe sur ce poste ; l’administrateur peut en ajouter depuis un fichier .zip.'
    ]],
    ['security', 'Sécurité', [
      'N’ouvrez pas une pièce jointe .html ou .htm reçue par e-mail, surtout dans le navigateur où vous utilisez NEXUS. Piégée, elle pourrait copier ou abîmer vos données, et atteindre le dossier de l’équipe. Un doute ? Demandez à votre service informatique.',
      'Le plus sûr : réservez un navigateur à NEXUS, par exemple Edge si vos pièces jointes s’ouvrent dans Chrome, et n’y ouvrez rien d’autre. Un changement de navigateur demande d’abord une sauvegarde : voyez avec votre administrateur.',
      'Gardez une sauvegarde récente hors du dossier partagé.'
    ]],
    ['', 'Partout', [
      'Chaque changement est enregistré aussitôt et s’annule pendant 8 secondes.',
      'Ctrl + K ouvre la recherche générale.',
      'La cloche réunit les notifications et les mentions.',
      'Mode clair ou sombre ; l’application s’adapte à la taille de l’écran.',
      'Les données sont chiffrées sur ce poste ; l’équipe se synchronise par un dossier partagé, sans serveur.',
      'Le dossier partagé se choisit une seule fois. À chaque ouverture, le navigateur demande votre accord : choisissez « Autoriser ».'
    ]]
  ];

  /** `sheet` : fiche commune ; `getTopic()` : rubrique ouverte. */
  function createModule({ sheet, getTopic }) {
    const added = new Map(); // aide des extensions
    const draw = (topic, query) => [...TOPICS.slice(0, -3), ...added.values(), ...TOPICS.slice(-3)]
      .map(([key, title, points]) => [key, title, points.filter((point) => matchesQuery([title, point], query))])
      .filter(([, , points]) => points.length)
      .sort((a, b) => (b[0] === topic) - (a[0] === topic))
      .map(([, title, points]) => `<section class="home-block"><div class="home-block-head"><h2>${title}</h2></div><ul class="side-points">${points.map((point) => `<li>${point}</li>`).join('')}</ul></section>`)
      .join('') || `<p class="task-sheet-empty">Aucune aide ne correspond à « ${escapeHtml(query)} ».</p>`;

    sheet.addTypes({
      help: {
        label: 'Aide',
        nameOf: () => 'Comment faire ?',
        load: (topic) => ({ topic }),
        render: ({ topic }) => `<input class="project-input" id="side-help" type="search" data-live="search" placeholder="Rechercher dans l’aide" aria-label="Rechercher dans l’aide" autocomplete="off">
          <div id="side-help-topics" class="task-sheet-stack" aria-live="polite">${draw(topic, '')}</div><p class="side-credit">${CREDIT}</p>`,
        inputs: { search: ({ topic }, { value }) => { document.getElementById('side-help-topics').innerHTML = draw(topic, value); } }
      }
    });

    /** Aide d'une extension : `[titre, points]`, ou `null` pour la retirer. */
    function setTopic(id, topic) {
      if (topic) added.set(id, [id, escapeHtml(topic[0]), topic[1].map(escapeHtml)]);
      else added.delete(id);
    }

    return { open: () => sheet.open('help', getTopic()), setTopic };
  }

  global.TaskMDAHelp = { createModule };
}(window));

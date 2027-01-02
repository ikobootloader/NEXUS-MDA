/** Réglages : onze pages dans un sommaire, une recherche, et chaque changement enregistré aussitôt avec « Annuler ». */
(function (global) {
  'use strict';

  const { icon } = global.TaskMDAWorkflowScreen;
  const PAGE_KEY = 'taskmda_settings_page';
  const GROUPS = [
    ['Pour moi', ['profil', 'affichage', 'protection']],
    ['Pour l’équipe', ['marque', 'droits', 'partage', 'listes', 'menu']],
    ['Outils', ['courriels', 'dossiers', 'extensions']]
  ];
  const SCOPES = {
    me: ['person', 'Pour vous seulement'],
    team: ['group', 'Pour toute l’équipe'],
    mixed: ['group', 'Le lien au dossier est propre à ce poste, la protection vaut pour toute l’équipe'],
    tool: ['computer', 'Enregistré sur ce poste']
  };
  /** `also` : d'autres mots pour trouver la page. Les pages d'outils ont leur contenu dans le HTML. */
  const PAGES = {
    profil: { scope: 'me', title: 'Mon profil', icon: 'person', also: 'nom email photo compte identité' },
    affichage: { scope: 'me', title: 'Affichage', icon: 'palette', also: 'thème sombre clair largeur plein écran icônes vulgarité langage résumé' },
    protection: { scope: 'me', title: 'Mot de passe et sauvegarde', icon: 'shield_lock', also: 'clé verrouillage absence verrouiller export import json csv excel restaurer réinitialiser' },
    marque: { scope: 'team', title: 'Nom et couleurs', icon: 'brush', also: 'logo identité couleur bandeau' },
    droits: { scope: 'team', title: 'Personnes et droits', icon: 'admin_panel_settings', also: 'admin habilitation rôle super' },
    partage: { scope: 'mixed', title: 'Dossier partagé', icon: 'folder_shared', also: 'chiffrer invitation phrase secrète équipe' },
    listes: { scope: 'team', title: 'Listes et règles', icon: 'list_alt', also: 'thématique lien web accès rapide archivage groupe' },
    menu: { scope: 'team', title: 'Menu et rubriques', icon: 'menu_open', also: 'onglet vue masquer épingler' },
    courriels: { scope: 'tool', title: 'E-mails types', icon: 'mail', also: 'mail courriel modèle variable générateur' },
    dossiers: { scope: 'tool', title: 'Dossiers surveillés', icon: 'folder_eye', also: 'surveillance fichier observateur alerte' },
    extensions: { scope: 'tool', title: 'Extensions', icon: 'extension', also: 'module plugin rubrique ajouter installer zip' }
  };
  const PLACES = [['menu', 'Dans le menu'], ['recherche', 'Par la recherche'], ['masquee', 'Masquée']];
  const RIGHT_REASONS = {
    member: 'réservé aux membres du projet', manager: 'réservé aux propriétaires et managers', owner: 'réservé aux propriétaires',
    author: 'élément d’une autre personne', archived: 'projet archivé pour tous', editor: 'réservé à qui peut modifier Workflow', admin: 'réservé à l’administrateur'
  };
  const CHANGE_VERBS = { CREATE: 'création', UPDATE: 'modification', DELETE: 'suppression', ADD: 'ajout', REMOVE: 'retrait', MOVE: 'déplacement', SEND: 'envoi', LOCK: 'réservation', UNLOCK: 'fin de réservation' };
  const CHANGE_THINGS = {
    PROJECT: 'projet', TASK: 'tâche', MESSAGE: 'message', MEMBER: 'membre ou rôle', INVITE: 'invitation par e-mail', GROUP: 'groupe', USER_GROUP: 'membres d’un groupe',
    THEME: 'thématique', DOCUMENT: 'document', NOTE: 'note', EPIC: 'chantier', FEATURE: 'lot', RESOURCE: 'élément', FEATURE_TO_EPIC: 'lot', TASK_TO_FEATURE: 'tâche', WORKFLOW: 'fiche de Workflow', SETTING: 'réglage d’équipe'
  };
  /** `DELETE_TASK` : « tâche, suppression ». */
  function describeChange(type) {
    const [verb, ...thing] = type.split('_');
    return `${CHANGE_THINGS[thing.join('_')]}, ${CHANGE_VERBS[verb]}`;
  }

  const LEVELS = [['owner', 'Propriétaire'], ['manager', 'Manager'], ['member', 'Membre']];
  const ESSENTIAL = ['tasks', 'calendar', 'docs', 'messages', 'feed', 'proposals'];
  const PRESETS = {
    essentiel: ['Essentiel', ESSENTIAL],
    encadrement: ['Encadrement', [...ESSENTIAL, 'notes', 'workflow', 'rgpd']],
    tout: ['Tout', null]
  };

  const simplify = (text) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' ');
  const copy = (value) => JSON.parse(JSON.stringify(value));

  function createModule(opts) {
    const { ui, actions } = opts;
    const esc = opts.escapeHtml;
    const el = (id) => document.getElementById(id);
    let page = PAGES[localStorage.getItem(PAGE_KEY)] ? localStorage.getItem(PAGE_KEY) : 'profil';
    let data = null;
    let tone = '';
    let target = '';           // réglage à montrer au prochain affichage
    let isChosen = false;      // page demandée : le clavier y est placé
    let shownTool = '';
    let shownHtml = '';
    let olderFiles;            // undefined : à compter ; null : inconnu
    let turn = 0;
    let latest = null;
    let isForced = false;
    let jobs = 0;
    let queue = Promise.resolve();
    let isStale = false;       // affichage remis à la fin d'une saisie ou d'un clic
    let isPointerDown = false;
    const opened = new Set();

    /* Morceaux d'écran */
    const setting = (name, text, control, forId = '') => `<div class="setting" data-setting="${esc(name)}">
      <div>${forId ? `<label class="settings-name" for="${esc(forId)}">${esc(name)}</label>` : `<span class="settings-name">${esc(name)}</span>`}${text ? `<p>${text}</p>` : ''}</div>
      <div class="setting-control">${control}</div></div>`;
    const block = (title, text, content) => `<section class="panel settings-block">${title ? `<h5>${title}</h5>` : ''}${text ? `<p class="settings-lead">${text}</p>` : ''}${content}</section>`;
    const input = (field, value, more = '') => `<input class="project-input" id="set-${esc(field)}" data-field="${esc(field)}" value="${esc(value)}" ${more}>`;
    const listOptions = (choices, value) => choices.map(([key, label]) => `<option value="${esc(key)}"${key === value ? ' selected' : ''}>${esc(label)}</option>`).join('');
    const select = (field, choices, value, label = '') => `<select class="project-input" id="set-${esc(field)}" data-field="${esc(field)}" ${label ? `aria-label="${esc(label)}"` : ''}>${listOptions(choices, value)}</select>`;
    const toggle = (field, label, value) => `<input type="checkbox" role="switch" class="settings-switch" id="set-${field}" data-field="${field}" aria-label="${esc(label)}"${value ? ' checked' : ''}>`;
    const segment = (label, buttons) => `<div class="project-segment settings-segment" role="group" aria-label="${esc(label)}">${buttons.map(([attributes, id, text, isOn]) => `<button type="button" id="${id}" ${attributes} aria-pressed="${!!isOn}">${esc(text)}</button>`).join('')}</div>`;
    const pick = (field, label, choices, value) => segment(label, choices.map(([key, text]) => [`data-pick="${field}" data-value="${key}"`, `pick-${field}-${key}`, text, key === value]));
    const button = (act, text, more = '') => `<button type="button" class="home-link" id="act-${act}" data-act="${act}" ${more}>${esc(text)}</button>`;
    const removeButton = (key, name, label = 'Retirer') => `<button type="button" class="settings-remove" data-remove="${esc(key)}" aria-label="${label} ${esc(name)}" title="${label}">${icon('close')}</button>`;
    const badge = (isGood, text) => `<span class="settings-badge${isGood ? ' is-good' : ''}">${icon(isGood ? 'check_circle' : 'error')}${esc(text)}</span>`;
    const value = (text) => `<span class="settings-value">${esc(text)}</span>`;
    const teamOnly = (control, text) => (data.isAdmin ? control : value(text));
    const initials = (name) => esc(name.split(/\s+/).filter(Boolean).map((word) => word[0]).join('').slice(0, 2).toUpperCase());
    const rows = (items) => `<ul class="settings-rows">${items.join('')}</ul>`;
    const formatDate = (time) => new Date(time).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
    const s = (count) => (count > 1 ? 's' : '');

    /* Contenu des pages */
    const CONTENT = {
      profil() {
        const { me, jobs: jobNames, identities } = data;
        const portrait = me.photo ? `<span class="settings-portrait"><img src="${esc(me.photo)}" alt=""></span>` : `<span class="settings-portrait">${initials(me.name)}</span>`;
        return block('', '',
          setting('Photo', 'PNG ou JPG, 2 Mo au plus.', portrait + (me.photo ? button('photoRemove', 'Retirer') : '') + button('photo', me.photo ? 'Changer' : 'Choisir'))
          + setting('Nom affiché', 'Celui que voient vos collègues.', input('name', me.name, 'required maxlength="120" autocomplete="off"'), 'set-name')
          + setting('E-mail professionnel', 'Facultatif.', input('email', me.email, 'type="email" autocomplete="off"'), 'set-email')
          + setting('Poste', 'Relie votre compte à votre fiche d’agent dans Workflow.', `${input('job', me.job, 'list="settings-jobs" maxlength="120" autocomplete="off"')}<datalist id="settings-jobs">${jobNames.map((name) => `<option value="${esc(name)}"></option>`).join('')}</datalist>`, 'set-job'))
          + (identities.length ? block('Comptes reconnus comme les vôtres', 'Retirez ceux qui ne sont pas à vous. Vous perdrez l’accès aux projets réservés à ces personnes.',
            rows(identities.map(({ id, name, text }) => `<li><span class="settings-avatar">${initials(name)}</span><div><span class="settings-name">${esc(name)}</span><p>${esc(text)}</p></div>${removeButton(`identity:${id}`, name)}</li>`))) : '');
      },

      affichage() {
        const { display } = data;
        return block('', '',
          setting('Thème', '', pick('theme', 'Thème', [['light', 'Clair'], ['dark', 'Sombre']], display.isDark ? 'dark' : 'light'))
          + setting('Largeur des pages', 'Toute la largeur convient aux grands écrans et aux tableaux.', pick('wide', 'Largeur des pages', [['false', 'Normale'], ['true', 'Toute la largeur']], String(display.wide))))
          + block('Lecture et écriture', '',
            setting('Résumer les longs messages', 'Dans les actualités de l’accueil. Le texte complet reste dans le fil d’info.', toggle('summary', 'Résumer les longs messages', display.summary))
            + setting('Mots grossiers', 'Dans vos messages, vos descriptions et le fil d’info.', select('words', [['convert', 'Remplacer par un mot neutre'], ['remove', 'Retirer'], ['off', 'Laisser tels quels']], display.words), 'set-words'));
      },

      protection() {
        const { backup, hasRecovery, lock } = data;
        const last = backup.lastSuccessAt ? `Dernière sauvegarde le ${formatDate(backup.lastSuccessAt)}.` : 'Aucune sauvegarde sur ce poste pour le moment.';
        return block('Accès', '',
          setting('Mot de passe', '', button('password', 'Changer'))
          + setting('Clé de récupération', `Elle ouvre vos données si vous oubliez le mot de passe. Gardez-la hors de cet ordinateur.${hasRecovery ? ' Elle ne peut pas être affichée une seconde fois.' : ''}`, button('recovery', hasRecovery ? 'Renouveler' : 'Créer'))
          + setting('Verrouillage après une absence', 'Ce que vous écriviez est gardé. Les notifications et la sauvegarde automatique reprennent quand vous rouvrez NEXUS.', select('lock', [['15', '15 minutes'], ['30', '30 minutes'], ['60', '1 heure'], ['120', '2 heures']], String(lock.minutes)), 'set-lock')
          + (lock.canAskPresence ? setting('Travail dans un autre logiciel', 'Il compte aujourd’hui comme une absence. Pour l’éviter, autorisez NEXUS à savoir si vous êtes devant l’ordinateur.', button('presence', 'Autoriser')) : ''))
          + block('Sauvegarde automatique', '',
            setting('Sauvegarder automatiquement', backup.active ? `${backup.problem ? `${esc(backup.problem)}. ` : ''}${last}` : 'Sans sauvegarde, une panne de cet ordinateur peut tout effacer. Une copie chiffrée est faite chaque jour, dans le dossier de votre choix.', toggle('backup', 'Sauvegarder automatiquement', backup.active))
            + (backup.active ? setting('Dossier', backup.folder ? esc(backup.folder) : 'À choisir sur ce poste.', button('backupFolder', backup.folder ? 'Changer' : 'Choisir') + (backup.folder ? button('backupNow', 'Sauvegarder maintenant') : ''))
              + setting('Mot de passe des sauvegardes', 'Il est demandé pour restaurer.', button('backupPassword', 'Changer')) : ''))
          + block('Vos données', '',
            setting('Copie complète', 'Un fichier chiffré, à restaurer sur un autre poste.', button('export', 'Exporter') + button('restore', 'Restaurer'))
            + setting('Projets et tâches pour Excel', 'Deux fichiers CSV, lisibles par tous.', button('csv', 'Exporter'))
            + (data.isAdmin ? setting('Effacer les données de ce poste', 'Le dossier partagé n’est pas touché.', button('wipe', 'Effacer', 'data-danger')) : ''));
      },

      marque() {
        const { brand } = data;
        const suffix = tone === 'dark' ? 'Dark' : 'Light';
        const color = (part, name) => {
          const key = `${part}${suffix}`;
          return setting(name, '', teamOnly(`<span class="settings-color"><input type="color" id="set-color-${key}" data-field="color:${key}" value="${brand.colors[key]}" aria-label="${name}, choisir"><input class="project-input" type="text" id="set-code-${key}" data-field="color:${key}" value="${brand.colors[key]}" pattern="#[0-9a-fA-F]{6}" required aria-label="${name}, code"></span>`, brand.colors[key]));
        };
        return block('', '',
          setting('Nom de l’application', '', teamOnly(input('appName', brand.appName, 'required maxlength="60"'), brand.appName), data.isAdmin ? 'set-appName' : '')
          + setting('Sous-titre', '', teamOnly(input('appSubtitle', brand.appSubtitle, 'required maxlength="90"'), brand.appSubtitle), data.isAdmin ? 'set-appSubtitle' : ''))
          + block('Couleurs', '', `${segment('Thème à régler', [['light', 'Thème clair'], ['dark', 'Thème sombre']].map(([key, text]) => [`data-tone="${key}"`, `tone-${key}`, text, tone === key]))}
            <div class="settings-preview is-${tone}" role="img" aria-label="Aperçu du bandeau et du menu">
              <div data-preview="chromeBg" style="background:${brand.colors[`chromeBg${suffix}`]}"><strong>${esc(brand.appName)}</strong> <small>${esc(brand.appSubtitle)}</small></div>
              <div data-preview="chromeMenu" style="background:${brand.colors[`chromeMenu${suffix}`]}"><i></i><i></i><i></i></div><div></div>
            </div>`
            + color('chromeBg', 'Bandeau du haut') + color('chromeMenu', 'Menu de gauche')
            + (data.isAdmin ? `<div class="settings-foot">${button('origin', 'Revenir au nom et aux couleurs d’origine')}</div>` : ''));
      },

      droits() {
        const { isAdmin, canTakeOver, admin, superAdmin, people, lastSync, roles, code, newPeople } = data;
        const choices = people.map(({ userId, choice }) => [userId, choice]);
        const syncText = `Les remettre à jour partout, après un import.${lastSync ? ` Dernière fois le ${formatDate(lastSync)}.` : ''}`;
        const renderRole = ({ roleKey, label, baseRole, isSystem }) => {
          const level = LEVELS.find(([key]) => key === baseRole)[1];
          const name = isAdmin
            ? `<input class="settings-inline" id="set-role-name:${esc(roleKey)}" data-field="role-name:${esc(roleKey)}" value="${esc(label)}" required maxlength="60" aria-label="Nom du rôle">`
            : `<div class="settings-name">${esc(label)}</div>`;
          if (isSystem || !isAdmin) return `<li>${name}<span class="settings-muted">${isSystem ? 'Rôle de base' : `Droits : ${level}`}</span></li>`;
          return `<li>${name}${select(`role-level:${roleKey}`, LEVELS, baseRole, `Niveau de ${label}`)}${removeButton(`role:${roleKey}`, label)}</li>`;
        };
        return block('Administration', '',
          setting('Administrateur', 'Il modifie les réglages de l’équipe.', teamOnly(select('admin', choices, admin.id), admin.name), isAdmin ? 'set-admin' : '')
          + setting('Super-administrateur', 'Il voit et modifie tout, même les données des autres.', teamOnly(select('superAdmin', [['', 'Personne'], ...choices], superAdmin.id), superAdmin.name), isAdmin ? 'set-superAdmin' : '')
          + (canTakeOver ? setting('Reprendre l’administration', isAdmin
            ? 'Ce poste n’a pas votre clé d’administrateur. Restaurez plutôt une sauvegarde récente, si vous en avez une.'
            : 'Seulement si l’administrateur ne peut plus utiliser l’application. Vos collègues devront l’accepter.', button('takeOver', 'Reprendre')) : '')
          + (isAdmin ? setting('Noms et e-mails', syncText, button('names', 'Mettre à jour') + (lastSync ? button('history', 'Historique') : '')) : ''))
          + (newPeople.length ? block('Nouvelles personnes', 'Demandez à chacune son code de vive voix, puis comparez. D’ici là, aucune clé de projet ne lui est envoyée.', rows(newPeople.map((person) =>
            `<li><div><span class="settings-name">${esc(person.name)}</span><p>${esc([person.code, person.hasNamesake && 'une autre personne porte déjà ce nom'].filter(Boolean).join(' · '))}</p></div><button type="button" class="home-link" data-confirm-person="${esc(person.userId)}" aria-label="Comparer le code de ${esc(person.name)}">Comparer le code</button></li>`))) : '')
          + (code ? block('', '', setting('Votre code', 'L’administrateur vous le demande de vive voix après votre première connexion, pour s’assurer que c’est bien vous.', value(code))) : '')
          + block('Rôles dans les projets', `Chaque rôle donne les droits d’un des trois niveaux.${isAdmin ? ' Si vous changez un niveau, les membres qui ont déjà ce rôle gardent les droits reçus.' : ''}`,
            rows(roles.map(renderRole))
            + (isAdmin ? `<form class="settings-add" data-add="role"><input class="project-input" name="name" id="add-role" placeholder="Nouveau rôle" aria-label="Nouveau rôle" required maxlength="60"><select class="project-input" name="level" id="add-role-level" aria-label="Niveau">${listOptions(LEVELS, 'member')}</select><button class="home-link">Ajouter</button></form>` : ''));
      },

      partage() {
        const { folder, team, overreach } = data;
        const isProtected = team === 'ready';
        const linked = !!folder.name;
        const teamTexts = {
          ready: ['Messages, fil d’info, Workflow, et événements, notes et documents partagés sont chiffrés dans le dossier.', 'Protégé', 'Changer'],
          locked: ['Demandez-le à votre administrateur. D’ici là, vos messages restent en attente sur ce poste.', 'À saisir', 'Saisir'],
          none: [`Rien ne part en clair : messages, fil d’info et Workflow attendent sur chaque poste que ${data.isAdmin ? 'vous le choisissiez' : 'l’administrateur le choisisse'}.`, 'À choisir', 'Choisir']
        }[team];
        const canSetTeam = data.isAdmin || team === 'locked';
        let older = 'Ceux ajoutés avant le chiffrement restent lisibles dans le dossier.';
        if (olderFiles === 0) older = 'Aucun fichier à chiffrer pour vous dans ce dossier.';
        if (olderFiles > 0) older = `${olderFiles} fichier${s(olderFiles)} ajouté${s(olderFiles)} avant le chiffrement reste${olderFiles > 1 ? 'nt' : ''} lisible${s(olderFiles)} dans le dossier.`;
        return block('', '',
          setting('Dossier relié à ce poste', linked ? `${esc(folder.name)}${folder.isConnected ? '' : '. Il n’est pas ouvert : le navigateur demande votre accord à chaque ouverture de NEXUS.'}` : 'Sans dossier, vous travaillez seul sur ce poste.',
            badge(folder.isConnected, folder.isConnected ? 'Relié' : linked ? 'À rouvrir' : 'Aucun') + (linked && !folder.isConnected ? button('reopen', 'Rouvrir') : '') + button('folder', linked ? 'Changer' : 'Choisir') + (linked ? button('unlink', 'Délier') : ''))
          + (folder.isConnected && teamTexts ? setting('Mot de passe d’équipe', teamTexts[0], badge(isProtected, teamTexts[1]) + (canSetTeam ? button('teamPassword', teamTexts[2]) : ''))
            + setting('Anciens fichiers', older, (olderFiles == null ? '' : badge(olderFiles === 0, olderFiles === 0 ? 'À jour' : 'À chiffrer')) + (olderFiles === 0 ? '' : button('encrypt', 'Les chiffrer'))) : ''))
          + (folder.isConnected ? block('Droits des changements reçus', 'Un changement de projet ou de Workflow qui dépasse les droits de son auteur n’est pas appliqué. Il est noté ici. Cela arrive aussi de bonne foi, à quelqu’un qui ignore encore que son rôle vient de changer.',
            overreach.length
              ? `${rows(overreach.map(({ name, type, reason, projectName, at }) => `<li><div><span class="settings-name">${esc(`${name} : ${describeChange(type)}`)}</span><p>${esc([projectName, RIGHT_REASONS[reason], formatDate(at)].filter(Boolean).join(' · '))}</p></div></li>`))}<div class="settings-foot">${button('forgetOverreach', 'Vider la liste')}</div>`
              : '<p class="settings-empty">Rien à signaler.</p>') : '')
          + block('', '', setting('Rejoindre un projet', 'Les invitations arrivent d’elles-mêmes. Sinon, demandez la phrase secrète du projet.', button('passphrase', 'Saisir une phrase secrète')));
      },

      listes() {
        const { isAdmin, themes, links, months, groups, canConvertGroups } = data;
        const renderLink = ({ id, name, url, category, description }) => `<li>${icon('link')}<div><span class="settings-name">${esc(name)}</span><p>${esc([category, description || url].filter(Boolean).join(' · '))}</p></div>
          <a class="home-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="Ouvrir ${esc(name)}">Ouvrir</a>${isAdmin ? `<button type="button" class="home-link" id="edit-link-${esc(id)}" data-edit-link="${esc(id)}" aria-label="Modifier ${esc(name)}">Modifier</button>${removeButton(`link:${id}`, name)}` : ''}</li>`;
        const renderTheme = ({ themeKey, name }) => (isAdmin
          ? `<li><input class="settings-inline" id="set-theme-name:${esc(themeKey)}" data-field="theme-name:${esc(themeKey)}" value="${esc(name)}" required maxlength="80" aria-label="Thématique">${removeButton(`theme:${themeKey}`, name)}</li>`
          : `<li><div class="settings-name">${esc(name)}</div></li>`);
        const isOne = groups.length === 1;
        return block('Thématiques', 'Proposées dans les projets, les tâches et les documents. Tout le monde peut en ajouter.',
          (themes.length ? rows(themes.map(renderTheme)) : '<p class="settings-empty">Aucune thématique pour l’instant.</p>')
          + '<form class="settings-add" data-add="theme"><input class="project-input" name="name" id="add-theme" placeholder="Nouvelle thématique" aria-label="Nouvelle thématique" required maxlength="80"><button class="home-link">Ajouter</button></form>')
          + block('Accès rapides', 'Des liens utiles, ouverts depuis l’accueil par toute l’équipe.',
            (links.length ? rows(links.map(renderLink)) : '<p class="settings-empty">Aucun lien pour l’instant.</p>')
            + (isAdmin ? `<div class="settings-foot">${button('link', 'Ajouter un lien')}</div>` : ''))
          + block('', '',
            setting('Archiver les tâches terminées', 'Elles restent dans les archives, et peuvent en sortir.', teamOnly(`<span>Au bout de</span>${input('months', months, 'type="number" min="1" max="36" required aria-label="Archiver au bout de, en mois"')}<span>mois</span>`, `Au bout de ${months} mois`))
            + setting('Groupes de personnes', 'Ils se gèrent dans Organisation.', button('openGroups', 'Ouvrir')))
          + (groups.length ? block('Anciens groupes de ce poste', 'Reprenez-les dans Organisation pour que toute l’équipe les voie. Leurs membres suivent.',
            rows(groups.map(({ groupKey, name, memberUserIds = [] }) => `<li>${icon('groups')}<div><span class="settings-name">${esc(name)}</span><p>${memberUserIds.length} membre${s(memberUserIds.length)}</p></div>${canConvertGroups ? `<button type="button" class="home-link" data-convert-group="${esc(groupKey)}" aria-label="Reprendre ${esc(name)}">Reprendre</button>` : ''}${removeButton(`group:${groupKey}`, name, 'Supprimer')}</li>`))
            + (canConvertGroups && !isOne ? `<div class="settings-foot">${button('convertAll', 'Tous les reprendre')}</div>` : '')) : '');
      },

      menu() {
        const { isAdmin, views } = data;
        const hubKeys = views.filter(({ hub }) => hub).map(({ hub }) => hub);
        const isPreset = (keys) => views.every(({ hub, place }) => !hub || (place === 'menu') === (keys || hubKeys).includes(hub));
        const locked = isAdmin ? '' : ' disabled';
        const renderView = ({ hub, section, label, place, tabs, openings, defaultTab, openingLabel }) => {
          const where = !hub ? '<span class="settings-muted">Dans le menu</span>'
            : isAdmin ? select(`place:${hub}`, PLACES, place, `Où trouver ${label}`)
              : `<span class="settings-muted">${PLACES.find(([key]) => key === place)[1]}</span>`;
          if (!tabs.length) return `<li><div class="settings-name is-alone">${esc(label)}</div>${where}</li>`;
          const boxes = tabs.map(({ key, label: text, isOn }) => `<label><input type="checkbox" id="set-tab:${section}:${key}" ${isAdmin ? `data-field="tab:${section}:${key}"` : ''}${isOn ? ' checked' : ''}${locked}>${esc(text)}</label>`).join('');
          const opening = isAdmin ? select(`default:${section}`, openings, defaultTab, `${openingLabel}, ${label}`) : `<strong>${esc(openings.find(([key]) => key === defaultTab)?.[1] || '')}</strong>`;
          return `<li class="has-details"><details data-view="${section}"${opened.has(section) ? ' open' : ''}><summary id="view-${section}">${esc(label)}</summary>
            <div class="settings-tabs">${boxes}<div class="settings-opening"><span>${openingLabel}</span>${opening}</div></div></details>${where}</li>`;
        };
        return block('Point de départ', 'Il choisit les rubriques du menu à votre place. Vous ajustez ensuite.', segment('Point de départ', Object.entries(PRESETS).map(([key, [text, keys]]) => [`data-preset="${key}"${locked}`, `preset-${key}`, text, isPreset(keys)])))
          + block('Rubriques', 'Une rubrique masquée garde ses données. « Par la recherche » : on l’ouvre avec Ctrl + K.', rows(views.map(renderView)));
      },

      extensions() {
        const { isAdmin, extensions } = data;
        const renderExtension = ({ id, name, version, author, description, icon: sign, isAdded, isOn, problem }) => `<li>${icon(sign)}<div><span class="settings-name">${esc(name)}</span>
          ${description ? `<p>${esc(description)}</p>` : ''}<p>${esc([`Version ${version}`, author, isAdded ? 'Ajoutée' : 'Fournie avec NEXUS'].filter(Boolean).join(' · '))}</p>
          ${isOn && problem ? `<p>${badge(false, 'N’a pas démarré')} ${esc(problem)}</p>` : ''}</div>${toggle(`extension:${id}`, `Activer ${esc(name)}`, isOn)}${isAdmin && isAdded ? removeButton(`extension:${id}`, name) : ''}</li>`;
        return block('Sur ce poste', 'Des rubriques en plus de celles de NEXUS. Une extension coupée disparaît du menu et garde ses données.',
          extensions.length ? rows(extensions.map(renderExtension)) : '<p class="settings-empty">Aucune extension.</p>')
          + block('', '', setting('Ajouter une extension', isAdmin
            ? 'Un fichier .zip. Elle pourra lire et modifier toutes vos données : ne prenez que celles dont vous connaissez l’auteur.'
            : 'Réservé à l’administrateur : une extension peut lire toutes les données de ce poste.', isAdmin ? button('extension', 'Choisir un fichier') : ''));
      }
    };

    /* Affichage */
    function renderMenu() {
      const isSearching = !!el('settings-search').value.trim();
      el('settings-menu').innerHTML = GROUPS.map(([title, pages]) => `<h4>${title}</h4>${pages.map((key) => `<button type="button" data-page="${key}"${key === page && !isSearching ? ' aria-current="page"' : ''}>${icon(PAGES[key].icon)}<span>${PAGES[key].title}</span></button>`).join('')}`).join('');
      el('settings-choice').innerHTML = GROUPS.map(([title, pages]) => `<optgroup label="${title}">${listOptions(pages.map((key) => [key, PAGES[key].title]), page)}</optgroup>`).join('');
    }

    function renderHead(title, text, isStatus) {
      el('settings-head').innerHTML = `<h4 id="settings-title" tabindex="-1">${title}</h4><p${isStatus ? ' role="status"' : ''}>${text}</p>`;
    }

    function renderBody(html) {
      const body = el('settings-body');
      const active = body.contains(document.activeElement) ? document.activeElement : null;
      const bounds = active && /^(text|search)$/.test(active.type) ? [active.selectionStart, active.selectionEnd] : null;
      // Les formulaires d'ajout pas encore envoyés gardent leur saisie.
      const drafts = [...body.querySelectorAll('.settings-add input')].filter((field) => field.value).map((field) => [field.id, field.value]);
      body.innerHTML = html;
      drafts.forEach(([id, text]) => { if (el(id)) el(id).value = text; });
      const next = active?.id && el(active.id);
      if (!next) return;
      next.focus({ preventScroll: true });
      if (bounds) next.setSelectionRange(...bounds);
    }

    function renderSearch(query) {
      const words = simplify(query).split(/\s+/).filter(Boolean);
      const matches = (text) => words.every((word) => simplify(text).includes(word));
      const found = [];
      Object.entries(PAGES).forEach(([key, { title, icon: sign, also }]) => {
        const box = document.createElement('div');
        box.innerHTML = CONTENT[key]?.() || '';
        const headings = [...(CONTENT[key] ? box : el(`settings-tool-${key}`)).querySelectorAll('h5')].map((node) => node.textContent);
        if (matches([title, also, ...headings].join(' '))) found.push([key, '', title, sign]);
        box.querySelectorAll('[data-setting]').forEach((node) => {
          if (matches(node.firstElementChild.textContent)) found.push([key, node.dataset.setting, title, sign]);
        });
      });
      renderHead('Résultats', found.length ? `${found.length} réglage${s(found.length)}` : 'Aucun réglage ne correspond. Essayez un mot plus court.', true);
      renderBody(found.length ? block('', '', rows(found.map(([key, name, title, sign]) => `<li>${icon(sign)}<div><span class="settings-name">${esc(name || title)}</span>${name ? `<p>${title}</p>` : ''}</div>
        <button type="button" class="home-link" data-open-page="${key}" data-open-setting="${esc(name)}" aria-label="Ouvrir ${esc(name || title)}">Ouvrir</button></li>`))) : '');
    }

    function draw({ force = false } = {}) {
      if (!data) return;
      const active = document.activeElement;
      const isTyping = active?.matches?.('#settings-body [data-field]') && 'defaultValue' in active && active.type !== 'checkbox' && active.value !== active.defaultValue;
      if (isTyping || isPointerDown) {
        isStale = true;
        return;
      }
      isStale = false;
      renderMenu();
      const query = el('settings-search').value.trim();
      const isTool = !query && !CONTENT[page];
      document.querySelectorAll('#settings-page [data-tool]').forEach((node) => node.classList.toggle('hidden', !isTool || node.dataset.tool !== page));
      el('settings-body').classList.toggle('hidden', isTool);
      if (query) {
        shownHtml = '';
        renderSearch(query);
        return;
      }
      const { title, scope } = PAGES[page];
      const [sign, scopeText] = SCOPES[scope];
      if (el('settings-title')?.textContent !== title) renderHead(title, `${icon(sign)}<span>${scopeText}</span>`);
      const notice = scope === 'team' && !data.isAdmin
        ? `<div class="settings-notice">${icon('info')}<div>Ces réglages sont gérés par ${esc(data.admin.name)}. ${data.admin.id ? button('write', 'Lui écrire') : ''}</div></div>` : '';
      const html = isTool ? '' : notice + CONTENT[page]();
      if (force || page + html !== shownHtml) renderBody(html);
      shownHtml = page + html;
      if (isTool && shownTool !== page) {
        shownTool = page;
        void opts.tools[page]();
      }
      if (page === 'partage' && olderFiles === undefined && data.folder.isConnected) {
        olderFiles = null;
        actions.countOlderFiles().then((count) => {
          olderFiles = count;
          draw();
        }).catch(() => null);
      }
    }

    function render({ force = false } = {}) {
      const mine = ++turn;
      isForced ||= force;
      latest = opts.read().then((next) => {
        if (mine !== turn) return latest; // un affichage plus récent est en cours
        data = next;
        tone ||= data.display.isDark ? 'dark' : 'light';
        const options = { force: isForced };
        isForced = false;
        return draw(options);
      });
      return latest;
    }

    /** Choisit la page, et au besoin le réglage à montrer, pour le prochain affichage. */
    function choose(nextPage, name = '') {
      if (PAGES[nextPage]) page = nextPage;
      target = name;
      isChosen = true;
      localStorage.setItem(PAGE_KEY, page);
      el('settings-search').value = '';
    }

    /** Affiche l'écran, à l'arrivée sur les Réglages. */
    async function show() {
      shownTool = '';
      olderFiles = undefined;
      await render();
      const body = el('settings-body');
      const found = !target ? null : ([...body.querySelectorAll('[data-setting]')].find((node) => node.dataset.setting === target)
        || [...body.querySelectorAll('h5')].find((node) => node.textContent === target)?.parentElement);
      if (found) {
        found.classList.add('is-found');
        found.scrollIntoView?.({ block: 'center' });
      }
      if (isChosen) (found?.lastElementChild.querySelector('input, select, button') || el('settings-title')).focus({ preventScroll: true });
      target = '';
      isChosen = false;
    }

    function open(nextPage, name) {
      choose(nextPage, name);
      opts.scrollTop();
      return show();
    }

    /* Enregistrement : un geste à la fois, puis l'écran est relu */
    function run(job) {
      jobs += 1;
      const done = queue.then(job).catch((error) => {
        console.error('Setting not saved:', error);
        ui.showToast('Ce changement n’a pas pu être enregistré');
      }).then(() => render({ force: true })).catch((error) => console.error('Settings not displayed:', error)).finally(() => { jobs -= 1; });
      queue = done;
      return done;
    }

    async function change(message, save, next, previous) {
      if (await save(next) === false) return;
      ui.showUndo(message, { undo: () => run(() => save(previous)) });
    }

    const changeMenu = (message, edit) => {
      const next = copy(data.menu);
      edit(next);
      return change(message, actions.saveMenu, next, data.menu);
    };
    const setPlace = (hub, key, place) => {
      hub.tabs[key] = place !== 'masquee';
      hub.pinned[key] = place === 'menu';
    };
    const nameTaken = (items, name, except) => items.some((item) => item !== except && simplify(item.name || item.label).trim() === simplify(name).trim());

    /** Un réglage par champ ; les champs répétés portent leur clé après « : ». */
    const SAVE = {
      name: (name) => change('Nom enregistré', actions.saveProfile, { name }, { name: data.me.name }),
      email: (email) => change('E-mail enregistré', actions.saveProfile, { email: email.toLowerCase() }, { email: data.me.email }),
      job: (job) => change('Poste enregistré', actions.saveProfile, { job }, { job: data.me.job }),
      theme: (theme) => change('Thème changé', actions.saveTheme, theme, data.display.theme),
      wide: (wide) => change('Largeur changée', actions.saveDisplay, { wide: wide === 'true' }, { wide: data.display.wide }),
      summary: (isOn) => change(isOn ? 'Longs messages résumés' : 'Messages affichés en entier', actions.saveDisplay, { feedSummaryAutoEnabled: isOn }, { feedSummaryAutoEnabled: data.display.summary }),
      words: (words) => change('Choix enregistré', actions.saveWords, words, data.display.words),
      lock: (minutes) => change('Délai enregistré', actions.saveDisplay, { lockMinutes: Number(minutes) }, { lockMinutes: data.lock.minutes }),
      backup: (isOn) => (isOn ? actions.enableBackup() : actions.disableBackup()),
      appName: (appName) => change('Nom enregistré', actions.saveBrand, { appName }, { appName: data.brand.appName }),
      appSubtitle: (appSubtitle) => change('Sous-titre enregistré', actions.saveBrand, { appSubtitle }, { appSubtitle: data.brand.appSubtitle }),
      color: (color, key) => change('Couleur enregistrée', actions.saveBrand, { [key]: color.toLowerCase() }, { [key]: data.brand.saved[key] }),
      admin: async (userId) => {
        const { name } = data.people.find((person) => person.userId === userId);
        if (!await ui.askConfirm(`Confier l’administration à ${name} ?\n\nVous ne pourrez plus modifier les réglages de l’équipe.`, { confirmLabel: 'Confier' })) return;
        if (await actions.saveBrand({ adminUserId: userId }) !== false) ui.showToast(`${name} administre l’application`);
      },
      superAdmin: async (userId) => {
        const name = data.people.find((person) => person.userId === userId)?.name || 'Personne';
        if (userId && !await ui.askConfirm(`Donner tous les droits à ${name} ?\n\nCette personne verra et modifiera tout, même les données des autres.`, { confirmLabel: 'Donner' })) return;
        const previous = data.superAdmin;
        if (await actions.saveBrand({ superAdminUserId: userId, superAdminName: name }) === false) return;
        const message = userId ? `${name} a tous les droits` : 'Plus de super-administrateur';
        // On peut perdre ici le droit de revenir en arrière.
        if (!actions.isAdmin()) ui.showToast(message);
        else ui.showUndo(message, { undo: () => run(() => actions.saveBrand({ superAdminUserId: previous.id, superAdminName: previous.savedName })) });
      },
      'role-name': (label, key) => {
        const role = data.roles.find(({ roleKey }) => roleKey === key);
        if (nameTaken(data.roles, label, role)) return ui.showToast(`« ${label} » existe déjà`);
        return change('Rôle renommé', actions.saveRoles, data.roles.map((item) => (item === role ? { ...item, label } : item)), data.roles);
      },
      'role-level': (baseRole, key) => change('Niveau changé', actions.saveRoles, data.roles.map((item) => (item.roleKey === key ? { ...item, baseRole } : item)), data.roles),
      'theme-name': (name, key) => {
        const theme = data.themes.find(({ themeKey }) => themeKey === key);
        if (nameTaken(data.themes, name, theme)) return ui.showToast(`« ${name} » existe déjà`);
        return change('Thématique renommée', actions.renameTheme, { from: theme.name, to: name }, { from: name, to: theme.name });
      },
      months: (months) => change('Durée enregistrée', actions.saveMonths, months, data.months),
      place: (place, key) => changeMenu('Menu enregistré', ({ globalHub }) => setPlace(globalHub, key, place)),
      tab: (isOn, section, key) => {
        const view = data.views.find((item) => item.section === section);
        if (!isOn && view.tabs.filter((tab) => tab.isOn).length === 1) return ui.showToast('Gardez au moins un onglet, ou masquez la rubrique');
        return changeMenu('Onglets enregistrés', (menu) => { menu[section].tabs[key] = isOn; });
      },
      extension: (isOn, id) => actions.setExtension(id, isOn),
      default: (key, section) => changeMenu('Choix enregistré', (menu) => { menu[section].defaultTab = key; })
    };

    async function editLink(id) {
      const link = data.links.find((item) => item.id === id);
      const answer = await ui.ask({
        title: link ? 'Modifier le lien' : 'Ajouter un lien',
        fields: [
          { name: 'name', label: 'Nom', value: link?.name || '', required: true },
          { name: 'url', label: 'Adresse', value: link?.url || 'https://', required: true },
          { name: 'category', label: `Catégorie${data.categories.length ? ` (déjà utilisées : ${data.categories.join(', ')})` : ''}`, value: link?.category || '' },
          { name: 'description', label: 'Description', value: link?.description || '' }
        ],
        validate: ({ url }) => (actions.isWebAddress(url) ? '' : 'Cette adresse n’est pas valable. Elle commence par https:// ou http://.'),
        confirmLabel: 'Enregistrer'
      });
      if (!answer) return;
      const now = Date.now();
      const next = link
        ? data.links.map((item) => (item === link ? { ...item, ...answer, updatedAt: now } : item))
        : [{ ...answer, createdAt: now, updatedAt: now }, ...data.links];
      await change('Lien enregistré', actions.saveLinks, next, data.links);
    }

    const without = (items, field, key) => items.filter((item) => item[field] !== key);
    const REMOVE = {
      identity: (id) => actions.forgetIdentity(id),
      extension: (id) => actions.removeExtension(id),
      role: (key) => change('Rôle retiré', actions.saveRoles, without(data.roles, 'roleKey', key), data.roles),
      theme: async (key) => {
        const { name } = data.themes.find(({ themeKey }) => themeKey === key);
        await actions.removeTheme(name);
        ui.showUndo('Thématique retirée', { undo: () => run(() => actions.addTheme(name)) });
      },
      link: (id) => change('Lien retiré', actions.saveLinks, without(data.links, 'id', id), data.links),
      group: async (key) => {
        const { name } = data.groups.find(({ groupKey }) => groupKey === key);
        if (await ui.askDelete(`Supprimer le groupe « ${name} » ?`)) await actions.removeGroup(key);
      }
    };

    async function convertGroups(keys) {
      const isMany = !keys;
      if (await ui.askConfirm(`Reprendre ${isMany ? 'ces groupes' : 'ce groupe'} dans Organisation ?\n\nToute l’équipe ${isMany ? 'les' : 'le'} verra. Leurs membres deviennent des agents.`, { confirmLabel: 'Reprendre' })) await actions.convertGroups(keys);
    }

    const ACTS = {
      photoRemove: () => change('Photo retirée', actions.saveProfile, { photo: '' }, { photo: data.me.photo }),
      link: () => editLink(''),
      convertAll: () => convertGroups(null),
      origin: () => change('Nom et couleurs d’origine rétablis', actions.saveBrand, actions.originalBrand, data.brand.saved),
      write: () => actions.writeTo(data.admin.id)
    };
    // Après ceux-ci, on quitte l'écran ou une fenêtre s'ouvre : rien à relire ensuite.
    const LEAVE = new Set(['write', 'openGroups', 'passphrase', 'wipe']);

    // Après ceux-ci, les fichiers à chiffrer sont à recompter.
    const RECOUNT = new Set(['folder', 'reopen', 'unlink', 'teamPassword', 'encrypt']);

    /** Hors de la file : fermer la fenêtre de Windows sans choisir ne bloque rien. */
    function pickFile(accept, receive) {
      const field = document.createElement('input');
      field.type = 'file';
      field.accept = accept;
      field.addEventListener('change', () => { if (field.files[0]) void run(() => receive(field.files[0])); });
      field.click();
    }

    async function savePhoto(file) {
      if (!/^image\/(png|jpeg)$/.test(file.type) || file.size > 2 * 1024 * 1024) return ui.showToast('Choisissez une image PNG ou JPG de 2 Mo au plus');
      return change('Photo enregistrée', actions.saveProfile, { photo: await actions.readImage(file) }, { photo: data.me.photo });
    }

    function onClick(event) {
      const node = event.target.closest('button');
      if (!node || node.disabled) return;
      const { page: nextPage, openPage, openSetting, pick: field, value: choice, tone: nextTone, preset, act, remove, editLink: linkId, convertGroup, confirmPerson } = node.dataset;
      if (nextPage) void open(nextPage);
      else if (openPage) void open(openPage, openSetting);
      else if (field) {
        if (node.getAttribute('aria-pressed') !== 'true') void run(() => SAVE[field](choice));
      } else if (nextTone) {
        tone = nextTone;
        draw();
      } else if (preset) {
        const [name, keys] = PRESETS[preset];
        void run(() => changeMenu(`Menu « ${name} » appliqué`, ({ globalHub }) => data.views.forEach(({ hub }) => {
          if (hub) setPlace(globalHub, hub, !keys || keys.includes(hub) ? 'menu' : 'recherche');
        })));
      } else if (remove) {
        const [kind, ...key] = remove.split(':');
        void run(() => REMOVE[kind](key.join(':')));
      } else if (linkId) void run(() => editLink(linkId));
      else if (convertGroup) void run(() => convertGroups([convertGroup]));
      else if (confirmPerson) void run(() => actions.confirmPerson(confirmPerson));
      else if (act === 'photo') pickFile('image/png,image/jpeg', savePhoto);
      else if (act === 'restore') pickFile('application/json,.json', actions.restore);
      else if (act === 'extension') pickFile('.zip', actions.installExtension);
      else if (LEAVE.has(act)) void (ACTS[act] || actions[act])();
      else if (act) {
        void run(async () => {
          await (ACTS[act] || actions[act])();
          if (RECOUNT.has(act)) olderFiles = undefined;
        });
      }
    }

    function onChange(event) {
      const field = event.target;
      if (field.id === 'settings-choice') {
        void open(field.value);
        return;
      }
      const [kind, ...key] = (field.dataset.field || '').split(':');
      if (!kind) return;
      let next = field.type === 'checkbox' ? field.checked : field.value.trim();
      if (field.type === 'number' && next !== '') next = Math.min(Number(field.max), Math.max(Number(field.min), Math.round(Number(next))));
      const isEmpty = field.required && next === '';
      if (isEmpty || (field.type !== 'number' && !field.checkValidity())) {
        field.value = field.defaultValue;
        ui.showToast(isEmpty ? 'Ce champ ne peut pas rester vide' : 'Cette valeur n’est pas valable');
        return;
      }
      // La saisie est prise en compte : l'écran peut être redessiné, sauf si un autre champ est en cours.
      if ('defaultValue' in field && field.type !== 'checkbox') {
        const isSame = field.value.trim() === field.defaultValue;
        field.defaultValue = field.value;
        if (isSame) return;
      }
      const isRoleOrTheme = !['tab', 'default'].includes(kind);
      void run(() => SAVE[kind](next, ...(isRoleOrTheme ? [key.join(':')] : key)));
    }

    function onInput(event) {
      const field = event.target;
      if (field.id === 'settings-search') draw();
      else if (field.type === 'color') el('settings-body').querySelector(`[data-preview="${field.dataset.field.slice(6).replace(/Light|Dark/, '')}"]`).style.background = field.value;
    }

    async function onSubmit(event) {
      const form = event.target.closest('[data-add]');
      if (!form) return;
      event.preventDefault();
      const name = form.elements.name.value.trim();
      const isRole = form.dataset.add === 'role';
      if (!name) return;
      if (nameTaken(isRole ? data.roles : data.themes, name)) {
        ui.showToast(`« ${name} » existe déjà`);
        return;
      }
      const baseRole = form.elements.level?.value;
      form.reset();
      await run(async () => {
        if (isRole) return change(`« ${name} » ajouté`, actions.saveRoles, [...data.roles, { roleKey: `custom:${opts.uuid()}`, label: name, baseRole }], data.roles);
        await actions.addTheme(name);
        // Le retrait est réservé à l'administrateur.
        if (data.isAdmin) ui.showUndo(`« ${name} » ajoutée`, { undo: () => run(() => actions.removeTheme(name)) });
        else ui.showToast(`« ${name} » ajoutée`);
        return null;
      });
    }

    function bindDom() {
      const root = el('global-settings-section');
      root.addEventListener('click', onClick);
      root.addEventListener('change', onChange);
      root.addEventListener('input', onInput);
      root.addEventListener('submit', onSubmit);
      root.addEventListener('toggle', (event) => {
        const { view } = event.target.dataset;
        if (view) opened[event.target.open ? 'add' : 'delete'](view);
      }, true);
      el('settings-search').addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          event.target.value = '';
          draw();
        } else if (event.key === 'Enter') el('settings-body').querySelector('[data-open-page]')?.click();
      });
      // Redessiner entre l'appui et le relâchement ferait perdre le clic.
      root.addEventListener('pointerdown', () => { isPointerDown = true; });
      const resume = () => setTimeout(() => {
        isPointerDown = false;
        if (isStale) draw({ force: true });
      });
      ['pointerup', 'pointercancel'].forEach((type) => document.addEventListener(type, resume));
      root.addEventListener('focusout', () => setTimeout(() => { if (isStale && !isPointerDown) draw({ force: true }); }));
    }

    return { bindDom, render, show, choose, isBusy: () => jobs > 0 };
  }

  global.TaskMDASettings = { createModule };
}(window));

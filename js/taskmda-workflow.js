/**
 * Workflow : ce que sont l'organisation, les processus, les tâches, les référentiels et les accès, et les règles qui les relient.
 * Aucun affichage ici : `taskmda-workflow-screen.js` montre les listes, `taskmda-workflow-sheet.js` la fiche.
 * Toutes les écritures passent par `NexusAPI.workflow`.
 */
(function (global) {
  'use strict';

  // --- Fiche d'agent et droit de modifier -------------------------------------------------------------------------------

  function normalize(value) {
    return String(global.TaskMDACoreUtils.normalizeSearch(value) || '').trim();
  }

  const idList = (value) => [...new Set([value].flat().map((item) => String(item || '').trim()).filter(Boolean))];

  // Fiches agent correspondant à un utilisateur : lien explicite (metadata.userId) ou identifiant/nom = handle.
  function getWorkflowAgentsForIdentity(agents, rawUserId, rawUserName) {
    const currentId = String(rawUserId || '').trim();
    const currentName = normalize(rawUserName || '');
    return (Array.isArray(agents) ? agents : []).filter((agent) => {
      const metadataUserId = String(agent?.metadata?.userId || '').trim();
      const handle = normalize(agent?.handle || '');
      // Une fiche reliée à un compte n'est qu'à lui : prendre le nom d'un collègue ne donne pas ses droits.
      if (metadataUserId) return metadataUserId === currentId;
      return (currentName && handle === currentName)
        || (currentId && handle === normalize(currentId));
    });
  }

  /**
   * Droit de modifier Workflow et l'État du SI : case de la fiche agent. Une fiche plus ancienne, sans cette case,
   * garde le droit que lui donnait son intitulé ou son indice de rôle.
   */
  function canAgentEditWorkflow(agent) {
    if (typeof agent?.canEditWorkflow === 'boolean') return agent.canEditWorkflow;
    const title = normalize(agent?.title || '');
    const hints = Array.isArray(agent?.rbacHints) ? agent.rbacHints.map((hint) => normalize(hint)) : [];
    return ['manager', 'workflow_manager', 'admin', 'workflow_admin'].some((hint) => hints.includes(hint))
      || title.includes('manager')
      || title.includes('responsable');
  }

  /** Ce droit demande une fiche reliée au compte : un nom se choisit, et ne prouve rien. */
  function isWorkflowManagerForIdentity(agents, userId) {
    return getWorkflowAgentsForIdentity(agents, userId).some(canAgentEditWorkflow);
  }

  /** Règles et accords d'un processus, complétés. */
  function readValidation(source) {
    const { validation = {} } = source || {};
    const requiredLevels = Math.max(1, Number(validation?.requiredLevels) || 2);
    const requiredRoleIds = idList(validation?.requiredRoleIds);
    return {
      level: Math.max(0, Math.min(requiredLevels, Number(validation?.level) || 0)),
      requiredLevels,
      requiredRoleIds,
      levelRules: Array.from({ length: requiredLevels }, (_, index) => {
        const rule = validation?.levelRules?.[index] || {};
        const roleIds = idList(rule.requiredRoleIds);
        return { level: index + 1, requiredRoleIds: roleIds.length ? roleIds : requiredRoleIds.slice(), quorum: Math.max(1, Number(rule.quorum) || 1) };
      }),
      approvers: (validation?.approvers || []).map(({ level, byUserId, roleId, at }) => ({ level: Math.max(1, Number(level) || 1), byUserId: String(byUserId || ''), roleId: roleId || null, at: Number(at) || 0 }))
    };
  }

  const serviceIdsOf = (agent) => idList([agent.serviceId, ...idList(agent.serviceIds)]);

  /** Rôles tenus par cette personne : ceux de sa fiche agent, et ceux de son service dont le nom ou les droits parlent d'approuver. */
  function listRoleIds(agents, roles, userId) {
    return idList(agents.filter((agent) => agent.metadata?.userId === userId).flatMap((agent) => [
      ...idList(agent.roleIds),
      ...roles.filter((role) => {
        if (role.serviceId && !serviceIdsOf(agent).includes(role.serviceId)) return false;
        const name = normalize(role.name);
        return idList(role.permissionHints).some((hint) => ['approver', 'workflow_approver', 'validator'].includes(normalize(hint))) || name.includes('approb') || name.includes('valid');
      }).map(({ id }) => id)
    ]));
  }

  // --- Mots de l'application -------------------------------------------------------------------------------------------

  // Les données gardent les codes. Un code inconnu s'affiche tel quel.
  const CODES = {
    taskStatus: { todo: 'À faire', in_progress: 'En cours', blocked: 'Bloquée', ready_for_review: 'À valider', done: 'Terminée', approved: 'Approuvée' },
    processStatus: { draft: 'Brouillon', review: 'En revue', published: 'Publié', active: 'Actif', paused: 'En pause', archived: 'Archivé' },
    templateStatus: { draft: 'Brouillon', published: 'Publié', archived: 'Archivé' },
    planStatus: { draft: 'Brouillon', ready: 'Prêt', active: 'Actif', archived: 'Archivé' },
    approval: { pending: 'En attente', approved: 'Approuvée', rejected: 'Refusée' },
    priority: { low: 'Basse', medium: 'Moyenne', high: 'Haute' },
    level: { low: 'Basse', medium: 'Moyenne', high: 'Haute', critical: 'Critique' },
    groupType: { metier: 'Métier', projet: 'Projet', transverse: 'Transverse' },
    stepType: { action: 'Action', validation: 'Validation', decision: 'Décision', notification: 'Notification', input: 'Entrée', output: 'Sortie' },
    flowType: { sequence: 'Suite', decision: 'Décision', parallel: 'En parallèle', exception: 'Exception' },
    actionStatus: { todo: 'À faire', in_progress: 'En cours', done: 'Terminée', blocked: 'Bloquée' },
    exerciseResult: { pending: 'En attente', ok: 'Réussi', partial: 'Partiel', ko: 'Échec' },
    permissionLevel: { read: 'Lecture', write: 'Écriture', validate: 'Validation', admin: 'Administration' },
    permissionStatus: { active: 'Active', suspended: 'Suspendue', review_due: 'À revoir', revoked: 'Retirée' },
    requestAction: { grant: 'Donner', update: 'Changer', revoke: 'Retirer' },
    requestStatus: { draft: 'Brouillon', submitted: 'Soumise', approved: 'Approuvée', rejected: 'Refusée', executed: 'Appliquée' },
    sensitivity: { normal: 'Normales', sensitive: 'Sensibles', critical: 'Critiques' },
    beneficiary: { agent: 'Agents', group: 'Groupes', role: 'Rôles', user: 'Membres' },
    environment: { production: 'Production', recette: 'Recette', test: 'Test' },
    // « Et si ? » : les deux durées sont en heures.
    wait: { 0: 'Rien du tout', 4: 'Une demi-journée', 24: '1 jour', 48: '2 jours', 168: '1 semaine', 240: '10 jours', 504: '3 semaines' },
    outage: { 2: '2 heures', 24: '1 jour', 72: '3 jours', 336: '2 semaines' },
    impact: { blocked: 'Bloquée', unknown: 'Délai inconnu', waiting: 'Peut attendre', covered: 'Solution prévue' }
  };
  const labelOf = (kind, code) => CODES[kind][code] || String(code || '');
  /** Choix d'une liste ; `value`, s'il est inconnu, y est ajouté pour ne pas être perdu. */
  function optionsOf(kind, value) {
    const list = Object.entries(CODES[kind]);
    return value && !CODES[kind][value] ? [...list, [value, String(value)]] : list;
  }

  // Journal : une action ancienne ou inconnue s'affiche sans « _ ».
  const ACTIONS = {
    create: 'Création', update: 'Modification', delete: 'Suppression', restore: 'Restauration', restore_fields: 'Champ rétabli',
    undo: 'Changement annulé', seed: 'Initialisation', seed_sample_org_model: 'Jeu d’exemple ajouté', model_import: 'Organisation importée',
    create_task_quick: 'Création rapide de tâche', task_update: 'Modification de tâche', task_assignment: 'Tâche attribuée', task_started: 'Tâche démarrée',
    checklist_completed: 'Liste cochée', task_approved: 'Tâche validée', task_status_move_kanban: 'Changement de statut',
    task_create_from_contingency: 'Tâche créée depuis un plan de contingence',
    create_template_from_process: 'Modèle créé depuis un processus', create_template_variant: 'Variante créée', instantiate_template: 'Processus créé depuis un modèle',
    template_publish: 'Modèle publié', template_archive: 'Modèle archivé', template_unarchive: 'Modèle réactivé',
    process_submit_review: 'Processus soumis en revue', process_approve_level: 'Niveau approuvé', process_reject: 'Processus refusé',
    link_to_root: 'Services reliés', unlink_from_root: 'Services déliés',
    agent_userid_migration: 'Agents reliés à leur compte', dedupe_default_job_titles: 'Doublons de postes supprimés',
    software_sync_version_registry: 'Version reprise de l’État du SI', software_version_create_inline: 'Version ajoutée',
    software_version_update_inline: 'Version modifiée', software_version_delete_inline: 'Version supprimée',
    permission_profile_create: 'Profil d’accès créé', permission_profile_delete: 'Profil d’accès supprimé',
    permission_assignment_create: 'Accès donné', permission_assignment_update: 'Accès modifié', permission_assignment_delete: 'Accès supprimé',
    permission_request_create: 'Demande d’accès créée', permission_request_delete: 'Demande d’accès supprimée',
    permission_request_submit: 'Demande d’accès soumise', permission_request_approve: 'Demande d’accès approuvée',
    permission_request_reject: 'Demande d’accès refusée', permission_request_execute: 'Demande d’accès appliquée',
    permission_review_kept: 'Accès conservé après revue', permission_review_revoked: 'Accès retiré après revue',
    contingency_activate: 'Plan déclenché', contingency_activation_start: 'Plan déclenché', contingency_close: 'Crise close', contingency_activation_close: 'Crise close',
    contingency_action_add: 'Action ajoutée', contingency_action_update: 'Action modifiée', contingency_action_delete: 'Action supprimée',
    contingency_exercise_add: 'Exercice ajouté', contingency_exercise_delete: 'Exercice supprimé', contingency_review_add: 'Revue ajoutée', contingency_review_delete: 'Revue supprimée',
    designer_add_step: 'Étape ajoutée', designer_duplicate_step: 'Étape dupliquée', designer_reorder_steps: 'Étape déplacée',
    designer_delete_step: 'Étape supprimée', designer_relink_flows: 'Étapes reliées dans l’ordre', designer_add_flow: 'Étapes reliées',
    designer_add_flow_drag: 'Étapes reliées', designer_add_yes_no_branch: 'Branche oui / non ajoutée', designer_update_flow: 'Liaison modifiée',
    designer_delete_flow: 'Liaison supprimée', designer_bulk_delete_flows: 'Liaisons supprimées', designer_bulk_apply_flow_type: 'Liaisons modifiées',
    designer_enable_custom_flow_mode: 'Liaisons libres', designer_switch_linear_flow_mode: 'Étapes reliées dans l’ordre'
  };
  const actionLabel = (action) => ACTIONS[action] || String(action || '').replace(/_/g, ' ');

  // --- Sortes d'éléments ------------------------------------------------------------------------------------------------

  const type = (store, label, plural, iconName, prefix, { feminine = false, name = 'name' } = {}) => ({ store, label, plural, icon: iconName, prefix, feminine, name });
  const TYPES = {
    community: type('workflowCommunities', 'Communauté', 'communautés', 'account_balance', 'community', { feminine: true }),
    service: type('workflowServices', 'Service', 'services', 'apartment', 'service'),
    group: type('workflowGroups', 'Groupe', 'groupes', 'groups', 'group'),
    agent: type('workflowAgents', 'Agent', 'agents', 'person', 'agent', { name: 'displayName' }),
    process: type('workflowProcesses', 'Processus', 'processus', 'schema', 'process', { name: 'title' }),
    step: type('workflowProcessSteps', 'Étape', 'étapes', 'radio_button_checked', 'step', { feminine: true, name: 'title' }),
    template: type('workflowProcessTemplates', 'Modèle', 'modèles', 'content_copy', 'template'),
    task: type('workflowTasks', 'Tâche', 'tâches', 'task_alt', 'task', { feminine: true, name: 'title' }),
    procedure: type('workflowProcedures', 'Procédure', 'procédures', 'article', 'procedure', { feminine: true, name: 'title' }),
    software: type('workflowSoftware', 'Logiciel', 'logiciels', 'computer', 'software'),
    jobTitle: type('workflowJobTitles', 'Poste', 'postes', 'work', 'job-title'),
    role: type('workflowRoles', 'Rôle', 'rôles', 'badge', 'role'),
    contingencyPlan: type('workflowContingencyPlans', 'Plan de contingence', 'plans de contingence', 'emergency_home', 'contingency-plan', { name: 'title' })
  };

  /**
   * Champs d'une fiche : `[clé, libellé, sorte, présence]`.
   * Sorte : long, text, words, date, number, bool, color, account, owner (agent, ou membre de NEXUS), `@type` ou `@type*` (un ou plusieurs éléments),
   * `=codes` (liste de valeurs), docs, tasks, themes, groups (éléments d'autres rubriques).
   * Présence : '+' attend sous « Ajouter » tant qu'il est vide ; '++' même rempli.
   */
  const LINKS = [['linkedGlobalTaskIds', 'Tâches hors projet', 'tasks', '+'], ['linkedThemeKeys', 'Thématiques', 'themes', '+'], ['linkedGroupKeys', 'Groupes communs', 'groups', '+']];
  const FIELDS = {
    community: [['description', 'Description', 'long'], ['managerAgentId', 'Responsable', '@agent'], ['color', 'Couleur', 'color'], ['order', 'Rang dans l’organigramme', 'number', '++']],
    service: [['description', 'Description', 'long'], ['communityId', 'Communauté', '@community'], ['managerAgentId', 'Responsable', '@agent'], ['relatedServiceIds', 'Services liés', '@service*'], ['tags', 'Mots-clés', 'words', '+']],
    group: [['description', 'Description', 'long'], ['serviceId', 'Service', '@service'], ['type', 'Type', '=groupType'], ['memberAgentIds', 'Membres', '@agent*']],
    agent: [
      ['titleRefId', 'Poste', '@jobTitle'], ['title', 'Intitulé libre', 'text', '+'], ['serviceId', 'Service principal', '@service'], ['managerAgentId', 'Responsable direct', '@agent'], ['roleIds', 'Rôles tenus dans les processus', '@role*'],
      ['email', 'E-mail', 'text'], ['phoneInternal', 'Poste interne', 'text'], ['phoneMobile', 'Téléphone portable', 'text', '+'], ['phoneFixed', 'Téléphone fixe', 'text', '+'],
      ['groupIds', 'Groupes', '@group*', '+'], ['serviceIds', 'Autres services', '@service*', '+'], ['communityIds', 'Communautés', '@community*', '+'], ['mission', 'Mission', 'long', '+'], ['skills', 'Compétences', 'words', '+'],
      ['softwareIds', 'Logiciels utilisés', '@software*', '+'], ['tools', 'Autres outils', 'words', '+'], ['handle', 'Identifiant', 'text', '++'], ['userId', 'Compte NEXUS', 'account'], ['canEditWorkflow', 'Peut modifier Workflow', 'bool']
    ],
    role: [['description', 'Description', 'long'], ['serviceId', 'Service', '@service'], ['requiredSkills', 'Compétences attendues', 'words'], ['permissionHints', 'Droits conseillés', 'words', '+']],
    jobTitle: [['category', 'Catégorie', 'text'], ['description', 'Description', 'long'], ['active', 'Proposé pour les agents', 'bool']],
    process: [
      ['description', 'Description', 'long'], ['ownerAgentId', 'Responsable', 'owner'], ['serviceId', 'Service', '@service'], ['criticality', 'Criticité', '=level'],
      ['communityId', 'Communauté', '@community', '+'], ['groupId', 'Groupe', '@group', '+'], ['inputs', 'Entrées', 'words', '+'], ['outputs', 'Sorties', 'words', '+'], ['tags', 'Mots-clés', 'words', '+']
    ],
    step: [
      ['stepType', 'Type', '=stepType'], ['roleId', 'Rôle attendu', '@role'], ['ownerAgentId', 'Agent, facultatif', 'owner'], ['estimatedDurationMinutes', 'Durée, en minutes', 'number'],
      ['waitHours', 'Peut attendre', '=wait'], ['fallbackProcedureId', 'Si le logiciel s’arrête', '@procedure'],
      ['description', 'Description', 'long', '+'], ['serviceId', 'Service', '@service', '+'], ['groupId', 'Groupe', '@group', '+'], ['linkedProcedureId', 'Procédure', '@procedure', '+'], ['linkedSoftwareIds', 'Logiciels', '@software*', '+'], ['linkedTaskId', 'Tâche', '@task', '+']
    ],
    template: [
      ['description', 'Description', 'long'], ['serviceId', 'Service', '@service'], ['ownerAgentId', 'Responsable', '@agent'], ['communityId', 'Communauté', '@community', '+'], ['groupId', 'Groupe', '@group', '+'],
      ['tags', 'Mots-clés', 'words', '+'], ['linkedDocumentIds', 'Documents', 'docs', '+']
    ],
    task: [
      ['status', 'Statut', '=taskStatus'], ['dueDate', 'Échéance', 'date'], ['assignedBy', 'Attribuée par', 'party'], ['assignee', 'Attribuée à', 'party'], ['priority', 'Priorité', '=priority'], ['approvalStatus', 'Validation', '=approval'],
      ['processId', 'Processus', '@process'], ['serviceId', 'Service', '@service'], ['description', 'Description', 'long'], ['groupId', 'Groupe', '@group', '+'], ['linkedProcedureId', 'Procédure', '@procedure', '+'],
      ['linkedSoftwareIds', 'Logiciels', '@software*', '+'], ['prerequisiteTaskIds', 'À faire avant', '@task*', '+'], ['linkedDocumentIds', 'Documents', 'docs', '+'], ...LINKS
    ],
    procedure: [
      ['summary', 'Résumé', 'long'], ['scope', 'Périmètre', 'text'], ['trigger', 'Déclencheur', 'text', '+'], ['steps', 'Étapes', 'words'], ['exceptions', 'Exceptions', 'words', '+'], ['risks', 'Risques', 'words', '+'],
      ['linkedSoftwareIds', 'Logiciels', '@software*', '+'], ['linkedTaskIds', 'Tâches', '@task*', '+'], ['linkedGlobalDocIds', 'Documents', 'docs', '+'], ...LINKS, ['attachments', 'Références', 'words', '+']
    ],
    software: [['description', 'Description', 'long'], ['category', 'Catégorie', 'text'], ['parentId', 'Fait partie de', '@software'], ['documentationLinks', 'Documentation', 'words', '+']],
    contingencyPlan: [
      ['description', 'Description', 'long'], ['criticality', 'Criticité', '=level'], ['ownerAgentId', 'Responsable', '@agent'], ['backupAgentId', 'Suppléant', '@agent'], ['serviceId', 'Service', '@service'], ['nextReviewDate', 'Prochaine revue', 'date'],
      ['triggerConditions', 'Quand le déclencher', 'long'], ['impacts', 'Impacts', 'long', '+'], ['code', 'Code', 'text', '+'], ['scope', 'Périmètre', 'text', '+'], ['readinessLevel', 'Préparation fixée à la main, en %', 'number', '+'],
      ['processId', 'Processus', '@process', '+'], ['softwareId', 'Logiciel', '@software', '+'], ['lastReviewDate', 'Dernière revue', 'date', '+'], ['lastTestDate', 'Dernier test', 'date', '+'], ['version', 'Version', 'number', '++'],
      ['linkedDocumentIds', 'Documents', 'docs', '+'], ['linkedTaskIds', 'Tâches', '@task*', '+']
    ]
  };
  const STATUS_CODES = { task: 'taskStatus', process: 'processStatus', template: 'templateStatus', contingencyPlan: 'planStatus' };
  const BLANK = {
    community: { color: '#002b6b', icon: 'account_balance' }, group: { type: 'metier' }, jobTitle: { category: 'metier', active: true }, agent: { canEditWorkflow: false },
    process: { status: 'draft', criticality: 'medium' }, step: { stepType: 'action' }, template: { status: 'draft', version: 1 }, task: { status: 'todo', priority: 'medium', approvalStatus: 'pending', checklist: [] },
    procedure: { version: 1, wikiBodyHtml: '' }, contingencyPlan: { status: 'draft', criticality: 'medium', version: 1 }
  };

  /** Type cité par une sorte de champ : `@agent*` -> agent. */
  const targetOf = (kind) => (kind === 'owner' ? 'agent' : kind.startsWith('@') ? kind.slice(1).replace('*', '') : '');
  /** Destinataire d'une tâche, « agent:… », « group:… », « service:… » ou « community:… » : `[type, identifiant]`, vide sinon. */
  const readParty = (value) => String(value || '').match(/^(agent|group|service|community):(.+)$/)?.slice(1) || [];
  const PARTY_FIELDS = ['assignee', 'assignedBy'];
  const isListKind = (kind) => kind.endsWith('*') || ['words', 'docs', 'tasks', 'themes', 'groups'].includes(kind);
  const isEmpty = (value) => value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length);
  const fieldOf = (kind, key) => (key === TYPES[kind].name ? [key, 'Nom', 'text'] : key === 'status' ? [key, 'Statut', `=${STATUS_CODES[kind]}`] : key === 'wikiBodyHtml' ? [key, 'Mode opératoire', 'html']
    : key === 'checklist' ? [key, 'Liste à cocher', 'checklist'] : FIELDS[kind].find(([name]) => name === key));

  // Tous les champs qui citent un autre élément : `[type, champ, type cité]`.
  const REFERENCES = [
    ...Object.entries(FIELDS).flatMap(([kind, fields]) => fields.filter(([, , sort]) => targetOf(sort)).map(([key, , sort]) => [kind, key, targetOf(sort)])),
    ['agent', 'communityId', 'community'], ['template', 'sourceProcessId', 'process'], ['template', 'parentTemplateId', 'template']
  ];
  // Fiches qui n'existent pas sans une autre : supprimées avec elle.
  const CHILDREN = {
    process: [['workflowProcessSteps', 'processId'], ['workflowFlows', 'processId']],
    step: [['workflowFlows', 'fromStepId'], ['workflowFlows', 'toStepId']],
    software: ['Profiles', 'Assignments', 'Requests', 'Reviews', 'Audit'].map((name) => [`workflowPermission${name}`, 'softwareId']),
    contingencyPlan: ['Actions', 'Activations', 'Exercises', 'Reviews', 'Audit'].map((name) => [`workflowContingency${name}`, 'planId'])
  };
  const ROWS = {
    communities: 'Communities', services: 'Services', groups: 'Groups', agents: 'Agents', roles: 'Roles', jobTitles: 'JobTitles', processes: 'Processes', steps: 'ProcessSteps', flows: 'Flows', templates: 'ProcessTemplates',
    procedures: 'Procedures', software: 'Software', permissionProfiles: 'PermissionProfiles', permissionAssignments: 'PermissionAssignments', permissionRequests: 'PermissionRequests', permissionReviews: 'PermissionReviews',
    contingencyPlans: 'ContingencyPlans', contingencyActions: 'ContingencyActions', contingencyActivations: 'ContingencyActivations', contingencyExercises: 'ContingencyExercises', contingencyReviews: 'ContingencyReviews',
    metrics: 'Metrics', audit: 'Audit', history: 'History'
  };
  const DEFAULT_JOB_TITLE_NAMES = ['Agent référent', 'Responsable de service', 'Coordinateur', 'Évaluateur social', 'Évaluateur médical', 'Infirmier coordinateur', 'Charge de parcours', 'Assistant administratif'];
  const ACCOUNTS_LINKED_KEY = 'taskmda_workflow_agent_userid_migrated_v1';
  const REVIEW_DAYS = 90;
  const DAY = 86400000;

  const toYmd = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const today = () => toYmd(new Date());
  const PROCEDURE_LINKS = /\[\[([^\]|<]+)(?:\|([^\]<]+))?\]\]/g; // `[[Nom]]` ou `[[Nom|Libellé]]` dans un mode opératoire
  const inDays = (days) => { const date = new Date(); date.setDate(date.getDate() + days); return toYmd(date); };
  const parseYmd = (day) => new Date(`${day}T00:00`);
  /** « Aujourd’hui », « Demain », « 24 déc. », ou avec l'année si ce n'est pas la même. */
  function formatDay(day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return ''; // une date reçue s'affiche telle quelle : rien d'autre qu'une date
    const near = { [today()]: 'Aujourd’hui', [inDays(1)]: 'Demain', [inDays(-1)]: 'Hier' }[day];
    return near || parseYmd(day).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...(day.slice(0, 4) === today().slice(0, 4) ? {} : { year: 'numeric' }) });
  }
  const daysSince = (timestamp) => Math.floor((Date.now() - Number(timestamp || 0)) / DAY);
  const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
  const isSame = (a, b) => JSON.stringify(a) === JSON.stringify(b) || (isEmpty(a) && isEmpty(b));
  const countOf = (count, singular, plural = `${singular}s`) => `${count} ${count > 1 ? plural : singular}`;
  const nameList = (names) => names.join(', ');

  /**
   * Socle dont un logiciel est un module, ou `null`. Un seul niveau, même quand deux postes ont rattaché des logiciels en même temps :
   * le module d'un module revient au premier socle, et deux logiciels qui se citent l'un l'autre se départagent par leur identifiant.
   */
  function baseOf(software, all) {
    const path = [software];
    for (let next; (next = all.find(({ id }) => id === path.at(-1).parentId));) {
      const start = path.findIndex(({ id }) => id === next.id);
      if (start < 0) path.push(next);
      else {
        path.push(path.slice(start).reduce((a, b) => (a.id < b.id ? a : b)));
        break;
      }
    }
    return path.at(-1).id === software.id ? null : path.at(-1);
  }
  /** Range chaque élément juste après son socle, s'il est dans la même liste ; `findBase(élément)` le renvoie. */
  const groupByBase = (items, findBase) => items.filter((item) => !items.includes(findBase(item))).flatMap((item) => [item, ...items.filter((other) => findBase(other) === item)]);

  /** Versions d'un logiciel, de la plus récente à la plus ancienne ; celles sans date viennent à la fin. */
  const newestFirst = (a, b) => (b.effectiveDate || '').localeCompare(a.effectiveDate || '') || Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0);
  /** Une tâche ouverte ferait réapparaître le logiciel dans l'État du SI. */
  const describeCitingTasks = (name, count) => `Suppression impossible : ${countOf(count, 'tâche ouverte cite', 'tâches ouvertes citent')} encore « ${name} ». Terminez-les ou changez leur logiciel.`;

  function createModule(opts) {
    const { data, uuid, getUserId } = opts;
    let people = { users: [], directoryUsers: [] };
    let isPrepared = false;
    const repaired = new Map();

    // --- Lecture ------------------------------------------------------------------------------------------------------

    /** Listes du Workflow, toujours à jour : écritures en cours comprises. */
    const rows = {};
    Object.entries(ROWS).forEach(([key, store]) => Object.defineProperty(rows, key, { enumerable: true, get: () => data.list(`workflow${store}`) }));
    ['softwareVersions', 'globalTasks', 'globalDocs', 'globalThemes', 'globalGroups'].forEach((key) => Object.defineProperty(rows, key, { get: () => data.list(key) }));
    ['users', 'directoryUsers'].forEach((key) => Object.defineProperty(rows, key, { get: () => people[key] }));
    // Responsables écrits autrefois avec le préfixe de la liste (« agent:… », « user:… »).
    Object.defineProperty(rows, 'tasks', { enumerable: true, get() {
      const list = data.list('workflowTasks');
      if (repaired.get('from') !== list) repaired.set('from', list).set('tasks', list.map(repairOwner));
      return repaired.get('tasks');
    } });

    function repairOwner(task) {
      const [, kind, id] = String(task.ownerAgentId || '').match(/^(agent|user):(.+)$/) || [];
      if (!kind) {
        if (task.assignee) {
          const [assigneeKind, assigneeId] = readParty(task.assignee);
          return assigneeKind === 'agent' && task.ownerAgentId !== assigneeId ? { ...task, ownerAgentId: assigneeId } : task;
        }
        return task.ownerAgentId ? { ...task, assignee: `agent:${task.ownerAgentId}` } : task;
      }
      const agent = kind === 'user' && rows.agents.find((row) => row.metadata?.userId === id);
      if (kind === 'user' && !agent) return task;
      const ownerAgentId = kind === 'agent' ? id : agent?.id || task.ownerAgentId;
      return { ...task, ownerAgentId, assignee: `agent:${ownerAgentId}` };
    }

    const KEYS = Object.fromEntries(Object.entries(TYPES).map(([kind, { store }]) => [kind, Object.keys(ROWS).find((key) => `workflow${ROWS[key]}` === store) || 'tasks']));
    const list = (kind) => rows[KEYS[kind]];
    const get = (kind, id) => (id && TYPES[kind] ? list(kind).find((row) => row.id === id) || null : null);
    const nameIn = (kind, row) => String(row?.[TYPES[kind].name] || (kind === 'template' ? row?.title : '') || '').trim();
    const nameOf = (kind, id) => { const row = get(kind, id); return row ? nameIn(kind, row) || 'Sans nom' : ''; };
    const partyName = (value) => {
      const [kind, id] = readParty(value);
      return kind ? `${TYPES[kind].label} · ${nameOf(kind, id) || 'Élément supprimé'}` : '';
    };
    const canEdit = () => data.canEdit();
    /** Gestionnaire de Workflow, ou responsable d'un service ou d'une communauté. */
    const isManager = () => canEdit() || [...rows.services, ...rows.communities].some(({ managerAgentId }) => isMe(managerAgentId));
    const isAdmin = () => opts.isAdmin();

    /** Membres de NEXUS connus de ce poste. */
    function listUsers() {
      const found = new Map();
      [...rows.users, ...rows.directoryUsers].forEach((user) => { if (user?.userId && !found.has(user.userId)) found.set(user.userId, String(user.name || user.displayName || user.userId)); });
      return [...found].sort((a, b) => a[1].localeCompare(b[1], 'fr'));
    }
    const userName = (userId) => rows.agents.find((agent) => agent.metadata?.userId === userId)?.displayName || listUsers().find(([id]) => id === userId)?.[1] || (userId === getUserId() ? opts.getUserName() : '');
    const myAgents = () => getWorkflowAgentsForIdentity(rows.agents, getUserId(), opts.getUserName());
    const isMe = (agentId) => Boolean(agentId) && myAgents().some((agent) => agent.id === agentId);
    const jobTitleOf = (agent) => nameOf('jobTitle', agent.titleRefId) || agent.title || '';
    const groupsOf = (agent) => rows.groups.filter((group) => idList(group.memberAgentIds).includes(agent.id) || idList(agent.groupIds).includes(group.id));

    /** Tâche attribuée à moi, à l'un de mes groupes ou à l'un de mes services. */
    function isMyTask(task) {
      const [kind, id] = readParty(task.assignee);
      if (kind === 'group') return myAgents().some((agent) => groupsOf(agent).some((group) => group.id === id));
      if (kind === 'service') return myAgents().some((agent) => serviceIdsOf(agent).includes(id));
      return kind === 'agent' && isMe(id);
    }

    /** Valeur d'un champ telle que la fiche la montre. */
    function read(kind, row, key) {
      if (kind !== 'agent') return row[key];
      if (key === 'userId') return row.metadata?.userId || '';
      if (key === 'canEditWorkflow') return canAgentEditWorkflow(row);
      if (key === 'serviceIds') return idList(row.serviceIds).filter((id) => id !== row.serviceId);
      return row[key];
    }

    // --- Temps, étapes et processus -----------------------------------------------------------------------------------

    const isOpen = (task) => !['done', 'approved'].includes(task.status);
    const isLate = (task) => Boolean(isOpen(task) && task.dueDate && task.dueDate < today());
    const stepsOf = (processId) => rows.steps.filter((step) => step.processId === processId).sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
    const flowsOf = (processId) => rows.flows.filter((flow) => flow.processId === processId);
    const partsOf = (store, planId) => rows[store].filter((row) => row.planId === planId);
    const actionsOf = (planId) => partsOf('contingencyActions', planId).sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
    const isAssigned = (step) => Boolean(step.ownerAgentId || step.roleId);
    const activationOf = (planId) => partsOf('contingencyActivations', planId).find((row) => row.status === 'active');
    const exercisesOf = (planId) => partsOf('contingencyExercises', planId).sort((a, b) => String(b.exerciseDate || '').localeCompare(String(a.exerciseDate || '')));
    const reviewsOf = (planId) => partsOf('contingencyReviews', planId).sort((a, b) => String(b.reviewDate || '').localeCompare(String(a.reviewDate || '')));

    /** Part des actions terminées, ou valeur fixée à la main. */
    function readinessOf(plan) {
      if (!isEmpty(plan.readinessLevel)) return Number(plan.readinessLevel);
      const actions = actionsOf(plan.id);
      return actions.length ? Math.round((actions.filter(({ status }) => status === 'done').length / actions.length) * 100) : 0;
    }

    /** Nom et anciens noms d'un logiciel, sauf ceux qu'une autre fiche a repris : même règle que l'État du SI. */
    function listSoftwareNames({ id, name, metadata }) {
      const taken = new Set(rows.software.filter((other) => other.id !== id).map((other) => normalize(other.name)));
      return new Set([normalize(name), ...idList(metadata?.aliases).map(normalize).filter((alias) => alias && !taken.has(alias))]);
    }
    function versionsOf(software) {
      const names = listSoftwareNames(software);
      return rows.softwareVersions.filter((entry) => names.has(normalize(entry.softwareName))).sort(newestFirst);
    }
    const currentVersionOf = (software) => versionsOf(software).find(({ environment, effectiveDate }) => environment === 'production' && (effectiveDate || '') <= today());
    /** Versions qui ne sont qu'à ces logiciels : un homonyme garde les siennes. */
    function ownVersionsOf(ids) {
      const kept = new Set(rows.software.filter(({ id }) => !ids.includes(id)).flatMap(versionsOf).map(({ softwareId }) => softwareId));
      return rows.software.filter(({ id }) => ids.includes(id)).flatMap(versionsOf).filter(({ softwareId }, index, all) => !kept.has(softwareId) && all.findIndex((entry) => entry.softwareId === softwareId) === index);
    }

    /** Règles de validation complètes, quelle que soit l'ancienneté de la fiche. */
    const validationOf = readValidation;
    const nextLevelOf = (validation) => Math.min(validation.requiredLevels, validation.level + 1);

    const myRoleIds = () => listRoleIds(rows.agents, rows.roles, getUserId());

    /** Mon accord est attendu, et je peux le donner. */
    function canApprove(process) {
      if (process.status !== 'review') return false;
      const validation = validationOf(process);
      const level = nextLevelOf(validation);
      if (validation.approvers.some((entry) => entry.level === level && entry.byUserId === getUserId())) return false;
      const { requiredRoleIds } = validation.levelRules[level - 1];
      if (isAdmin()) return true;
      const roleIds = myRoleIds();
      return requiredRoleIds.length ? roleIds.some((id) => requiredRoleIds.includes(id)) : roleIds.length > 0 || canEdit();
    }
    // Refuser reste possible à qui peut modifier Workflow, même sans le rôle demandé.
    const canReject = (process) => process.status === 'review' && (canApprove(process) || canEdit());

    function missingIn(process) {
      const steps = stepsOf(process.id);
      const free = steps.filter((step) => !isAssigned(step)).length;
      return [
        !process.ownerAgentId && 'responsable', !steps.length && 'étapes', steps.length > 1 && !flowsOf(process.id).length && 'liaisons',
        free && `${countOf(free, 'étape')} sans rôle ni agent`,
        process.status === 'review' && !validationOf(process).levelRules.some((rule) => rule.requiredRoleIds.length) && 'rôle qui approuve'
      ].filter(Boolean);
    }
    const hasProcedure = (software) => rows.procedures.some((procedure) => idList(procedure.linkedSoftwareIds).includes(software.id));
    /** Groupes d'un agent qui appartiennent à un service où il ne travaille pas. */
    const strayGroupsOf = (agent) => (agent.serviceId ? groupsOf(agent).filter((group) => group.serviceId && !serviceIdsOf(agent).includes(group.serviceId)) : []);

    // --- Liens entre éléments -----------------------------------------------------------------------------------------

    const FAMILIES = { structure: 'Structure', transverse: 'Transverses', applicative: 'Applicatives' };
    const familyOf = (key, target) => (['software', 'procedure'].includes(target) ? 'applicative'
      : ['relatedServiceIds', 'serviceIds', 'communityIds', 'prerequisiteTaskIds', 'linkedTaskIds', 'linkedTaskId'].includes(key) ? 'transverse' : 'structure');

    /** Tous les liens, tirés des champs des fiches : `{ kind, id, key, label, target, to, family }`. */
    function relations() {
      const found = [];
      Object.entries(FIELDS).forEach(([kind, fields]) => fields.forEach(([key, label, sort]) => {
        if (sort === 'party') {
          list(kind).forEach((row) => {
            const [target, to] = readParty(row[key]);
            if (get(target, to)) found.push({ kind, id: row.id, key, label, target, to, family: 'structure' });
          });
          return;
        }
        const target = targetOf(sort);
        // Un groupe liste déjà ses membres.
        if (!target || (kind === 'agent' && key === 'groupIds')) return;
        const known = new Set(list(target).map(({ id }) => id));
        list(kind).forEach((row) => idList(read(kind, row, key)).forEach((to) => { if (known.has(to)) found.push({ kind, id: row.id, key, label, target, to, family: familyOf(key, target) }); }));
      }));
      rows.processes.forEach((process) => idList(validationOf(process).levelRules.flatMap((rule) => rule.requiredRoleIds))
        .forEach((to) => { if (get('role', to)) found.push({ kind: 'process', id: process.id, key: 'validation', label: 'Approuve le processus', target: 'role', to, family: 'structure' }); }));
      return found;
    }
    const citedBy = (kind, id) => relations().filter((link) => link.target === kind && link.to === id);

    // --- Écriture -----------------------------------------------------------------------------------------------------

    const run = (work, message, extra = {}, options) => data.run(work, options).then((result) => (result.ok ? { ...result, message, ...extra } : result));
    const refuse = (message) => { opts.notify(message); return Promise.resolve({ ok: false, message }); };
    const newId = (prefix) => `wf-${prefix}-${uuid()}`;

    const log = (tx, action, entityType, entityId, payload = null) => tx.put('workflowAudit', { id: newId('audit'), action, entityType, entityId, payload, byUserId: getUserId(), createdAt: Date.now() });
    function trace(tx, action, kind, before, after, changedKeys = [], reason = '') {
      tx.put('workflowHistory', {
        id: newId('history'), action, entityType: kind, entityId: (after || before).id, reason, changedKeys, byUserId: String(getUserId() || 'system'), createdAt: Date.now(),
        beforeEntity: clone(before || null), afterEntity: clone(after || null)
      });
    }

    /** Fiche à jour dans le geste en cours : un responsable abîmé y est déjà réparé. */
    const current = (tx, kind, id) => { const row = tx.get(TYPES[kind].store, id); return row && kind === 'task' ? repairOwner(row) : row; };
    const withVersion = (row, reason) => ({
      version: Number(row.version || 1) + 1,
      metadata: { ...row.metadata, versionHistory: [...(row.metadata?.versionHistory || []).slice(-20), { version: Number(row.version || 1) + 1, updatedAt: Date.now(), byUserId: getUserId(), ...(reason ? { reason } : {}) }] }
    });

    function freeHandle(name, id = '') {
      const base = normalize(name).replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '').slice(0, 28) || 'agent';
      const used = new Set(rows.agents.filter((agent) => agent.id !== id).map(({ handle }) => String(handle || '').trim()));
      let [handle, suffix] = [base, 2];
      while (used.has(handle)) { handle = `${base}.${suffix}`; suffix += 1; }
      return handle;
    }

    /** Un responsable choisi parmi les membres reçoit une fiche agent, sans aucun droit. */
    function agentFor(tx, value, { serviceId, groupId } = {}) {
      const [, userId] = String(value || '').match(/^user:(.+)$/) || [];
      if (!userId) return value || null;
      const known = rows.agents.find((agent) => agent.metadata?.userId === userId);
      if (known) return known.id;
      const name = userName(userId) || userId;
      const home = serviceId || get('group', groupId)?.serviceId || null;
      const communityId = get('service', home)?.communityId || null;
      const agent = tx.put('workflowAgents', {
        id: newId('agent'), displayName: name, handle: freeHandle(name), title: 'Agent', serviceId: home, serviceIds: idList(home), communityId, communityIds: idList(communityId), groupIds: [], managerAgentId: null, mission: '',
        skills: [], tools: [], metadata: { userId, source: 'member_link' }, canEditWorkflow: false, createdAt: Date.now()
      });
      log(tx, 'create', 'agent', agent.id);
      return agent.id;
    }

    /** Ce qu'un changement entraîne dans la même fiche. `next` est complété sur place. */
    const RULES = {
      community(next) { next.order = Number(next.order) || 1; },
      service(next) { next.relatedServiceIds = idList(next.relatedServiceIds).filter((id) => id !== next.id); },
      agent(next, before, changes) {
        if ('titleRefId' in changes && next.titleRefId) next.title = nameOf('jobTitle', next.titleRefId) || next.title;
        if ('title' in changes && !('titleRefId' in changes)) next.titleRefId = null;
        next.title = String(next.title || '').trim() || 'Agent';
        if ('email' in changes) next.email = String(next.email || '').toLowerCase();
        next.serviceIds = idList([next.serviceId, ...idList(next.serviceIds).filter((id) => !('serviceId' in changes) || id !== before?.serviceId)]);
        const communityOf = (serviceId) => get('service', serviceId)?.communityId;
        if ('serviceId' in changes) next.communityIds = idList([communityOf(next.serviceId), ...idList(next.communityIds).filter((id) => id !== communityOf(before?.serviceId))]);
        if ('serviceId' in changes || 'communityIds' in changes) next.communityId = idList(next.communityIds)[0] || null;
        if ('userId' in changes) { next.metadata = { ...next.metadata, userId: changes.userId || '' }; delete next.userId; }
        next.handle = String(next.handle || '').trim() || freeHandle(next.displayName, next.id);
      },
      template(next, before) { if (before) Object.assign(next, withVersion(before)); },
      // Une revue repart de zéro : les accords d'une version précédente ne valent plus.
      process(next, before, changes) { if (changes.status === 'review' && before?.status !== 'review') next.validation = { ...validationOf(next), level: 0, approvers: [] }; },
      task(next, before, changes) {
        // Le responsable suit l'attribution : l'agent choisi, ou personne pour une unité.
        if ('assignee' in changes) {
          const [kind, id] = readParty(next.assignee);
          next.ownerAgentId = kind === 'agent' ? id : null;
        } else if ('ownerAgentId' in changes) next.assignee = next.ownerAgentId ? `agent:${next.ownerAgentId}` : '';
        next.prerequisiteTaskIds = idList(next.prerequisiteTaskIds).filter((id) => id !== next.id);
        if (changes.approvalStatus === 'approved') next.status = 'approved';
        else if (changes.approvalStatus && next.status === 'approved') next.status = 'done';
        if (next.status === 'approved') next.approvalStatus = 'approved';
        else if (next.approvalStatus === 'approved') next.approvalStatus = 'pending';
        if (next.approvalStatus !== 'approved') Object.assign(next, { approvedAt: null, approvedByUserId: null });
        else if (before?.approvalStatus !== 'approved') Object.assign(next, { approvedAt: Date.now(), approvedByUserId: getUserId() });
      },
      procedure(next, before) { if (before) Object.assign(next, withVersion(before)); },
      software(next, before) {
        const name = normalize(next.name);
        const aliases = [...idList(before?.metadata?.aliases), before?.name || ''].filter((alias) => normalize(alias) && normalize(alias) !== name);
        next.metadata = { ...next.metadata, aliases: [...new Map(aliases.map((alias) => [normalize(alias), alias])).values()] };
      },
      step(next) { next.estimatedDurationMinutes = Math.max(0, Number(next.estimatedDurationMinutes) || 0); },
      contingencyPlan(next) {
        next.readinessLevel = isEmpty(next.readinessLevel) ? null : Math.min(100, Math.max(0, Number(next.readinessLevel) || 0));
        next.version = Math.max(1, Number(next.version) || 1);
      }
    };

    /** Garde les deux côtés d'un lien réciproque. */
    function mirror(tx, store, key, id, before, after) {
      const [old, next] = [idList(before), idList(after)];
      const edit = (otherId, change) => { const row = tx.get(store, otherId); if (row) tx.put(store, { ...row, [key]: change(idList(row[key])) }); };
      next.filter((otherId) => !old.includes(otherId)).forEach((otherId) => edit(otherId, (ids) => idList([...ids, id])));
      old.filter((otherId) => !next.includes(otherId)).forEach((otherId) => edit(otherId, (ids) => ids.filter((item) => item !== id)));
    }

    /** Ce qu'un changement entraîne dans les autres fiches ; `after` nul à la suppression. */
    function syncOthers(tx, kind, before, after) {
      const { id } = after || before;
      const both = (key, store, otherKey) => mirror(tx, store, otherKey, id, before?.[key], after?.[key]);
      if (kind === 'service') both('relatedServiceIds', 'workflowServices', 'relatedServiceIds');
      if (kind === 'group') both('memberAgentIds', 'workflowAgents', 'groupIds');
      if (kind === 'agent') both('groupIds', 'workflowGroups', 'memberAgentIds');
      // Les versions suivent le nouveau nom : l'ancien peut servir à un autre logiciel.
      if (kind === 'software' && before && after && before.name !== after.name) ownVersionsOf([id]).forEach((entry) => tx.put('softwareVersions', { ...entry, softwareName: after.name }));
    }

    const changedKeys = (before, after) => [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .filter((key) => !['updatedAt', 'fieldTimes', 'version', 'metadata'].includes(key) && !isSame(before[key], after[key]));

    /** Change des champs d'une fiche, avec tout ce que cela entraîne. Renvoie la fiche, ou `null` si rien ne change. */
    function edit(tx, kind, id, changes, { action = 'update', payload } = {}) {
      const before = current(tx, kind, id);
      if (!before) return null;
      const asked = Object.fromEntries(Object.entries(changes).filter(([key, value]) => !isSame(read(kind, before, key), value)));
      if (!Object.keys(asked).length) return null;
      if ('ownerAgentId' in asked) asked.ownerAgentId = agentFor(tx, asked.ownerAgentId, before);
      const next = { ...before, ...asked };
      RULES[kind]?.(next, before, asked);
      const saved = tx.put(TYPES[kind].store, next);
      syncOthers(tx, kind, before, saved);
      const keys = idList([...changedKeys(before, saved), ...('version' in asked ? ['version'] : []), ...('userId' in asked ? ['userId'] : [])]);
      trace(tx, action, kind, before, saved, keys);
      log(tx, action, kind, id, payload || { fields: keys });
      return saved;
    }

    const statusOf = (kind, code) => labelOf(STATUS_CODES[kind], code);
    const titled = (kind, id, text) => `« ${nameOf(kind, id) || TYPES[kind].label} » : ${text}`;

    function change(kind, id, changes, message = '') {
      const agents = kind === 'jobTitle' && changes.active === false ? rows.agents.filter((agent) => agent.titleRefId === id).length : 0;
      if (agents) return refuse(`Ce poste est encore attribué à ${countOf(agents, 'agent')}.`);
      const [key] = Object.keys(changes);
      const isAssignment = kind === 'task' && PARTY_FIELDS.includes(key);
      if (isAssignment && changes[key] && !get(...readParty(changes[key]))) return refuse('Choisissez un agent, un groupe, un service ou une communauté qui existe encore.');
      const text = message || (key === 'status' ? titled(kind, id, statusOf(kind, changes.status)) : `${fieldOf(kind, key)?.[1] || 'Fiche'} : modification enregistrée`);
      return run((tx) => { edit(tx, kind, id, changes, isAssignment ? { action: 'task_assignment' } : {}); }, text);
    }

    /** Même changement pour plusieurs fiches, en une seule annulation. */
    const changeMany = (kind, ids, changes, message) => run((tx) => ids.forEach((id) => edit(tx, kind, id, changes)), message);

    function build(tx, kind, values, { action = 'create', payload = null } = {}) {
      const row = { ...clone(BLANK[kind] || {}), ...Object.fromEntries(FIELDS[kind].filter(([key, , sort]) => isListKind(sort) && key !== 'userId').map(([key]) => [key, []])), ...values, id: newId(TYPES[kind].prefix), createdAt: Date.now() };
      if ('ownerAgentId' in values) row.ownerAgentId = agentFor(tx, values.ownerAgentId, values);
      RULES[kind]?.(row, null, values);
      if (kind === 'process') row.validation = validationOf(values);
      const saved = tx.put(TYPES[kind].store, row);
      syncOthers(tx, kind, null, saved);
      trace(tx, 'create', kind, null, saved);
      log(tx, action, kind, saved.id, payload);
      return saved;
    }

    function create(kind, values, message = '') {
      if (!String(values[TYPES[kind].name] || '').trim()) return refuse('Donnez un nom.');
      const extra = {};
      return run((tx) => { extra.id = build(tx, kind, values).id; }, message || `${TYPES[kind].label} créé${TYPES[kind].feminine ? 'e' : ''}`).then((result) => (result.ok ? { ...result, ...extra } : result));
    }

    // --- Suppression --------------------------------------------------------------------------------------------------

    /** Ce qui empêche la suppression, ou ce qu'elle emporte : `{ blocked, notes }`. `openTasks` : tâches ouvertes qui citent un logiciel. */
    function describeRemoval(kind, ids, openTasks = []) {
      const inside = kind === 'process' ? rows.steps.filter((step) => ids.includes(step.processId)).map(({ id }) => id) : ids;
      const links = ids.flatMap((id) => citedBy(kind, id)).filter((link) => !ids.includes(link.id) && !inside.includes(link.id));
      const others = new Set(links.map((link) => link.id)).size;
      if (kind === 'jobTitle' && others) return { blocked: `Suppression impossible : ce poste est encore attribué à ${countOf(others, 'agent')}.`, notes: [] };
      const [cited] = kind === 'software' ? rows.software.filter(({ id }) => ids.includes(id)).map((software) => [software.name, openTasks.filter(({ softwareName }) => listSoftwareNames(software).has(normalize(softwareName))).length]).filter(([, count]) => count) : [];
      if (cited) return { blocked: describeCitingTasks(...cited), notes: [] };
      const modules = kind === 'software' ? rows.software.filter((software) => ids.includes(baseOf(software, rows.software)?.id) && !ids.includes(software.id)).map(({ name }) => name).sort((a, b) => a.localeCompare(b, 'fr')) : [];
      if (modules.length) return { blocked: `Suppression impossible : il reste ${countOf(modules.length, 'module')} à détacher ou à supprimer d’abord (${nameList(modules)}).`, notes: [] };
      const versions = kind === 'software' ? ownVersionsOf(ids).length : 0;
      const parts = (CHILDREN[kind] || []).filter(([store]) => !store.endsWith('Audit') && kind !== 'step').some(([store, key]) => data.list(store).some((row) => ids.includes(row[key])));
      return { blocked: '', notes: [
        kind === 'process' && parts && 'Ses étapes et ses liaisons seront supprimées aussi.',
        kind === 'contingencyPlan' && parts && 'Ses actions, exercices et revues seront supprimés aussi.',
        kind === 'software' && parts && 'Ses profils, accès et demandes seront supprimés aussi.',
        versions && `${versions > 1 ? `Ses ${versions} versions seront supprimées` : 'Sa version sera supprimée'} aussi, dans Workflow et dans l’État du SI.`,
        others && `${countOf(others, 'autre fiche', 'autres fiches')} ${others > 1 ? 'restent' : 'reste'}, sans ce lien.`
      ].filter(Boolean) };
    }

    function erase(tx, kind, id) {
      const row = current(tx, kind, id);
      if (!row) return;
      (CHILDREN[kind] || []).forEach(([store, key]) => data.list(store).filter((child) => child[key] === id).forEach((child) => {
        if (store === 'workflowProcessSteps') erase(tx, 'step', child.id);
        else tx.remove(store, child.id);
      }));
      syncOthers(tx, kind, row, null);
      REFERENCES.filter(([, , target]) => target === kind).forEach(([owner, key]) => {
        const { store } = TYPES[owner];
        data.list(store).filter((other) => other.id !== id && idList(other[key]).includes(id))
          .forEach((other) => tx.put(store, { ...other, [key]: Array.isArray(other[key]) ? other[key].filter((item) => item !== id) : key === 'parentId' ? row.parentId || null : null }));
      });
      rows.tasks.filter((task) => PARTY_FIELDS.some((key) => task[key] === `${kind}:${id}`)).forEach((task) => {
        const changes = Object.fromEntries(PARTY_FIELDS.filter((key) => task[key] === `${kind}:${id}`).map((key) => [key, '']));
        tx.put('workflowTasks', { ...task, ...changes, ...('assignee' in changes && { ownerAgentId: null }) });
      });
      if (kind === 'agent') rows.contingencyActions.filter((action) => action.ownerAgentId === id).forEach((action) => tx.put('workflowContingencyActions', { ...action, ownerAgentId: null }));
      if (kind === 'role') rows.processes.filter((process) => JSON.stringify(process.validation || {}).includes(id)).forEach((process) => {
        const validation = validationOf(process);
        const without = (ids) => ids.filter((item) => item !== id);
        tx.put('workflowProcesses', { ...process, validation: { ...validation, requiredRoleIds: without(validation.requiredRoleIds), levelRules: validation.levelRules.map((rule) => ({ ...rule, requiredRoleIds: without(rule.requiredRoleIds) })) } });
      });
      tx.remove(TYPES[kind].store, id);
      trace(tx, 'delete', kind, row, null);
      log(tx, 'delete', kind, id, { name: nameIn(kind, row) });
    }

    function remove(kind, ids) {
      const { blocked } = describeRemoval(kind, ids);
      if (blocked) return refuse(blocked);
      const versions = kind === 'software' ? ownVersionsOf(ids) : [];
      return run((tx) => {
        versions.forEach(({ softwareId }) => tx.remove('softwareVersions', softwareId));
        ids.forEach((id) => erase(tx, kind, id));
      }, ids.length > 1 ? `${countOf(ids.length, 'élément supprimé', 'éléments supprimés')}` : `Supprimé : ${nameOf(kind, ids[0])}`);
    }

    // --- Historique d'une fiche ---------------------------------------------------------------------------------------

    /** Changements d'une fiche, du plus récent au plus ancien : `{ id, at, by, action, changes: [{ key, label, before, after }] }`. */
    function historyOf(kind, id) {
      return rows.history.filter((entry) => entry.entityType === kind && entry.entityId === id).sort((a, b) => Number(b.createdAt) - Number(a.createdAt)).map((entry) => {
        const [before, after] = [entry.beforeEntity, entry.afterEntity];
        const keys = before && after ? (entry.changedKeys?.length ? entry.changedKeys : changedKeys(before, after)) : [];
        return {
          id: entry.id, at: Number(entry.createdAt), by: entry.byUserId, action: entry.action,
          changes: keys.map((key) => ({ key, label: fieldOf(kind, key)?.[1], sort: fieldOf(kind, key)?.[2], before: read(kind, before, key), after: read(kind, after, key) })).filter(({ label, before: old, after: next }) => label && !isSame(old, next))
        };
      }).filter((entry) => entry.changes.length || entry.action !== 'update');
    }

    /** Un champ retrouve une ancienne valeur, avec les mêmes règles qu'une saisie. Le droit de modifier ne se rétablit pas. */
    const restoreField = (kind, id, key, value) => run((tx) => { edit(tx, kind, id, { [key]: clone(value) ?? (isListKind(fieldOf(kind, key)[2]) ? [] : null) }, { action: 'restore_fields', payload: { fields: [key] } }); }, `${fieldOf(kind, key)[1]} : ancienne valeur rétablie`);

    // --- Schéma d'un processus ----------------------------------------------------------------------------------------

    const addFlow = (tx, processId, fromStepId, toStepId, values = {}) => tx.put('workflowFlows', { id: newId('flow'), processId, fromStepId, toStepId, flowType: 'sequence', condition: '', label: '', metadata: {}, createdAt: Date.now(), ...values });
    const branchType = (step) => (step?.stepType === 'decision' ? 'decision' : 'sequence');

    /** Nouvelle étape après `afterId` (ou à la fin), déjà reliée : elle prend la suite de l'étape précédente. */
    function addStep(processId, stepType, afterId = '') {
      const process = get('process', processId);
      const steps = stepsOf(processId);
      const previous = steps.find((step) => step.id === afterId) || steps.at(-1);
      const extra = {};
      return run((tx) => {
        const order = previous ? Number(previous.order || 0) + 1 : 1;
        steps.filter((step) => Number(step.order || 0) >= order && step !== previous).forEach((step) => tx.put('workflowProcessSteps', { ...step, order: Number(step.order) + 1 }));
        const step = build(tx, 'step', {
          processId, title: labelOf('stepType', stepType), stepType, order, serviceId: process.serviceId || null, groupId: process.groupId || null, ownerAgentId: process.ownerAgentId || null, estimatedDurationMinutes: 15
        }, { action: 'designer_add_step' });
        extra.id = step.id;
        if (!previous) return;
        const out = flowsOf(processId).filter((flow) => flow.fromStepId === previous.id);
        if (out.length === 1 && previous.stepType !== 'decision') tx.put('workflowFlows', { ...out[0], fromStepId: step.id });
        addFlow(tx, processId, previous.id, step.id, { flowType: branchType(previous) });
      }, 'Étape ajoutée', extra);
    }

    function linkSteps(fromStepId, toStepId) {
      const step = get('step', fromStepId);
      if (fromStepId === toStepId) return refuse('Choisissez une autre étape.');
      if (flowsOf(step.processId).some((flow) => flow.fromStepId === fromStepId && flow.toStepId === toStepId)) return refuse('Ces deux étapes sont déjà reliées.');
      const extra = {};
      return run((tx) => {
        extra.id = addFlow(tx, step.processId, fromStepId, toStepId, { flowType: branchType(step) }).id;
        log(tx, 'designer_add_flow', 'process', step.processId, { flowId: extra.id });
      }, 'Étapes reliées', extra);
    }

    const changeFlow = (flowId, changes) => run((tx) => {
      const flow = tx.get('workflowFlows', flowId);
      if (Object.entries(changes).every(([key, value]) => isSame(flow[key], value))) return;
      tx.put('workflowFlows', { ...flow, ...changes });
      log(tx, 'designer_update_flow', 'process', flow.processId, { flowId });
    }, 'Liaison modifiée');
    const removeFlow = (flowId) => run((tx) => {
      const { processId } = tx.get('workflowFlows', flowId);
      tx.remove('workflowFlows', flowId);
      log(tx, 'designer_delete_flow', 'process', processId, { flowId });
    }, 'Liaison supprimée');

    /** Relie toutes les étapes dans l'ordre, ou retire toutes les liaisons. */
    const relink = (processId, isLinear) => run((tx) => {
      flowsOf(processId).forEach((flow) => tx.remove('workflowFlows', flow.id));
      if (isLinear) stepsOf(processId).forEach((step, index, steps) => { if (index) addFlow(tx, processId, steps[index - 1].id, step.id); });
      log(tx, isLinear ? 'designer_relink_flows' : 'designer_bulk_delete_flows', 'process', processId);
    }, isLinear ? 'Étapes reliées dans l’ordre' : 'Liaisons retirées');

    function moveStep(stepId, offset) {
      const { processId } = get('step', stepId);
      const steps = stepsOf(processId);
      const index = steps.findIndex((step) => step.id === stepId);
      if (!steps[index + offset]) return refuse(offset < 0 ? 'C’est déjà la première étape.' : 'C’est déjà la dernière étape.');
      const [step] = steps.splice(index, 1);
      steps.splice(index + offset, 0, step);
      return run((tx) => {
        steps.forEach((item, position) => { if (Number(item.order) !== position + 1) tx.put('workflowProcessSteps', { ...item, order: position + 1 }); });
        log(tx, 'designer_reorder_steps', 'process', processId, { stepId });
      }, 'Étape déplacée');
    }

    const lastOrder = (processId) => Math.max(0, ...stepsOf(processId).map((step) => Number(step.order) || 0));
    function duplicateStep(stepId) {
      const { id, createdAt, updatedAt, fieldTimes, ...values } = get('step', stepId);
      const extra = {};
      return run((tx) => { extra.id = build(tx, 'step', { ...clone(values), title: `${values.title}, copie`, order: lastOrder(values.processId) + 1 }, { action: 'designer_duplicate_step' }).id; }, 'Étape dupliquée', extra);
    }

    const addBranches = (stepId) => run((tx) => {
      const step = tx.get('workflowProcessSteps', stepId);
      const order = lastOrder(step.processId);
      tx.put('workflowProcessSteps', { ...step, stepType: 'decision' });
      ['oui', 'non'].forEach((answer, index) => {
        const { id } = build(tx, 'step', { processId: step.processId, title: `Si ${answer}`, order: order + 1 + index, serviceId: step.serviceId, groupId: step.groupId, ownerAgentId: step.ownerAgentId, estimatedDurationMinutes: 15 }, { action: 'designer_add_step' });
        addFlow(tx, step.processId, stepId, id, { flowType: 'decision', condition: answer, label: answer === 'oui' ? 'Oui' : 'Non' });
      });
      log(tx, 'designer_add_yes_no_branch', 'process', step.processId, { stepId });
    }, 'Branche oui / non ajoutée');

    // --- Validation d'un processus ------------------------------------------------------------------------------------

    /** `modify(validation)` modifie les règles sur place. Pendant une revue, les accords déjà donnés l'étaient selon les anciennes : elle repart de zéro. */
    const changeRules = (processId, modify, message = 'Règles de validation modifiées') => run((tx) => {
      const process = get('process', processId);
      const validation = validationOf(process);
      modify(validation);
      validation.requiredLevels = validation.levelRules.length;
      validation.requiredRoleIds = [];
      validation.levelRules = validation.levelRules.map((rule, index) => ({ ...rule, level: index + 1 }));
      const isInReview = process.status === 'review';
      validation.approvers = isInReview ? [] : validation.approvers.filter((entry) => entry.level <= validation.requiredLevels);
      validation.level = isInReview ? 0 : Math.min(validation.level, validation.requiredLevels);
      edit(tx, 'process', processId, { validation });
    }, message);

    const moveProcess = (processId, changes, action, message, options) => run((tx) => { edit(tx, 'process', processId, changes, { action, payload: { status: changes.status } }); }, message, {}, options);

    const submitProcess = (id) => moveProcess(id, { status: 'review' }, 'process_submit_review', titled('process', id, 'soumis en revue'));

    function approveProcess(id) {
      const process = get('process', id);
      if (!canApprove(process)) return refuse('Votre accord n’est pas attendu à ce niveau.');
      const validation = validationOf(process);
      const level = nextLevelOf(validation);
      const { requiredRoleIds, quorum } = validation.levelRules[level - 1];
      const roleIds = myRoleIds();
      validation.approvers.push({ level, byUserId: getUserId(), roleId: roleIds.find((roleId) => requiredRoleIds.includes(roleId)) || roleIds[0] || null, at: Date.now() });
      if (validation.approvers.filter((entry) => entry.level === level).length >= quorum) validation.level = level;
      const isDone = validation.level >= validation.requiredLevels;
      // Un approbateur n'a pas toujours le droit de modifier Workflow : son accord suffit ici.
      return moveProcess(id, { status: isDone ? 'published' : 'review', validation }, 'process_approve_level', titled('process', id, isDone ? 'publié' : `votre accord est donné au niveau ${level}`), { system: true });
    }

    function rejectProcess(id) {
      const process = get('process', id);
      if (!canReject(process)) return refuse('Votre accord n’est pas attendu à ce niveau.');
      return moveProcess(id, { status: 'draft', validation: { ...validationOf(process), level: 0, approvers: [] } }, 'process_reject', titled('process', id, 'refusé, il redevient un brouillon'), { system: true });
    }

    // --- Modèles ------------------------------------------------------------------------------------------------------

    const TEMPLATE_MOVES = { published: 'template_publish', archived: 'template_archive', draft: 'template_unarchive' };
    const setTemplateStatus = (id, status) => run((tx) => { edit(tx, 'template', id, { status }, { action: TEMPLATE_MOVES[status], payload: { status } }); }, titled('template', id, labelOf('templateStatus', status)));

    /** Copie des étapes et liaisons d'un processus, où les liaisons citent le rang des étapes. */
    function planOf(process) {
      const steps = stepsOf(process.id);
      const orderOf = (stepId) => steps.findIndex((step) => step.id === stepId) + 1;
      return {
        sourceProcessId: process.id, validation: { ...validationOf(process), level: 0, approvers: [] },
        templateSteps: steps.map((step, index) => ({
          title: step.title || '', stepType: step.stepType || 'action', description: step.description || '', roleId: step.roleId || null, linkedProcedureId: step.linkedProcedureId || null,
          waitHours: step.waitHours || '', fallbackProcedureId: step.fallbackProcedureId || null, linkedSoftwareIds: idList(step.linkedSoftwareIds), estimatedDurationMinutes: Number(step.estimatedDurationMinutes) || 0, order: index + 1
        })),
        templateFlows: flowsOf(process.id).map((flow) => ({ fromStepOrder: orderOf(flow.fromStepId), toStepOrder: orderOf(flow.toStepId), flowType: flow.flowType || 'sequence', condition: flow.condition || '', label: flow.label || '' }))
      };
    }
    const firstVersion = (reason) => ({ versionHistory: [{ version: 1, updatedAt: Date.now(), byUserId: getUserId(), ...(reason ? { reason } : {}) }] });

    /** `values` : ce que la fiche a déjà rempli, prioritaire sur le processus. */
    function createTemplate(processId, values = {}) {
      const process = get('process', processId);
      const kept = Object.fromEntries(['description', 'communityId', 'serviceId', 'groupId', 'ownerAgentId', 'tags'].map((key) => [key, isEmpty(values[key]) ? clone(process[key]) || (key === 'tags' ? [] : null) : values[key]]));
      const extra = {};
      return run((tx) => { extra.id = build(tx, 'template', { name: `Modèle ${process.title}`, ...values, ...kept, ...planOf(process), metadata: firstVersion() }, { action: 'create_template_from_process', payload: { processId } }).id; }, 'Modèle créé', extra);
    }

    function createVariant(templateId, name) {
      const { id, createdAt, updatedAt, fieldTimes, ...template } = clone(get('template', templateId));
      const parentTemplateId = template.parentTemplateId || id;
      const extra = {};
      return run((tx) => {
        extra.id = build(tx, 'template', { ...template, name, status: 'draft', version: 1, parentTemplateId, metadata: { ...template.metadata, sourceTemplateId: id, ...firstVersion('variant_create') } },
          { action: 'create_template_variant', payload: { sourceTemplateId: id } }).id;
      }, 'Variante créée', extra);
    }

    function createFromTemplate(templateId, title) {
      const template = get('template', templateId);
      const extra = {};
      return run((tx) => {
        const shared = { serviceId: template.serviceId || null, groupId: template.groupId || null, ownerAgentId: template.ownerAgentId || null };
        const process = build(tx, 'process', { title, description: template.description || '', communityId: template.communityId || null, ...shared, tags: idList(template.tags), validation: { ...validationOf(template), level: 0, approvers: [] }, metadata: { templateId } },
          { action: 'instantiate_template', payload: { templateId } });
        extra.id = process.id;
        const ids = new Map((template.templateSteps || []).map((step, index) => {
          const order = Math.max(1, Number(step.order) || index + 1);
          return [order, tx.put('workflowProcessSteps', {
            ...clone(BLANK.step), description: '', linkedSoftwareIds: [], linkedTaskId: null, ...clone(step), title: step.title || `Étape ${order}`, id: newId('step'), processId: process.id, ...shared, order, metadata: { templateId }, createdAt: Date.now()
          }).id];
        }));
        (template.templateFlows || []).forEach(({ fromStepOrder, toStepOrder, ...flow }) => {
          const [from, to] = [ids.get(Number(fromStepOrder)), ids.get(Number(toStepOrder))];
          if (from && to) addFlow(tx, process.id, from, to, { ...flow, metadata: { templateId } });
        });
      }, `Processus créé depuis « ${nameOf('template', templateId)} »`, extra);
    }

    // --- Versions d'un logiciel ---------------------------------------------------------------------------------------

    /** Ajoute une version, ou modifie `versionId`. L'État du SI montre la même liste. */
    const saveVersion = (id, versionId, values) => run((tx) => {
      const before = versionId ? tx.get('softwareVersions', versionId) : { softwareId: uuid(), softwareName: nameOf('software', id), docIds: [], links: [], workNotes: [], createdAt: Date.now() };
      tx.put('softwareVersions', { ...before, ...values, updatedBy: getUserId() });
      log(tx, versionId ? 'software_version_update_inline' : 'software_version_create_inline', 'software', id, { version: values.version });
    }, versionId ? 'Version modifiée' : 'Version ajoutée. Elle paraît aussi dans l’État du SI.');
    const removeVersion = (id, versionId) => run((tx) => {
      const { version } = tx.get('softwareVersions', versionId);
      tx.remove('softwareVersions', versionId);
      log(tx, 'software_version_delete_inline', 'software', id, { version });
    }, 'Version supprimée');

    // --- Accès aux logiciels ------------------------------------------------------------------------------------------

    const BENEFICIARIES = { agent: 'agent', group: 'group', role: 'role' };
    const beneficiaryOf = (row) => (BENEFICIARIES[row.beneficiaryType] ? nameOf(row.beneficiaryType, row.beneficiaryId) : userName(row.beneficiaryId)) || row.beneficiaryLabel || row.beneficiaryId || '';
    const profilesOf = (softwareId) => rows.permissionProfiles.filter((row) => row.softwareId === softwareId);
    const accessesOf = (softwareId) => rows.permissionAssignments.filter((row) => row.softwareId === softwareId);
    const requestsOf = (softwareId) => rows.permissionRequests.filter((row) => row.softwareId === softwareId);
    const isRevoked = (access) => access.status === 'revoked';
    const isExpired = (access) => Boolean(access.endDate && access.endDate < today() && !isRevoked(access));
    const pendingReviewOf = (accessId) => rows.permissionReviews.find((row) => row.assignmentId === accessId && (row.decision || 'pending') === 'pending');

    /** `event` : profile_create, assignment_delete… */
    const noteAccess = (tx, event, softwareId, payload) => log(tx, `permission_${event}`, 'software', softwareId, payload);
    const notePlan = (tx, event, planId, payload) => log(tx, `contingency_${event}`, 'contingencyPlan', planId, payload);

    const addProfile = (softwareId, { name, level, sensitivity, description = '' }) => run((tx) => {
      const { id } = tx.put('workflowPermissionProfiles', { id: newId('perm-profile'), softwareId, name, level, sensitivity, description, createdByUserId: getUserId(), createdAt: Date.now() });
      noteAccess(tx, 'profile_create', softwareId, { profileId: id, name, level });
    }, 'Profil ajouté');

    const splitBeneficiary = (value) => { const [, beneficiaryType, beneficiaryId] = String(value).match(/^(\w+):(.+)$/) || []; return { beneficiaryType, beneficiaryId, beneficiaryLabel: beneficiaryOf({ beneficiaryType, beneficiaryId }) }; };

    const addAccess = (softwareId, { beneficiary, profileId, ...values }) => run((tx) => {
      const profile = tx.get('workflowPermissionProfiles', profileId);
      const { id } = tx.put('workflowPermissionAssignments', { id: newId('perm-assignment'), softwareId, profileId, profileName: profile.name, level: profile.level, ...splitBeneficiary(beneficiary), ...values, source: 'manual', createdByUserId: getUserId(), createdAt: Date.now() });
      noteAccess(tx, 'assignment_create', softwareId, { assignmentId: id, ...splitBeneficiary(beneficiary), profileId });
    }, 'Accès donné');

    const setAccessStatus = (id, status) => run((tx) => {
      const access = tx.get('workflowPermissionAssignments', id);
      tx.put('workflowPermissionAssignments', { ...access, status, ...(status === 'revoked' && !access.endDate ? { endDate: today() } : {}) });
      noteAccess(tx, 'assignment_update', access.softwareId, { assignmentId: id, status });
    }, `Accès : ${labelOf('permissionStatus', status).toLowerCase()}`);

    const PARTS = {
      profile: ['workflowPermissionProfiles', 'Profil supprimé', noteAccess, 'profile_delete', 'softwareId'], access: ['workflowPermissionAssignments', 'Accès supprimé', noteAccess, 'assignment_delete', 'softwareId'],
      request: ['workflowPermissionRequests', 'Demande supprimée', noteAccess, 'request_delete', 'softwareId'], action: ['workflowContingencyActions', 'Action supprimée', notePlan, 'action_delete', 'planId'],
      exercise: ['workflowContingencyExercises', 'Exercice supprimé', notePlan, 'exercise_delete', 'planId'], review: ['workflowContingencyReviews', 'Revue supprimée', notePlan, 'review_delete', 'planId']
    };
    function removePart(part, id) {
      const [store, message, note, event, key] = PARTS[part];
      if (part === 'profile' && [...rows.permissionAssignments, ...rows.permissionRequests].some((row) => row.profileId === id && !['revoked', 'rejected', 'executed'].includes(row.status))) return refuse('Suppression impossible : ce profil est encore utilisé.');
      return run((tx) => { const row = tx.get(store, id); tx.remove(store, id); note(tx, event, row[key], { id }); }, message);
    }

    /** Une demande naît brouillon ou soumise : l'approuver est un autre geste. */
    const addRequest = (softwareId, { beneficiary, profileId, action, justification, isDraft }) => run((tx) => {
      const { id } = tx.put('workflowPermissionRequests', {
        id: newId('perm-request'), softwareId, action, status: isDraft ? 'draft' : 'submitted', ...splitBeneficiary(beneficiary), profileId, profileName: tx.get('workflowPermissionProfiles', profileId)?.name || profileId, requestedByUserId: getUserId(),
        approverUserId: null, executedByUserId: null, requestedAt: Date.now(), approvedAt: null, executedAt: null, justification, comments: ''
      });
      noteAccess(tx, 'request_create', softwareId, { requestId: id, action, profileId });
    }, isDraft ? 'Demande gardée en brouillon' : 'Demande envoyée. Elle attend dans Suivi, À traiter.');

    const REQUEST_MOVES = {
      draft: [['submit', 'Soumettre', 'send']],
      submitted: [['approve', 'Approuver', 'check'], ['reject', 'Refuser', 'close']],
      approved: [['execute', 'Appliquer', 'done_all'], ['reject', 'Refuser', 'close']]
    };
    const requestMoves = (request) => REQUEST_MOVES[request.status] || [];

    function applyRequest(tx, request) {
      const matches = rows.permissionAssignments.filter((row) => row.softwareId === request.softwareId && row.beneficiaryType === request.beneficiaryType && row.beneficiaryId === request.beneficiaryId && !isRevoked(row));
      const accesses = request.action === 'revoke' && matches.some((row) => row.profileId === request.profileId) ? matches.filter((row) => row.profileId === request.profileId) : matches;
      if (request.action === 'revoke') {
        accesses.forEach((access) => tx.put('workflowPermissionAssignments', { ...access, status: 'revoked', endDate: access.endDate || today() }));
        return accesses.length;
      }
      const profile = tx.get('workflowPermissionProfiles', request.profileId);
      tx.put('workflowPermissionAssignments', {
        ...(accesses[0] || { id: newId('perm-assignment'), source: 'request', createdByUserId: request.requestedByUserId || getUserId(), createdAt: Date.now() }),
        softwareId: request.softwareId, profileId: request.profileId, profileName: profile.name, level: profile.level, beneficiaryType: request.beneficiaryType, beneficiaryId: request.beneficiaryId, beneficiaryLabel: beneficiaryOf(request),
        status: 'active', startDate: today(), endDate: '', reviewDate: inDays(REVIEW_DAYS), notes: request.justification || ''
      });
      return 1;
    }

    function moveRequest(id, move) {
      const request = rows.permissionRequests.find((row) => row.id === id);
      if (!requestMoves(request).some(([key]) => key === move)) return refuse('Cette demande a déjà avancé.');
      if (['approve', 'reject'].includes(move) && request.requestedByUserId === getUserId() && !isAdmin()) return refuse('Une autre personne que le demandeur doit se prononcer.');
      if (move === 'execute' && request.action !== 'revoke' && !rows.permissionProfiles.some((row) => row.id === request.profileId)) return refuse('Le profil demandé n’existe plus.');
      const status = { submit: 'submitted', approve: 'approved', reject: 'rejected', execute: 'executed' }[move];
      return run((tx) => {
        const count = move === 'execute' ? applyRequest(tx, request) : undefined;
        tx.put('workflowPermissionRequests', {
          ...request, status, ...(['approve', 'reject'].includes(move) ? { approverUserId: getUserId(), approvedAt: request.approvedAt || Date.now() } : {}), ...(move === 'execute' ? { executedByUserId: getUserId(), executedAt: Date.now() } : {})
        });
        noteAccess(tx, `request_${move}`, request.softwareId, { requestId: id, from: request.status, to: status, assignmentCount: count });
      }, `Demande de ${beneficiaryOf(request)} : ${labelOf('requestStatus', status).toLowerCase()}`);
    }

    /** Décision de revue : conserver (prochaine revue dans 90 jours) ou retirer. */
    const reviewAccess = (id, isKept) => run((tx) => {
      const access = tx.get('workflowPermissionAssignments', id);
      const review = pendingReviewOf(id);
      if (review) tx.put('workflowPermissionReviews', { ...review, decision: isKept ? 'kept' : 'revoked', reviewerUserId: getUserId(), reviewedAt: Date.now() });
      tx.put('workflowPermissionAssignments', { ...access, ...(isKept ? { status: 'active', reviewDate: inDays(REVIEW_DAYS) } : { status: 'revoked', endDate: access.endDate || today() }) });
      noteAccess(tx, `review_${isKept ? 'kept' : 'revoked'}`, access.softwareId, { reviewId: review?.id, assignmentId: id });
    }, isKept ? `Accès conservé, prochaine revue dans ${REVIEW_DAYS} jours` : 'Accès retiré');

    /** Revues arrivées à échéance. Identifiant fixe : deux postes qui la créent en même temps écrivent la même. */
    function openDueReviews() {
      if (!canEdit()) return null;
      const due = rows.permissionAssignments.filter((access) => /^\d{4}-\d{2}-\d{2}$/.test(access.reviewDate || '') && access.reviewDate <= today() && !isRevoked(access));
      const missing = due.filter((access) => !rows.permissionReviews.some((row) => row.assignmentId === access.id && row.reviewDate === access.reviewDate));
      const late = due.filter((access) => access.status !== 'review_due');
      if (!missing.length && !late.length) return null;
      return run((tx) => {
        missing.forEach(({ id, softwareId, reviewDate }) => tx.put('workflowPermissionReviews', { id: `wf-perm-review-${id}-${reviewDate}`, softwareId: softwareId || null, assignmentId: id, reviewDate, decision: 'pending', reviewerUserId: null, comments: 'Revue automatique générée', createdAt: Date.now() }));
        late.forEach((access) => tx.put('workflowPermissionAssignments', { ...access, status: 'review_due' }));
        idList(missing.map(({ softwareId }) => softwareId)).forEach((softwareId) => noteAccess(tx, 'auto_review_due', softwareId, { date: today() }));
      });
    }

    // --- Plans de contingence -----------------------------------------------------------------------------------------


    /** `part` : action, exercise ou review. */
    const addPlanPart = (planId, part, values) => run((tx) => {
      const store = PARTS[part][0];
      const { id } = tx.put(store, { id: newId(`cont-${part}`), planId, ...values, ...(part === 'action' ? { order: Math.max(0, ...actionsOf(planId).map(({ order }) => Number(order) || 0)) + 1, status: 'todo' } : {}), createdAt: Date.now() });
      const plan = tx.get('workflowContingencyPlans', planId);
      if (part === 'exercise') tx.put('workflowContingencyPlans', { ...plan, lastTestDate: [plan.lastTestDate || '', values.exerciseDate].sort().at(-1) });
      if (part === 'review') tx.put('workflowContingencyPlans', { ...plan, lastReviewDate: [plan.lastReviewDate || '', values.reviewDate].sort().at(-1), nextReviewDate: values.nextReviewDate || plan.nextReviewDate });
      notePlan(tx, `${part}_add`, planId, { id });
    }, { action: 'Action ajoutée', exercise: 'Exercice ajouté', review: 'Revue ajoutée' }[part]);

    const changeAction = (id, changes) => run((tx) => { const action = tx.put('workflowContingencyActions', { ...tx.get('workflowContingencyActions', id), ...changes }); notePlan(tx, 'action_update', action.planId, { id }); }, 'Action modifiée');
    const raiseAction = (planId, index) => run((tx) => {
      const actions = actionsOf(planId);
      actions.splice(index - 1, 0, ...actions.splice(index, 1));
      actions.forEach((action, position) => { if (Number(action.order) !== position + 1) tx.put('workflowContingencyActions', { ...action, order: position + 1 }); });
    }, 'Action déplacée');

    function startPlan(planId) {
      if (activationOf(planId)) return refuse('Ce plan est déjà déclenché.');
      const plan = get('contingencyPlan', planId);
      const actions = actionsOf(planId);
      return run((tx) => {
        const { id } = tx.put('workflowContingencyActivations', { id: newId('cont-act'), planId, startedAt: Date.now(), endedAt: null, status: 'active', initiatorUserId: getUserId() });
        tx.put('workflowContingencyPlans', { ...plan, status: 'active' });
        actions.forEach((action) => build(tx, 'task', {
          title: `[Urgence] ${action.title}`, description: `Créée par le déclenchement du plan « ${plan.title} ».`, processId: plan.processId || null, serviceId: plan.serviceId || null, ownerAgentId: action.ownerAgentId || plan.ownerAgentId || null,
          priority: 'high', dueDate: today(), linkedSoftwareIds: idList(plan.softwareId), linkedDocumentIds: idList(plan.linkedDocumentIds)
        }, { action: 'task_create_from_contingency', payload: { planId } }));
        log(tx, 'contingency_activate', 'contingencyPlan', planId, { activationId: id, actionsGenerated: actions.length });
      }, `Plan déclenché${actions.length ? `, ${countOf(actions.length, 'tâche créée', 'tâches créées')}` : ''}`);
    }

    const closePlan = (planId) => run((tx) => {
      const activation = activationOf(planId);
      tx.put('workflowContingencyActivations', { ...activation, status: 'closed', endedAt: Date.now() });
      tx.put('workflowContingencyPlans', { ...tx.get('workflowContingencyPlans', planId), status: 'ready' });
      log(tx, 'contingency_close', 'contingencyPlan', planId, { activationId: activation.id });
    }, 'Crise close, le plan est de nouveau prêt');

    function alertsOf(plan) {
      const [test] = exercisesOf(plan.id);
      const lastTest = [plan.lastTestDate || '', test?.exerciseDate || ''].sort().at(-1);
      const readiness = readinessOf(plan);
      const age = lastTest ? daysSince(new Date(`${lastTest}T00:00`).getTime()) : 0;
      return [
        !plan.ownerAgentId && ['pas de responsable', true], !lastTest && ['jamais testé', true], plan.nextReviewDate && plan.nextReviewDate < today() && ['revue en retard', false], age > 365 && [`dernier test il y a ${age} jours`, false],
        readiness < 50 && [`préparation à ${readiness} %`, readiness < 30], plan.criticality === 'critical' && !plan.backupAgentId && ['critique et sans suppléant', false]
      ].filter(Boolean).map(([text, isSevere]) => ({ text, isSevere }));
    }

    // --- Et si ? ------------------------------------------------------------------------------------------------------

    const softwareIdsOf = (step) => idList([...idList(step.linkedSoftwareIds), ...idList(get('procedure', step.linkedProcedureId)?.linkedSoftwareIds)]);
    /** Agents qui font une étape : celui qu'elle nomme, et ceux qui tiennent son rôle. */
    const holdersOf = (step) => rows.agents.filter((agent) => agent.id === step.ownerAgentId || (step.roleId && (agent.roleIds || []).includes(step.roleId)));
    /** Un logiciel dont aucun accès n'est enregistré est supposé ouvert à tous. Les logiciels cités par une fiche d'agent ne valent que s'il n'a pas d'accès enregistré. */
    function canUse(agent, softwareId) {
      const accesses = accessesOf(softwareId);
      if (!accesses.length) return true;
      const names = [agent.id, agent.metadata?.userId, ...idList(agent.roleIds), ...groupsOf(agent).map(({ id }) => id)];
      const own = accesses.filter(({ beneficiaryId }) => names.includes(beneficiaryId));
      return own.length ? own.some((access) => !['revoked', 'suspended'].includes(access.status) && !isExpired(access) && (access.startDate || '') <= today()) : idList(agent.softwareIds).includes(softwareId);
    }
    const splitMissing = (missing) => missing.split(/:(.*)/);
    const missingName = (missing) => { const [kind, id] = splitMissing(missing); return kind === 'all' ? 'Arrêt de toute l’informatique' : `${kind === 'agent' ? 'Absence' : 'Panne'} : ${nameOf(kind, id)}`; };

    /**
     * Étapes touchées quand `missing` manque : `software:<id>` (et ses modules), `agent:<id>` ou `all:`.
     * `solution` vide : rien n'est prévu, et `why` dit pourquoi un recours connu ne marche pas.
     */
    function impactsOf(missing) {
      const [missingKind, missingId] = splitMissing(missing);
      const isAgent = missingKind === 'agent';
      const isDown = (id) => missingKind === 'all' || (!isAgent && (id === missingId || baseOf(get('software', id) || {}, rows.software)?.id === missingId));
      const namesOf = (ids) => nameList(ids.map((id) => nameOf('software', id)));
      return rows.processes.filter(({ status }) => status !== 'archived').flatMap((process) => stepsOf(process.id).flatMap((step) => {
        const [holders, needed] = [holdersOf(step), softwareIdsOf(step)];
        if (isAgent ? !holders.some(({ id }) => id === missingId) : !needed.some(isDown)) return [];
        const impact = { step, process, serviceId: step.serviceId || process.serviceId, holders: holders.filter(({ id }) => id !== missingId), ready: [], solution: '', fallback: null, why: '' };
        if (isAgent) {
          const lacks = impact.holders.map((agent) => [agent, needed.filter((id) => !canUse(agent, id))]);
          impact.ready = lacks.filter(([, ids]) => !ids.length).map(([agent]) => agent);
          if (impact.ready.length) impact.solution = `Relais : ${nameList(impact.ready.map(({ displayName }) => displayName))}`;
          else impact.why = lacks.map(([{ displayName }, ids]) => `${displayName} n’a pas accès à ${namesOf(ids)}.`).join(' ') || 'Personne d’autre ne la fait.';
          return [impact];
        }
        const fallback = get('procedure', step.fallbackProcedureId);
        const alsoDown = idList(fallback?.linkedSoftwareIds).filter(isDown);
        if (alsoDown.length) impact.why = `« ${fallback.title} » demande aussi ${namesOf(alsoDown)}.`;
        else if (fallback) Object.assign(impact, { solution: fallback.title, fallback });
        return [impact];
      }));
    }
    const impactState = ({ solution, step }, hours) => (solution ? 'covered' : isEmpty(step.waitHours) ? 'unknown' : Number(step.waitHours) < hours ? 'blocked' : 'waiting');
    const waitText = ({ waitHours }) => (isEmpty(waitHours) ? 'Délai à fixer' : Number(waitHours) ? `Tient ${labelOf('wait', waitHours).toLowerCase()}` : 'Ne peut pas attendre');
    const whatToDo = ({ solution, step }) => solution || `rien de prévu (${waitText(step).toLowerCase()})`;
    /** `[service, étapes touchées, agents à prévenir]`. */
    const byService = (impacts) => idList(impacts.map(({ serviceId }) => serviceId || '-')).map((id) => {
      const own = impacts.filter(({ serviceId }) => (serviceId || '-') === id);
      return [nameOf('service', id) || 'Sans service', own, [...new Set(own.flatMap(({ holders }) => holders))]];
    });

    const impactPlanOf = (missing) => rows.contingencyPlans.find((plan) => plan.metadata?.missing === missing && plan.status !== 'archived');
    /** Un plan, une action par étape touchée. À la mise à jour, le plan, les actions ajoutées à la main, les responsables et les textes retouchés restent. */
    function saveImpactPlan(missing) {
      const plan = impactPlanOf(missing);
      const extra = { id: plan?.id };
      const known = plan ? actionsOf(plan.id) : [];
      const impacts = impactsOf(missing);
      const [kind, id] = splitMissing(missing);
      return run((tx) => {
        if (!plan) extra.id = build(tx, 'contingencyPlan', { title: missingName(missing), softwareId: kind === 'software' ? id : null, metadata: { missing } }).id;
        let order = Math.max(0, ...known.map((action) => Number(action.order) || 0));
        impacts.forEach((impact) => {
          const before = known.find((action) => action.metadata?.stepId === impact.step.id);
          const title = `${impact.step.title} : ${whatToDo(impact)}`;
          const written = before?.metadata.title ?? before?.title; // texte proposé la dernière fois
          if (written === title) return;
          const metadata = { stepId: impact.step.id, title };
          tx.put('workflowContingencyActions', before ? { ...before, title: before.title === written ? title : before.title, metadata }
            : { id: newId('cont-action'), planId: extra.id, title, ownerAgentId: (impact.ready[0] || impact.holders[0])?.id || null, order: order += 1, status: 'todo', metadata, createdAt: Date.now() });
        });
        known.filter(({ metadata }) => metadata?.stepId && !impacts.some(({ step }) => step.id === metadata.stepId)).forEach((action) => tx.remove('workflowContingencyActions', action.id));
      }, plan ? 'Plan mis à jour' : 'Plan ajouté à Contingence', extra);
    }

    const gapTaskOf = (missing, step) => rows.tasks.find((task) => task.metadata?.gap === `${missing}/${step.id}` && isOpen(task));
    const addGapTasks = (missing, impacts) => run((tx) => impacts.forEach(({ step, process, why }) => build(tx, 'task', {
      title: `Préparer « ${step.title} » (${missingName(missing)})`, description: `${why} ${waitText(step)}, sans solution prévue.`.trim(), processId: process.id, serviceId: process.serviceId || null, ownerAgentId: process.ownerAgentId || null, metadata: { gap: `${missing}/${step.id}` }
    })), countOf(impacts.length, 'tâche créée', 'tâches créées'));

    // --- À traiter ----------------------------------------------------------------------------------------------------

    /** Tout ce qui attend un geste : `{ block, severe, mine, kind, id, title, text, actions: [[libellé, geste]] }`. */
    function listTodo() {
      const found = [];
      const add = (block, severe, kind, id, title, text, { actions = [], mine = false } = {}) => found.push({ block, severe, kind, id, title, text, actions, mine });
      const editable = canEdit();
      rows.processes.filter((process) => process.status === 'review').forEach((process) => {
        const validation = validationOf(process);
        const level = nextLevelOf(validation);
        const { requiredRoleIds, quorum } = validation.levelRules[level - 1];
        const given = validation.approvers.filter((entry) => entry.level === level).length;
        const by = nameList(requiredRoleIds.map((id) => nameOf('role', id)).filter(Boolean));
        add('approve', false, 'process', process.id, process.title, `Niveau ${level} sur ${validation.requiredLevels}, ${given} accord${given > 1 ? 's' : ''} sur ${quorum}${by ? `, à approuver par : ${by}` : ''}`, {
          actions: [...(canReject(process) ? [['Refuser', () => rejectProcess(process.id)]] : []), ...(canApprove(process) ? [['Approuver', () => approveProcess(process.id)]] : [])], mine: canApprove(process)
        });
      });
      rows.tasks.filter((task) => task.status === 'ready_for_review').forEach((task) => add('approve', false, 'task', task.id, task.title, `Tâche terminée, à valider${task.assignee ? `. Responsable : ${nameOf(...readParty(task.assignee))}` : ''}`,
        { actions: editable ? [['Approuver', () => change('task', task.id, { status: 'approved' })]] : [], mine: isMyTask(task) }));
      const about = (row) => `${beneficiaryOf(row)}, ${nameOf('software', row.softwareId) || 'logiciel supprimé'}`;
      rows.permissionRequests.filter((request) => ['submitted', 'approved'].includes(request.status)).forEach((request) => {
        const isWaiting = request.status === 'submitted';
        const age = Math.max(0, daysSince((isWaiting ? request.requestedAt : request.approvedAt) || request.updatedAt));
        const what = `${labelOf('requestAction', request.action).toLowerCase()} le profil ${request.profileName || ''}`;
        add('access', isWaiting && age >= 7, 'software', request.softwareId, about(request), isWaiting ? `Demande depuis ${countOf(age, 'jour')} : ${what}. ${request.justification || ''}` : `Approuvée depuis ${countOf(age, 'jour')}, pas encore appliquée : ${what}`,
          { actions: editable ? (isWaiting ? [['Refuser', 'reject'], ['Approuver', 'approve']] : [['Appliquer', 'execute']]).map(([label, move]) => [label, () => moveRequest(request.id, move)]) : [] });
      });
      rows.permissionAssignments.filter((access) => !isRevoked(access)).forEach((access) => {
        const [keep, drop] = [['Conserver', () => reviewAccess(access.id, true)], ['Retirer', () => reviewAccess(access.id, false)]];
        const actions = (...list) => ({ actions: editable ? list : [] });
        if (isExpired(access)) add('access', true, 'software', access.softwareId, about(access), `Terminé le ${formatDay(access.endDate)}, mais toujours ouvert`, actions(drop));
        else if (access.status === 'review_due' || pendingReviewOf(access.id)) add('access', true, 'software', access.softwareId, about(access), `Revue prévue le ${formatDay(access.reviewDate)}`, actions(drop, keep));
        else if (!rows.permissionProfiles.some((profile) => profile.id === access.profileId)) add('access', false, 'software', access.softwareId, about(access), 'Le profil de cet accès n’existe plus', actions(drop));
      });
      rows.processes.filter((process) => process.status !== 'archived').forEach((process) => {
        const missing = missingIn(process);
        if (missing.length) add('complete', !process.ownerAgentId || process.status === 'review', 'process', process.id, process.title, `Manque : ${nameList(missing)}`, { mine: isMe(process.ownerAgentId) });
      });
      rows.contingencyPlans.filter((plan) => plan.status !== 'archived').forEach((plan) => {
        const alerts = alertsOf(plan);
        const text = nameList(alerts.map((alert) => alert.text));
        if (alerts.length) add('complete', alerts.some(({ isSevere }) => isSevere), 'contingencyPlan', plan.id, plan.title, text[0].toUpperCase() + text.slice(1), { mine: isMe(plan.ownerAgentId) });
      });
      rows.software.filter((software) => !hasProcedure(software)).forEach((software) => add('complete', false, 'software', software.id, software.name, 'Aucune procédure ne l’explique'));
      rows.agents.forEach((agent) => { const [group] = strayGroupsOf(agent); if (group) add('complete', false, 'agent', agent.id, agent.displayName, `Membre de « ${group.name} », groupe d’un autre service`); });
      return found;
    }

    // --- Chiffres -----------------------------------------------------------------------------------------------------

    const measure = () => ({
      process_total: rows.processes.length, process_published: rows.processes.filter(({ status }) => status === 'published').length, process_review: rows.processes.filter(({ status }) => status === 'review').length,
      step_unassigned: rows.steps.filter((step) => !isAssigned(step)).length, task_orphan: rows.tasks.filter((task) => !task.processId).length, software_without_procedure: rows.software.filter((software) => !hasProcedure(software)).length
    });
    /** Mesures du jour, gardées pour suivre leur évolution ; écrites seulement si elles changent. */
    function saveMetrics() {
      const changed = Object.entries(measure()).map(([metricKey, value]) => [`wf-metric-${metricKey}-${today()}`, metricKey, value]).filter(([id, , value]) => rows.metrics.find((row) => row.id === id)?.value !== value);
      if (changed.length && canEdit()) void run((tx) => changed.forEach(([id, metricKey, value]) => tx.put('workflowMetrics', { id, metricKey, periodKey: today(), value, createdAt: tx.get('workflowMetrics', id)?.createdAt || Date.now() })));
    }
    /** Mesure la plus récente datant d'au moins sept jours. */
    function lastWeek(metricKey) {
      return rows.metrics.filter((row) => row.metricKey === metricKey && row.periodKey <= inDays(-7) && row.source !== 'sample').sort((a, b) => String(b.periodKey).localeCompare(String(a.periodKey)))[0] || null;
    }
    /** Passages entre étapes qui changent de service, sortent du cours normal ou n'ont pas de responsable. */
    function listRisks() {
      return rows.flows.map((flow) => ({ flow, from: get('step', flow.fromStepId), to: get('step', flow.toStepId) })).filter(({ from, to }) => from && to).map(({ flow, from, to }) => ({ from, to, causes: [
        from.serviceId !== to.serviceId && 'change de service', flow.flowType === 'exception' && 'exception', !(isAssigned(from) && isAssigned(to)) && 'sans responsable'
      ].filter(Boolean) })).filter(({ causes }) => causes.length);
    }

    // --- Mise en place ------------------------------------------------------------------------------------------------

    /** Relit tout, puis complète ce qui doit l'être (postes de départ, revues échues). */
    async function load() {
      await data.load();
      people = await opts.loadPeople();
      await fillJobTitles();
      if (canEdit()) await mergeJobTitles();
      if (!isPrepared && canEdit()) {
        isPrepared = true;
        if (localStorage.getItem(ACCOUNTS_LINKED_KEY) !== '1') {
          await linkAccounts();
          localStorage.setItem(ACCOUNTS_LINKED_KEY, '1');
        }
      }
      await openDueReviews();
    }

    /** Identifiant tiré du nom : deux postes qui les créent en même temps écrivent les mêmes fiches. */
    async function fillJobTitles() {
      if (rows.jobTitles.length || !opts.isUnlocked()) return;
      const names = idList([...DEFAULT_JOB_TITLE_NAMES, ...rows.agents.map(({ title }) => title)]);
      await run((tx) => names.forEach((name) => tx.put('workflowJobTitles', {
        id: `wf-job-title-default-${normalize(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`, name, category: 'metier', active: true, description: '', metadata: { source: 'default_seed' }, createdAt: Date.now()
      })), '', {}, { system: true });
    }

    async function mergeJobTitles() {
      const byName = new Map();
      rows.jobTitles.filter((row) => row.metadata?.source === 'default_seed' && normalize(row.name)).forEach((row) => byName.set(normalize(row.name), [...(byName.get(normalize(row.name)) || []), row.id].sort()));
      const keptFor = new Map([...byName.values()].flatMap(([kept, ...others]) => others.map((id) => [id, kept])));
      if (!keptFor.size) return;
      await run((tx) => {
        const moved = rows.agents.filter((agent) => keptFor.has(agent.titleRefId));
        moved.forEach((agent) => tx.put('workflowAgents', { ...agent, titleRefId: keptFor.get(agent.titleRefId) }));
        keptFor.forEach((_, id) => tx.remove('workflowJobTitles', id));
        log(tx, 'dedupe_default_job_titles', 'jobTitle', 'bulk', { removedCount: keptFor.size, relinkedCount: moved.length });
      }, '', {}, { system: true });
    }

    /** Relie les agents sans compte au membre de NEXUS de même nom, identifiant ou début d'adresse, s'il n'y en a qu'un. */
    function linkAccounts() {
      const known = new Map();
      [...rows.users, ...rows.directoryUsers].forEach(({ userId, name, email }) => [userId, name, String(email || '').includes('@') ? email.split('@')[0] : ''].map(normalize).filter((key) => key && userId)
        .forEach((key) => known.set(key, (known.get(key) || new Set()).add(userId))));
      const matches = rows.agents.filter((agent) => !agent.metadata?.userId).map((agent) => [agent, [agent.handle, agent.displayName].map((key) => known.get(normalize(key))).find((ids) => ids?.size === 1)]).filter(([, ids]) => ids);
      if (!matches.length) return Promise.resolve({ ok: true, message: 'Tous les agents connus sont déjà reliés.', undo: null });
      return run((tx) => {
        matches.forEach(([agent, ids]) => tx.put('workflowAgents', { ...agent, metadata: { ...agent.metadata, userId: [...ids][0] } }));
        log(tx, 'agent_userid_migration', 'agent', 'bulk', { updatedCount: matches.length });
      }, `${countOf(matches.length, 'agent relié', 'agents reliés')} : ${nameList(matches.map(([agent]) => agent.displayName))}`);
    }

    // --- Import -------------------------------------------------------------------------------------------------------

    // Un nom courant peut servir ailleurs : « Secrétariat » d'un autre service est un autre groupe.
    const PLACES = { group: ['serviceId'], role: ['serviceId'], task: ['processId', 'serviceId'] };
    const IMPORTED_PARTS = { process: [['steps', 'processId'], ['flows', 'processId']], contingencyPlan: [['contingencyActions', 'planId']] };

    /**
     * Compare un fichier d'« Exporter Workflow » à ce qui existe. `added` : `[sorte, fiche]` à créer ; `known` : `[sorte, nom]` déjà là,
     * reconnu par son identifiant, ou par son nom au même endroit ; `parts` : `[liste, fiche]`, étapes, liaisons et actions de ce qui est créé.
     */
    function compareModel(data) {
      const [added, known, parts, sameAs] = [[], [], [], new Map()];
      const rowsOf = (key) => (Array.isArray(data?.[key]) ? data[key] : []).filter((row) => row?.id);
      Object.keys(TYPES).filter((kind) => kind !== 'step').forEach((kind) => rowsOf(KEYS[kind]).forEach((row) => {
        const name = nameIn(kind, row);
        if (!name) return;
        const isElsewhere = (item) => (PLACES[kind] || []).some((key) => row[key] && item[key] && (sameAs.get(row[key]) || row[key]) !== item[key]);
        const existing = get(kind, row.id) || list(kind).find((item) => normalize(nameIn(kind, item)) === normalize(name) && !isElsewhere(item));
        if (!existing) { added.push([kind, row]); return; }
        sameAs.set(row.id, existing.id);
        known.push([kind, name]);
      }));
      Object.entries(IMPORTED_PARTS).forEach(([kind, lists]) => {
        const ids = new Set(added.filter(([type]) => type === kind).map(([, row]) => row.id));
        lists.forEach(([key, parent]) => rowsOf(key).filter((row) => ids.has(row[parent])).forEach((row) => parts.push([key, row])));
      });
      // Les fiches créées citent celles qui étaient déjà là, sous leur identifiant d'ici.
      const relink = (row) => JSON.parse(JSON.stringify(row), (key, value) => {
        if (typeof value !== 'string') return value;
        const [kind, id] = readParty(value);
        return sameAs.get(value) || (sameAs.has(id) ? `${kind}:${sameAs.get(id)}` : value);
      });
      return { added: added.map(([kind, row]) => [kind, relink(row)]), known, parts: parts.map(([key, row]) => [key, relink(row)]) };
    }

    /** Un import ne donne aucun droit et ne vaut pas validation : processus, modèles et plans arrivent en brouillon. */
    function importModel({ added, parts }) {
      return run((tx) => {
        const saved = added.map(([kind, row]) => {
          const next = { ...row, createdAt: Date.now() };
          if (['process', 'template', 'contingencyPlan'].includes(kind)) next.status = 'draft';
          if (kind === 'process') next.validation = { ...validationOf(row), level: 0, approvers: [] };
          if (kind === 'agent') next.canEditWorkflow = false;
          return [kind, tx.put(TYPES[kind].store, next)];
        });
        parts.forEach(([key, row]) => tx.put(`workflow${ROWS[key]}`, { ...row, createdAt: Date.now() }));
        saved.forEach(([kind, row]) => { syncOthers(tx, kind, null, row); trace(tx, 'create', kind, null, row); });
        log(tx, 'model_import', 'workflow', 'import', { count: saved.length });
      }, countOf(added.length, 'fiche importée', 'fiches importées'));
    }

    function addSample() {
      if (rows.communities.some((row) => row.metadata?.sampleDatasetKey)) return refuse('Le jeu d’exemple est déjà là.');
      const { lists, counts, key } = global.TaskMDAWorkflowSample.build({ uuid, userId: getUserId() });
      return run((tx) => {
        lists.forEach(([store, items]) => items.forEach((item) => tx.put(store, item)));
        log(tx, 'seed_sample_org_model', 'workflow', key, counts);
      }, 'Jeu d’exemple ajouté');
    }

    return Object.freeze({
      rows, load, list, get, read, nameIn, nameOf, partyName, canEdit, isManager, isAdmin, listUsers, userName, isMe, isMyTask, myAgents, jobTitleOf, serviceIdsOf, groupsOf,
      isOpen, isLate, stepsOf, flowsOf, isAssigned, actionsOf, activationOf, exercisesOf, reviewsOf, partsOf, readinessOf, alertsOf, versionsOf, currentVersionOf, validationOf, nextLevelOf, canApprove, canReject, missingIn, hasProcedure, strayGroupsOf,
      FAMILIES, relations, citedBy, historyOf, change, changeMany, create, describeRemoval, remove, restoreField,
      addStep, linkSteps, changeFlow, removeFlow, relink, moveStep, duplicateStep, addBranches,
      changeRules, submitProcess, approveProcess, rejectProcess, setTemplateStatus, createTemplate, createVariant, createFromTemplate, saveVersion, removeVersion,
      beneficiaryOf, profilesOf, accessesOf, requestsOf, isRevoked, isExpired, pendingReviewOf, addProfile, addAccess, setAccessStatus, addRequest, requestMoves, moveRequest, reviewAccess, removePart,
      softwareIdsOf, holdersOf, missingName, impactsOf, impactState, waitText, byService, impactPlanOf, saveImpactPlan, gapTaskOf, addGapTasks,
      addPlanPart, changeAction, raiseAction, startPlan, closePlan, listTodo, measure, saveMetrics, lastWeek, listRisks, linkAccounts, compareModel, importModel, addSample
    });
  }

  global.TaskMDAWorkflow = {
    createModule, isWorkflowManagerForIdentity, canAgentEditWorkflow, getWorkflowAgentsForIdentity, listRoleIds, readValidation,
    PROCEDURE_LINKS, normalize, idList, TYPES, FIELDS, STATUS_CODES, BLANK, CODES, labelOf, optionsOf, actionLabel, targetOf, readParty, isListKind, isEmpty, fieldOf, isSame, toYmd, parseYmd, formatDay, today, inDays, countOf, nameList, baseOf, groupByBase, newestFirst, describeCitingTasks
  };
}(window));

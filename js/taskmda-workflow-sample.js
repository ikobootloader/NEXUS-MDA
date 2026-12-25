/**
 * Jeu d'exemple du Workflow : une organisation fictive, ses processus et ses tâches.
 * Ajouté à la demande de l'administrateur, voir `addSample` dans `taskmda-workflow.js`.
 */
(function (global) {
  const sampleDatasetKey = 'org_model_full_v1';

  /** Listes de fiches par magasin, et leur nombre pour le journal. */
  function build({ uuid, userId }) {
    const stamp = Date.now();
    const mk = (prefix) => `${prefix}-${uuid()}`;
    const ids = {
      community: { gov: mk('wf-community'), ops: mk('wf-community') },
      service: { strategy: mk('wf-service'), quality: mk('wf-service'), intake: mk('wf-service'), eval: mk('wf-service'), intervention: mk('wf-service') },
      group: { steering: mk('wf-group'), compliance: mk('wf-group'), front: mk('wf-group'), triage: mk('wf-group'), medical: mk('wf-group'), social: mk('wf-group'), field: mk('wf-group') },
      agent: { director: mk('wf-agent'), qualityLead: mk('wf-agent'), intakeLead: mk('wf-agent'), intakeA: mk('wf-agent'), intakeB: mk('wf-agent'), evalLead: mk('wf-agent'), nurse: mk('wf-agent'), social: mk('wf-agent'), interLead: mk('wf-agent'), fieldA: mk('wf-agent'), fieldB: mk('wf-agent'), analyst: mk('wf-agent') },
      role: { wfManager: mk('wf-role'), intake: mk('wf-role'), triage: mk('wf-role'), nurse: mk('wf-role'), social: mk('wf-role'), planner: mk('wf-role'), field: mk('wf-role'), quality: mk('wf-role') },
      software: { core: mk('wf-software'), docs: mk('wf-software'), sched: mk('wf-software'), mobile: mk('wf-software'), bi: mk('wf-software') },
      procedure: { intake: mk('wf-procedure'), triage: mk('wf-procedure'), eval: mk('wf-procedure'), intervention: mk('wf-procedure'), quality: mk('wf-procedure') },
      process: { intake: mk('wf-process'), triage: mk('wf-process'), eval: mk('wf-process'), intervention: mk('wf-process'), quality: mk('wf-process') },
      template: { intake: mk('wf-template'), eval: mk('wf-template'), intervention: mk('wf-template') }
    };

    const communities = [
      { id: ids.community.gov, name: 'Gouvernance et pilotage', description: 'Direction, qualité et conformité', color: '#0f766e', icon: 'account_balance', order: 1 },
      { id: ids.community.ops, name: 'Opérations territoriales', description: 'Accueil, évaluation et interventions', color: '#1d4ed8', icon: 'lan', order: 2 }
    ];

    const services = [
      { id: ids.service.strategy, communityId: ids.community.gov, name: 'Direction stratégique', description: 'Pilotage global', managerAgentId: ids.agent.director, tags: ['pilotage'], relatedServiceIds: [ids.service.quality] },
      { id: ids.service.quality, communityId: ids.community.gov, name: 'Qualité et conformité', description: 'Contrôle interne', managerAgentId: ids.agent.qualityLead, tags: ['qualite'], relatedServiceIds: [ids.service.strategy, ids.service.intake] },
      { id: ids.service.intake, communityId: ids.community.ops, name: 'Accueil et orientation', description: 'Qualification initiale', managerAgentId: ids.agent.intakeLead, tags: ['accueil'], relatedServiceIds: [ids.service.eval] },
      { id: ids.service.eval, communityId: ids.community.ops, name: 'Évaluation pluridisciplinaire', description: 'Analyse médico-sociale', managerAgentId: ids.agent.evalLead, tags: ['evaluation'], relatedServiceIds: [ids.service.intake, ids.service.intervention] },
      { id: ids.service.intervention, communityId: ids.community.ops, name: 'Interventions et suivi', description: 'Exécution terrain', managerAgentId: ids.agent.interLead, tags: ['terrain'], relatedServiceIds: [ids.service.eval, ids.service.quality] }
    ];

    const groups = [
      { id: ids.group.steering, serviceId: ids.service.strategy, name: 'Comite pilotage', description: 'Arbitrage', type: 'metier', memberAgentIds: [ids.agent.director, ids.agent.analyst] },
      { id: ids.group.compliance, serviceId: ids.service.quality, name: 'Cellule conformité', description: 'Audit', type: 'metier', memberAgentIds: [ids.agent.qualityLead, ids.agent.analyst] },
      { id: ids.group.front, serviceId: ids.service.intake, name: 'Front office', description: 'Accueil usagers', type: 'metier', memberAgentIds: [ids.agent.intakeLead, ids.agent.intakeA, ids.agent.intakeB] },
      { id: ids.group.triage, serviceId: ids.service.eval, name: 'Cellule triage', description: 'Priorisation', type: 'metier', memberAgentIds: [ids.agent.evalLead, ids.agent.nurse, ids.agent.social] },
      { id: ids.group.medical, serviceId: ids.service.eval, name: 'Volet médical', description: 'Évaluation médicale', type: 'metier', memberAgentIds: [ids.agent.nurse] },
      { id: ids.group.social, serviceId: ids.service.eval, name: 'Volet social', description: 'Évaluation sociale', type: 'metier', memberAgentIds: [ids.agent.social] },
      { id: ids.group.field, serviceId: ids.service.intervention, name: 'Coordination terrain', description: 'Exécution', type: 'metier', memberAgentIds: [ids.agent.interLead, ids.agent.fieldA, ids.agent.fieldB] }
    ];

    const agents = [
      { id: ids.agent.director, displayName: 'Sophie Martin', handle: 's.martin', title: 'Directrice stratégique', serviceId: ids.service.strategy, groupIds: [ids.group.steering], managerAgentId: null, mission: 'Piloter l\'organisation', responsibilities: ['Prioriser'], skills: ['Leadership'], tools: ['NEXUS Core'] },
      { id: ids.agent.qualityLead, displayName: 'Nadia Roussel', handle: 'n.roussel', title: 'Responsable qualité', serviceId: ids.service.quality, groupIds: [ids.group.compliance], managerAgentId: ids.agent.director, mission: 'Superviser la conformité', responsibilities: ['Auditer'], skills: ['Qualité'], tools: ['BI Portal'] },
      { id: ids.agent.intakeLead, displayName: 'Karim Benali', handle: 'k.benali', title: 'Responsable accueil', serviceId: ids.service.intake, groupIds: [ids.group.front], managerAgentId: ids.agent.director, mission: 'Superviser intake', responsibilities: ['Affecter'], skills: ['Organisation'], tools: ['NEXUS Core'] },
      { id: ids.agent.intakeA, displayName: 'Lea Fournier', handle: 'l.fournier', title: 'Chargée accueil', serviceId: ids.service.intake, groupIds: [ids.group.front], managerAgentId: ids.agent.intakeLead, mission: 'Vérifier dossiers', responsibilities: ['Vérifier'], skills: ['Rigueur'], tools: ['DocHub'] },
      { id: ids.agent.intakeB, displayName: 'Yanis Giraud', handle: 'y.giraud', title: 'Charge accueil', serviceId: ids.service.intake, groupIds: [ids.group.front], managerAgentId: ids.agent.intakeLead, mission: 'Compléter dossiers', responsibilities: ['Compléter'], skills: ['Coordination'], tools: ['DocHub'] },
      { id: ids.agent.evalLead, displayName: 'Claire Dupont', handle: 'c.dupont', title: 'Responsable évaluation', serviceId: ids.service.eval, groupIds: [ids.group.triage], managerAgentId: ids.agent.director, mission: 'Prioriser évaluations', responsibilities: ['Valider'], skills: ['Analyse'], tools: ['NEXUS Core'] },
      { id: ids.agent.nurse, displayName: 'Thomas Nguyen', handle: 't.nguyen', title: 'Évaluateur médical', serviceId: ids.service.eval, groupIds: [ids.group.triage, ids.group.medical], managerAgentId: ids.agent.evalLead, mission: 'Avis médical', responsibilities: ['Évaluer'], skills: ['Médical'], tools: ['NEXUS Core'] },
      { id: ids.agent.social, displayName: 'Ines Robert', handle: 'i.robert', title: 'Evaluatrice sociale', serviceId: ids.service.eval, groupIds: [ids.group.triage, ids.group.social], managerAgentId: ids.agent.evalLead, mission: 'Avis social', responsibilities: ['Évaluer'], skills: ['Social'], tools: ['NEXUS Core'] },
      { id: ids.agent.interLead, displayName: 'Paul Simon', handle: 'p.simon', title: 'Responsable interventions', serviceId: ids.service.intervention, groupIds: [ids.group.field], managerAgentId: ids.agent.director, mission: 'Planifier interventions', responsibilities: ['Planifier'], skills: ['Planification'], tools: ['Scheduling'] },
      { id: ids.agent.fieldA, displayName: 'Maya Petit', handle: 'm.petit', title: 'Coordinatrice terrain', serviceId: ids.service.intervention, groupIds: [ids.group.field], managerAgentId: ids.agent.interLead, mission: 'Coordonner terrain', responsibilities: ['Exécuter'], skills: ['Terrain'], tools: ['MobileOps'] },
      { id: ids.agent.fieldB, displayName: 'Hugo Barre', handle: 'h.barre', title: 'Coordinateur terrain', serviceId: ids.service.intervention, groupIds: [ids.group.field], managerAgentId: ids.agent.interLead, mission: 'Suivre interventions', responsibilities: ['Reporter'], skills: ['Terrain'], tools: ['MobileOps'] },
      { id: ids.agent.analyst, displayName: 'Emma Laurent', handle: 'e.laurent', title: 'Analyste performance', serviceId: ids.service.quality, groupIds: [ids.group.compliance, ids.group.steering], managerAgentId: ids.agent.qualityLead, mission: 'Mesurer KPI', responsibilities: ['Mesurer'], skills: ['Data'], tools: ['BI Portal'] }
    ];

    const roles = [
      { id: ids.role.wfManager, name: 'Workflow manager', description: 'Pilotage governance', serviceId: ids.service.strategy, requiredSkills: ['Pilotage'], permissionHints: ['workflow_manager', 'approver'] },
      { id: ids.role.intake, name: 'Intake officer', description: 'Qualification initiale', serviceId: ids.service.intake, requiredSkills: ['Accueil'], permissionHints: ['validator'] },
      { id: ids.role.triage, name: 'Triage officer', description: 'Priorisation', serviceId: ids.service.eval, requiredSkills: ['Analyse'], permissionHints: ['approver'] },
      { id: ids.role.nurse, name: 'Medical reviewer', description: 'Évaluation médicale', serviceId: ids.service.eval, requiredSkills: ['Médical'], permissionHints: ['validator'] },
      { id: ids.role.social, name: 'Social reviewer', description: 'Évaluation sociale', serviceId: ids.service.eval, requiredSkills: ['Social'], permissionHints: ['validator'] },
      { id: ids.role.planner, name: 'Intervention planner', description: 'Planification intervention', serviceId: ids.service.intervention, requiredSkills: ['Planning'], permissionHints: ['approver'] },
      { id: ids.role.field, name: 'Field coordinator', description: 'Exécution terrain', serviceId: ids.service.intervention, requiredSkills: ['Terrain'], permissionHints: [] },
      { id: ids.role.quality, name: 'Quality controller', description: 'Contrôle qualité', serviceId: ids.service.quality, requiredSkills: ['Audit'], permissionHints: ['workflow_approver'] }
    ];

    const software = [
      { id: ids.software.core, name: 'NEXUS Core', description: 'Suivi des dossiers', category: 'Case management', linkedTaskIds: [], linkedProcedureIds: [], documentationLinks: ['https://intranet/doc/nexus-core'] },
      { id: ids.software.docs, name: 'DocHub', description: 'Dépôt documentaire', category: 'Document', linkedTaskIds: [], linkedProcedureIds: [], documentationLinks: ['https://intranet/doc/dochub'] },
      { id: ids.software.sched, name: 'Scheduling Suite', description: 'Planification', category: 'Scheduling', linkedTaskIds: [], linkedProcedureIds: [], documentationLinks: ['https://intranet/doc/scheduling'] },
      { id: ids.software.mobile, name: 'MobileOps', description: 'Exécution mobile terrain', category: 'Field operations', linkedTaskIds: [], linkedProcedureIds: [], documentationLinks: ['https://intranet/doc/mobileops'] },
      { id: ids.software.bi, name: 'BI Portal', description: 'KPI et gouvernance', category: 'Analytics', linkedTaskIds: [], linkedProcedureIds: [], documentationLinks: ['https://intranet/doc/biportal'] }
    ];

    const procedures = [
      { id: ids.procedure.intake, title: 'Procédure intake dossier', summary: 'Collecte et vérification initiale', scope: 'Accueil', trigger: 'Réception demande', steps: ['Collecter', 'Vérifier', 'Affecter'], exceptions: ['Pièce manquante'], risks: ['Erreur qualification'], linkedSoftwareIds: [ids.software.docs, ids.software.core], linkedTaskIds: [] },
      { id: ids.procedure.triage, title: 'Procédure triage priorité', summary: 'Scoring et orientation', scope: 'Évaluation', trigger: 'Dossier enregistré', steps: ['Analyser risque', 'Classer'], exceptions: ['Dossier incomplet'], risks: ['Mauvaise priorité'], linkedSoftwareIds: [ids.software.core], linkedTaskIds: [] },
      { id: ids.procedure.eval, title: 'Procédure évaluation conjointe', summary: 'Évaluation médicale et sociale', scope: 'Évaluation', trigger: 'Triage validé', steps: ['Planifier', 'Évaluer', 'Synthèse'], exceptions: ['Usager absent'], risks: ['Retard'], linkedSoftwareIds: [ids.software.sched, ids.software.core], linkedTaskIds: [] },
      { id: ids.procedure.intervention, title: 'Procédure intervention terrain', summary: 'Planifier et exécuter intervention', scope: 'Intervention', trigger: 'Évaluation finalisée', steps: ['Plan', 'Dispatch', 'Compte rendu'], exceptions: ['Ressource indisponible'], risks: ['Retard terrain'], linkedSoftwareIds: [ids.software.sched, ids.software.mobile], linkedTaskIds: [] },
      { id: ids.procedure.quality, title: 'Procédure qualité REX', summary: 'Audit et amélioration continue', scope: 'Qualité', trigger: 'Cycle clôture', steps: ['Mesurer', 'Auditer', 'Corriger'], exceptions: ['Données manquantes'], risks: ['Non conformité'], linkedSoftwareIds: [ids.software.bi], linkedTaskIds: [] }
    ];

    const addMeta = (row) => ({
      ...row,
      metadata: { ...(row.metadata || {}), sampleDatasetKey },
      createdAt: stamp,
      updatedAt: stamp
    });
    const addProcedureMeta = (row) => ({
      ...addMeta(row),
      linkedGlobalTaskIds: [],
      linkedGlobalDocIds: [],
      linkedThemeKeys: [],
      linkedGroupKeys: [],
      attachments: [],
      wikiBodyHtml: '<h2>Mode opératoire</h2><p>Exemple de documentation.</p>',
      version: 1
    });
    const processDefs = [
      {
        key: 'intake',
        id: ids.process.intake,
        title: 'Intake et enregistrement dossier',
        description: 'Qualifier et enregistrer la demande',
        communityId: ids.community.ops,
        serviceId: ids.service.intake,
        groupId: ids.group.front,
        ownerAgentId: ids.agent.intakeLead,
        status: 'published',
        criticality: 'medium',
        tags: ['intake', 'orientation'],
        roleLevel1: ids.role.intake,
        roleLevel2: ids.role.triage,
        procedureId: ids.procedure.intake,
        softwareIds: [ids.software.docs, ids.software.core],
        steps: [
          { title: 'Réception demande', stepType: 'input', roleId: ids.role.intake, ownerAgentId: ids.agent.intakeA, duration: 15 },
          { title: 'Vérification pièces', stepType: 'validation', roleId: ids.role.intake, ownerAgentId: ids.agent.intakeB, duration: 20 },
          { title: 'Affectation référent', stepType: 'decision', roleId: ids.role.wfManager, ownerAgentId: ids.agent.intakeLead, duration: 10 }
        ]
      },
      {
        key: 'triage',
        id: ids.process.triage,
        title: 'Triage priorité',
        description: 'Classer les dossiers par niveau de criticité',
        communityId: ids.community.ops,
        serviceId: ids.service.eval,
        groupId: ids.group.triage,
        ownerAgentId: ids.agent.evalLead,
        status: 'review',
        criticality: 'high',
        tags: ['triage', 'priorite'],
        roleLevel1: ids.role.triage,
        roleLevel2: ids.role.wfManager,
        validationMode: 'sequential',
        procedureId: ids.procedure.triage,
        softwareIds: [ids.software.core],
        steps: [
          { title: 'Scoring risque', stepType: 'action', roleId: ids.role.triage, ownerAgentId: ids.agent.social, duration: 20 },
          { title: 'Décision orientation', stepType: 'decision', roleId: ids.role.triage, ownerAgentId: ids.agent.evalLead, duration: 15 },
          { title: 'Notification services', stepType: 'notification', roleId: ids.role.wfManager, ownerAgentId: ids.agent.intakeLead, duration: 8 }
        ]
      },
      {
        key: 'eval',
        id: ids.process.eval,
        title: 'Évaluation médico-sociale',
        description: 'Consolider avis médical et social',
        communityId: ids.community.ops,
        serviceId: ids.service.eval,
        groupId: ids.group.medical,
        ownerAgentId: ids.agent.evalLead,
        status: 'review',
        criticality: 'high',
        tags: ['evaluation', 'synthese'],
        roleLevel1: ids.role.nurse,
        roleLevel2: ids.role.triage,
        quorumLevel1: 2,
        procedureId: ids.procedure.eval,
        softwareIds: [ids.software.sched, ids.software.core],
        steps: [
          { title: 'Planifier visite', stepType: 'action', roleId: ids.role.nurse, ownerAgentId: ids.agent.nurse, duration: 25 },
          { title: 'Évaluer volet médical', stepType: 'validation', roleId: ids.role.nurse, ownerAgentId: ids.agent.nurse, duration: 50 },
          { title: 'Évaluer volet social', stepType: 'validation', roleId: ids.role.social, ownerAgentId: ids.agent.social, duration: 50 },
          { title: 'Produire synthèse', stepType: 'output', roleId: ids.role.triage, ownerAgentId: ids.agent.evalLead, duration: 20 }
        ]
      },
      {
        key: 'intervention',
        id: ids.process.intervention,
        title: 'Planification intervention terrain',
        description: 'Construire le plan et exécuter',
        communityId: ids.community.ops,
        serviceId: ids.service.intervention,
        groupId: ids.group.field,
        ownerAgentId: ids.agent.interLead,
        status: 'draft',
        criticality: 'high',
        tags: ['intervention', 'terrain'],
        roleLevel1: ids.role.planner,
        roleLevel2: ids.role.quality,
        validationMode: 'sequential',
        procedureId: ids.procedure.intervention,
        softwareIds: [ids.software.sched, ids.software.mobile],
        steps: [
          { title: 'Concevoir plan', stepType: 'action', roleId: ids.role.planner, ownerAgentId: ids.agent.interLead, duration: 35 },
          { title: 'Valider plan qualité', stepType: 'validation', roleId: ids.role.quality, ownerAgentId: ids.agent.qualityLead, duration: 20 },
          { title: 'Dispatcher terrain', stepType: 'action', roleId: ids.role.field, ownerAgentId: ids.agent.fieldA, duration: 30 },
          { title: 'Cloturer intervention', stepType: 'output', roleId: ids.role.field, ownerAgentId: ids.agent.fieldB, duration: 15 }
        ]
      },
      {
        key: 'quality',
        id: ids.process.quality,
        title: 'Boucle qualité et REX',
        description: 'Mesurer, auditer, corriger',
        communityId: ids.community.gov,
        serviceId: ids.service.quality,
        groupId: ids.group.compliance,
        ownerAgentId: ids.agent.qualityLead,
        status: 'review',
        criticality: 'medium',
        tags: ['qualite', 'rex'],
        roleLevel1: ids.role.quality,
        roleLevel2: ids.role.wfManager,
        procedureId: ids.procedure.quality,
        softwareIds: [ids.software.bi],
        steps: [
          { title: 'Collecter KPI', stepType: 'input', roleId: ids.role.quality, ownerAgentId: ids.agent.analyst, duration: 25 },
          { title: 'Auditer échantillon', stepType: 'validation', roleId: ids.role.quality, ownerAgentId: ids.agent.qualityLead, duration: 40 },
          { title: 'Lancer plan action', stepType: 'decision', roleId: ids.role.wfManager, ownerAgentId: ids.agent.director, duration: 20 }
        ]
      }
    ];

    const processes = [];
    const steps = [];
    const flows = [];
    const tasks = [];
    const templates = [];
    processDefs.forEach((def) => {
      const validation = ({
        level: def.key === 'quality' ? 1 : 0,
        requiredLevels: 2,
        mode: def.validationMode || 'level',
        requiredRoleIds: [def.roleLevel1, def.roleLevel2],
        levelRules: [
          { level: 1, requiredRoleIds: [def.roleLevel1], quorum: Math.max(1, Number(def.quorumLevel1 || 1) || 1) },
          { level: 2, requiredRoleIds: [def.roleLevel2], quorum: 1 }
        ],
        approvers: def.key === 'quality'
          ? [{ level: 1, byUserId: userId, roleId: def.roleLevel1, at: stamp }]
          : []
      });
      processes.push(addMeta({
        id: def.id,
        title: def.title,
        description: def.description,
        communityId: def.communityId,
        serviceId: def.serviceId,
        groupId: def.groupId,
        ownerAgentId: def.ownerAgentId,
        status: def.status,
        criticality: def.criticality,
        inputs: ['Input standard'],
        outputs: ['Output standard'],
        tags: def.tags,
        validation
      }));

      const templateSteps = [];
      const templateFlows = [];
      const localStepIds = [];
      def.steps.forEach((stepDef, index) => {
        const stepId = mk('wf-step');
        localStepIds.push(stepId);
        const taskId = mk('wf-task');
        const order = index + 1;
        tasks.push(addMeta({
          id: taskId,
          title: `${def.title} - ${stepDef.title}`,
          description: `Exécution et suivi: ${stepDef.title}`,
          ownerAgentId: stepDef.ownerAgentId,
          processId: def.id,
          serviceId: def.serviceId,
          groupId: def.groupId,
          taskType: 'workflow',
          frequency: 'ponctuelle',
          priority: order <= 2 ? 'high' : 'medium',
          criticality: def.criticality,
          estimatedDuration: stepDef.duration,
          prerequisiteTaskIds: [],
          dependentTaskIds: [],
          linkedProcedureId: def.procedureId,
          linkedSoftwareIds: def.softwareIds.slice(),
          linkedDocumentIds: [],
          linkedGlobalTaskIds: [],
          linkedThemeKeys: [],
          linkedGroupKeys: [],
          checklist: [{ id: `chk-${uuid()}`, label: 'Action initialisée', done: false }],
          status: order === 1 ? 'in_progress' : 'todo',
          approvalStatus: 'pending',
          approvedAt: null,
          approvedByUserId: null
        }));
        steps.push(addMeta({
          id: stepId,
          processId: def.id,
          title: stepDef.title,
          stepType: stepDef.stepType,
          description: `Étape ${order}: ${stepDef.title}`,
          serviceId: def.serviceId,
          groupId: def.groupId,
          ownerAgentId: stepDef.ownerAgentId,
          roleId: stepDef.roleId,
          linkedProcedureId: def.procedureId,
          linkedSoftwareIds: def.softwareIds.slice(),
          linkedTaskId: taskId,
          estimatedDurationMinutes: stepDef.duration,
          order
        }));
        templateSteps.push({
          title: stepDef.title,
          stepType: stepDef.stepType,
          description: `Modèle ${stepDef.title}`,
          roleId: stepDef.roleId,
          linkedProcedureId: def.procedureId,
          linkedSoftwareIds: def.softwareIds.slice(),
          estimatedDurationMinutes: stepDef.duration,
          order
        });
        if (index > 0) {
          flows.push(addMeta({
            id: mk('wf-flow'),
            processId: def.id,
            fromStepId: localStepIds[index - 1],
            toStepId: localStepIds[index],
            flowType: 'sequence',
            condition: '',
            label: `Transition ${index} -> ${index + 1}`
          }));
          templateFlows.push({
            fromStepOrder: index,
            toStepOrder: index + 1,
            flowType: 'sequence',
            condition: '',
            label: `Transition ${index} -> ${index + 1}`
          });
        }
      });

      if (def.key === 'intake' || def.key === 'eval' || def.key === 'intervention') {
        const templateId = def.key === 'intake' ? ids.template.intake : def.key === 'eval' ? ids.template.eval : ids.template.intervention;
        templates.push(addMeta({
          id: templateId,
          name: `Modèle - ${def.title}`,
          description: `Modèle réutilisable: ${def.title}`,
          sourceProcessId: def.id,
          communityId: def.communityId,
          serviceId: def.serviceId,
          groupId: def.groupId,
          ownerAgentId: def.ownerAgentId,
          status: def.key === 'intake' ? 'published' : 'draft',
          tags: ['template', def.key],
          validation,
          version: 1,
          templateSteps,
          templateFlows,
          metadata: {
            sampleDatasetKey,
            versionHistory: [{ version: 1, updatedAt: stamp, byUserId: userId }]
          }
        }));
      }
    });

    procedures.forEach((proc) => {
      const related = tasks.filter((task) => String(task.linkedProcedureId || '') === String(proc.id));
      proc.linkedTaskIds = related.map((task) => task.id);
    });
    software.forEach((sw) => {
      const relatedTasks = tasks.filter((task) => Array.isArray(task.linkedSoftwareIds) && task.linkedSoftwareIds.includes(sw.id));
      const relatedProcedures = procedures.filter((proc) => Array.isArray(proc.linkedSoftwareIds) && proc.linkedSoftwareIds.includes(sw.id));
      sw.linkedTaskIds = relatedTasks.map((task) => task.id);
      sw.linkedProcedureIds = relatedProcedures.map((proc) => proc.id);
    });
    const lists = [
      ['workflowCommunities', communities.map(addMeta)], ['workflowServices', services.map(addMeta)], ['workflowGroups', groups.map(addMeta)], ['workflowAgents', agents.map(addMeta)], ['workflowRoles', roles.map(addMeta)],
      ['workflowProcedures', procedures.map(addProcedureMeta)], ['workflowSoftware', software.map(addMeta)], ['workflowProcesses', processes], ['workflowTasks', tasks], ['workflowProcessSteps', steps],
      ['workflowFlows', flows], ['workflowProcessTemplates', templates]
    ];
    const count = (rows) => rows.length;
    return { key: sampleDatasetKey, lists, counts: { communities: count(communities), services: count(services), groups: count(groups), agents: count(agents), roles: count(roles), processes: count(processes), steps: count(steps), flows: count(flows), templates: count(templates), tasks: count(tasks) } };
  }

  global.TaskMDAWorkflowSample = { build };
}(window));

/** Workflow : fiches et vues imprimées en PDF, fichiers pour tableur (CSV) et données (JSON). */
(function (global) {
  'use strict';

  const { labelOf, idList } = global.TaskMDAWorkflow;
  const escapeHtml = (value) => global.TaskMDACoreUtils.escapeHtml(value);
  const textOf = (value) => escapeHtml(value || '-');
  const readTime = (timestamp) => (timestamp ? new Date(Number(timestamp)).toLocaleString('fr-FR') : '');

  const SHEET_CSS = `body{font-family:Arial,sans-serif;padding:16px;color:#0f172a}
h1{font-size:20px;margin:0 0 8px} h2{font-size:15px;margin:14px 0 6px}
table{border-collapse:collapse;width:100%;font-size:12px} th,td{border:1px solid #cbd5e1;padding:6px;text-align:left}
tr{break-inside:avoid} .meta{font-size:12px;color:#475569;margin-bottom:8px}`;

  /** Imprime une page dans sa propre fenêtre ou, si elle est bloquée, dans un cadre caché. */
  function print(html, notify) {
    const popup = global.open('', '_blank', 'width=1320,height=920');
    if (popup?.document) {
      popup.document.open();
      popup.document.write(html);
      popup.document.close();
      setTimeout(() => { popup.focus(); popup.print(); }, 350);
      return;
    }
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    frame.setAttribute('aria-hidden', 'true');
    frame.onload = () => setTimeout(() => {
      try {
        frame.contentWindow.focus();
        frame.contentWindow.print();
      } catch (error) {
        console.error('[Workflow] impression impossible', error);
        notify('Impression impossible');
      }
      setTimeout(() => frame.remove(), 1200);
    }, 260);
    frame.srcdoc = html;
    document.body.appendChild(frame);
  }

  const page = (title, body, head = `<style>${SHEET_CSS}</style>`) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>${head}</head><body>${body}</body></html>`;

  function download(name, content, type) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([content], { type }));
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  /** Le repère en tête du fichier fait lire les accents correctement par Excel. */
  const toCsv = (lines) => `\ufeff${lines.map((cells) => cells.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(';')).join('\n')}`;
  const isoOf = (...times) => { const time = Number(times.find(Boolean) || 0); return time ? new Date(time).toISOString() : ''; };

  function createModule(flow, { notify, sanitizeHtml }) {
    const { rows, nameOf } = flow;
    const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

    function saveCsv(name, lines) {
      download(`${name}.csv`, toCsv(lines), 'text/csv;charset=utf-8');
      notify('Fichier créé');
    }
    function saveJson(name, data) {
      download(`${name}.json`, JSON.stringify({ exportedAt: Date.now(), ...data }, null, 2), 'application/json;charset=utf-8');
      notify('Fichier créé');
    }

    // --- Fiches en PDF ------------------------------------------------------------------------------------------------

    const paragraph = (title, text) => `<h2>${title}</h2><p>${textOf(text)}</p>`;
    const table = (title, heads, lines, empty) => `<h2>${title}</h2><table><thead><tr>${heads.map((head) => `<th>${head}</th>`).join('')}</tr></thead><tbody>${lines.map((cells) => `<tr>${cells.map((cell) => `<td>${textOf(cell)}</td>`).join('')}</tr>`).join('')
      || `<tr><td colspan="${heads.length}">${empty}</td></tr>`}</tbody></table>`;
    const stepLines = (steps) => steps.map((step) => [step.title, nameOf('process', step.processId), labelOf('stepType', step.stepType)]);
    const cites = (row, key, id) => idList(row[key]).includes(id);

    const SHEETS = {
      process: (row) => [[`Statut : ${labelOf('processStatus', row.status)}`, `Service : ${nameOf('service', row.serviceId) || '-'}`],
        paragraph('Description', row.description)
        + table('Étapes', ['Rang', 'Étape', 'Type', 'Responsable', 'Durée (min)'], flow.stepsOf(row.id).map((step, index) => [index + 1, step.title, labelOf('stepType', step.stepType), nameOf('agent', step.ownerAgentId) || nameOf('role', step.roleId), step.estimatedDurationMinutes]), 'Aucune étape')
        + table('Liaisons', ['De', 'Vers', 'Type', 'Condition'], flow.flowsOf(row.id).map((link) => [nameOf('step', link.fromStepId), nameOf('step', link.toStepId), labelOf('flowType', link.flowType), link.condition]), 'Aucune liaison')],
      service: (row) => [[`Communauté : ${nameOf('community', row.communityId) || '-'}`, `Responsable : ${nameOf('agent', row.managerAgentId) || '-'}`],
        paragraph('Description', row.description)
        + table('Groupes', ['Nom', 'Type', 'Membres'], rows.groups.filter((group) => group.serviceId === row.id).map((group) => [group.name, labelOf('groupType', group.type), String(idList(group.memberAgentIds).length)]), 'Aucun groupe')
        + table('Agents', ['Nom', 'Poste', 'Responsable direct'], rows.agents.filter((agent) => flow.serviceIdsOf(agent).includes(row.id)).map((agent) => [agent.displayName, flow.jobTitleOf(agent), nameOf('agent', agent.managerAgentId)]), 'Aucun agent')
        + table('Processus', ['Nom', 'Statut', 'Responsable'], rows.processes.filter((process) => process.serviceId === row.id).map((process) => [process.title, labelOf('processStatus', process.status), nameOf('agent', process.ownerAgentId)]), 'Aucun processus')
        + paragraph('Logiciels reliés par les étapes', idList(rows.steps.filter((step) => step.serviceId === row.id).flatMap((step) => idList(step.linkedSoftwareIds))).map((id) => nameOf('software', id)).filter(Boolean).join(', '))],
      agent: (row) => [[`Service : ${nameOf('service', row.serviceId) || '-'}`, `Poste : ${flow.jobTitleOf(row) || '-'}`],
        paragraph('Mission', row.mission) + paragraph('Compétences', idList(row.skills).join(', ')) + paragraph('Outils', idList(row.tools).join(', '))
        + table('Processus suivis', ['Processus', 'Statut'], rows.processes.filter((process) => process.ownerAgentId === row.id).map((process) => [process.title, labelOf('processStatus', process.status)]), 'Aucun processus')
        + table('Étapes confiées', ['Étape', 'Processus', 'Type'], stepLines(rows.steps.filter((step) => step.ownerAgentId === row.id)), 'Aucune étape')
        + table('Tâches', ['Tâche', 'Statut', 'Priorité'], rows.tasks.filter((task) => task.ownerAgentId === row.id).map((task) => [task.title, labelOf('taskStatus', task.status), labelOf('priority', task.priority)]), 'Aucune tâche')],
      software: (row) => [[`Catégorie : ${row.category || '-'}`],
        paragraph('Description', row.description) + paragraph('Documentation', idList(row.documentationLinks).join(' | '))
        + table('Procédures', ['Procédure', 'Périmètre'], rows.procedures.filter((procedure) => cites(procedure, 'linkedSoftwareIds', row.id)).map((procedure) => [procedure.title, procedure.scope]), 'Aucune procédure')
        + table('Étapes', ['Étape', 'Processus', 'Type'], stepLines(rows.steps.filter((step) => cites(step, 'linkedSoftwareIds', row.id))), 'Aucune étape')
        + table('Tâches', ['Tâche', 'Statut'], rows.tasks.filter((task) => cites(task, 'linkedSoftwareIds', row.id)).map((task) => [task.title, labelOf('taskStatus', task.status)]), 'Aucune tâche')],
      contingencyPlan: (row) => {
        const facts = planFacts(row);
        return [[`Code : ${row.code || '-'}`], table('Informations générales', ['Information', 'Valeur'], facts, '') + paragraph('Description', row.description) + paragraph('Quand le déclencher', row.triggerConditions) + paragraph('Impacts', row.impacts)
          + planParts(row.id).map(([title, heads, lines, empty]) => table(`${title} (${lines.length})`, heads, title === 'Actions' ? lines : lines.slice(0, 10), empty)).join('')];
      }
    };

    const planFacts = (plan) => [
      ['Version', plan.version || 1], ['Statut', labelOf('planStatus', plan.status)], ['Criticité', labelOf('level', plan.criticality)], ['Responsable', nameOf('agent', plan.ownerAgentId)], ['Suppléant', nameOf('agent', plan.backupAgentId)],
      ['Service', nameOf('service', plan.serviceId)], ['Processus', nameOf('process', plan.processId)], ['Logiciel', nameOf('software', plan.softwareId)], ['Périmètre', plan.scope], ['Préparation', `${flow.readinessOf(plan)} %`], ['Dernière revue', plan.lastReviewDate], ['Dernier test', plan.lastTestDate]
    ];
    const planParts = (planId) => [
      ['Actions', ['Rang', 'Action', 'Responsable', 'Statut'], flow.actionsOf(planId).map((action, index) => [index + 1, action.title, nameOf('agent', action.ownerAgentId), labelOf('actionStatus', action.status)]), 'Aucune action'],
      ['Déclenchements', ['Début', 'Statut', 'Par', 'Fin'], flow.partsOf('contingencyActivations', planId).sort((a, b) => Number(b.startedAt) - Number(a.startedAt))
        .map((item) => [readTime(item.startedAt), item.status === 'active' ? 'En cours' : 'Clos', flow.userName(item.initiatorUserId), readTime(item.endedAt || item.closedAt)]), 'Jamais déclenché'],
      ['Exercices', ['Date', 'Résultat', 'Notes'], flow.exercisesOf(planId).map((item) => [item.exerciseDate, labelOf('exerciseResult', item.result), item.notes || item.findings]), 'Aucun exercice'],
      ['Revues', ['Date', 'Prochaine revue', 'Constats'], flow.reviewsOf(planId).map((item) => [item.reviewDate, item.nextReviewDate, item.findings]), 'Aucune revue']
    ];

    function printSheet(kind, id) {
      const name = nameOf(kind, id);
      const [facts, body] = SHEETS[kind](flow.get(kind, id));
      print(page(name, `<h1>${escapeHtml(name)}</h1><p class="meta">${escapeHtml([`Export du ${new Date().toLocaleString('fr-FR')}`, ...facts].join(' | '))}</p>${body}`), notify);
    }

    /** « Et si ? » sur papier : une page par service, à garder hors de l'ordinateur. */
    function printImpacts(missing, duration) {
      const title = flow.missingName(missing);
      print(page(title, flow.byService(flow.impactsOf(missing)).map(([service, impacts, agents]) => `<section><h1>${escapeHtml(title)}</h1><p class="meta">${escapeHtml(`${service} | Prévu pour ${duration.toLowerCase()} | Imprimé le ${new Date().toLocaleDateString('fr-FR')}`)}</p>
        ${table('À faire', ['Étape', 'Pendant ce temps', 'Délai'], impacts.map(({ step, solution, fallback, why }) => [step.title, [solution || `${why} Rien n’est prévu : prévenir le responsable.`.trim(), ...idList(fallback?.steps).map((line, index) => `${index + 1}. ${line}`)].join('\n'), flow.waitText(step)]), '')}
        ${[...new Set(impacts.map(({ fallback }) => fallback))].filter((procedure) => procedure?.wikiBodyHtml).map((procedure) => `<h2>${escapeHtml(procedure.title)}</h2>${sanitizeHtml(procedure.wikiBodyHtml)}`).join('')}
        ${table('Qui appeler', ['Nom', 'Téléphone'], agents.map((agent) => [agent.displayName, [agent.phoneInternal, agent.phoneMobile, agent.phoneFixed].filter(Boolean).join(', ')]), 'Personne d’autre')}
        ${table('À reporter au retour', ['Dossier', 'Ce qui a été fait', 'Reporté le'], Array(10).fill(['\n', ' ', ' ']), '')}</section>`).join(''),
      `<style>${SHEET_CSS} section{break-after:page} section:last-child{break-after:auto} td{white-space:pre-line;vertical-align:top}</style>`), notify);
    }

    function savePlan(id) {
      const plan = flow.get('contingencyPlan', id);
      saveCsv(`plan-contingence-${plan.code || plan.id}`, [
        ['Plan de contingence', plan.title], ['Code', plan.code], ...planFacts(plan), ['Description', plan.description], ['Quand le déclencher', plan.triggerConditions], ['Impacts', plan.impacts],
        ...planParts(id).flatMap(([title, heads, lines]) => [[], [title], heads, ...lines])
      ]);
    }

    // --- Vue affichée, en PDF -----------------------------------------------------------------------------------------

    /** Copie d'une partie de l'écran avec ses styles, sans ses commandes. `orientation` : auto, portrait ou landscape. */
    function printView(title, element, orientation = 'auto') {
      const isWide = element.scrollWidth / Math.max(1, element.scrollHeight) > 0.9;
      const copy = element.cloneNode(true);
      copy.querySelectorAll('.project-icon-btn, .project-tools').forEach((node) => node.remove());
      copy.querySelectorAll('details').forEach((node) => { node.open = true; });
      copy.style.zoom = '1';
      const styles = [...document.querySelectorAll('link[rel="stylesheet"], style')].map((node) => (node.href ? `<link rel="stylesheet" href="${escapeHtml(node.href)}">` : node.outerHTML)).join('');
      const size = orientation === 'auto' ? (isWide ? 'landscape' : 'portrait') : orientation;
      print(page(title, `<h1>${escapeHtml(title)}</h1><p class="meta">Export du ${new Date().toLocaleString('fr-FR')}</p><div class="project-screen list-screen">${copy.outerHTML}</div>`,
        `${styles}<style>${SHEET_CSS} body{background:#fff;overflow:visible;height:auto} @page{size:A4 ${size};margin:9mm}</style>`), notify);
    }

    // --- Fichiers -----------------------------------------------------------------------------------------------------

    const governance = () => rows.processes.map((process) => {
      const { requiredLevels, level, requiredRoleIds, mode, levelRules, approvers } = flow.validationOf(process);
      return {
        processId: process.id, title: process.title || '', status: process.status || 'draft', serviceId: process.serviceId || '', ownerAgentId: process.ownerAgentId || '', requiredLevels, approvedLevel: level, requiredRoleIds, mode, levelRules,
        approverCount: approvers.length, updatedAt: Number(process.updatedAt || process.createdAt || 0)
      };
    });

    const FILES = {
      model: {
        json: () => saveJson(`workflow-model-${stamp()}`, { schemaVersion: 2, ...Object.fromEntries(['communities', 'services', 'groups', 'agents', 'roles', 'processes', 'steps', 'flows', 'templates', 'tasks', 'procedures', 'software', 'jobTitles', 'metrics'].map((key) => [key, rows[key]])) })
      },
      governance: {
        json: () => saveJson(`workflow-governance-${stamp()}`, { processes: governance(), permissions: { assignments: rows.permissionAssignments, requests: rows.permissionRequests, reviews: rows.permissionReviews }, metrics: rows.metrics }),
        csv: () => saveCsv(`workflow-governance-${stamp()}`, [
          ['kind', 'id', 'title', 'status', 'serviceId', 'ownerAgentId', 'requiredLevels', 'approvedLevel', 'mode', 'requiredRoleIds', 'levelRules', 'approverCount', 'updatedAt'],
          ...governance().map((row) => ['process', row.processId, row.title, row.status, row.serviceId, row.ownerAgentId, row.requiredLevels, row.approvedLevel, row.mode, row.requiredRoleIds.join('|'), JSON.stringify(row.levelRules), row.approverCount, isoOf(row.updatedAt)]),
          ...rows.permissionAssignments.map((row) => ['permission_assignment', row.id, row.profileName || row.profileId, row.status, row.softwareId, row.beneficiaryId, '', '', '', row.beneficiaryType, '', '', isoOf(row.updatedAt, row.createdAt)]),
          ...rows.permissionRequests.map((row) => ['permission_request', row.id, row.profileName || row.profileId, row.status, row.softwareId, row.beneficiaryId, '', '', row.action, row.beneficiaryType, '', '', isoOf(row.updatedAt, row.requestedAt)]),
          ...rows.permissionReviews.map((row) => ['permission_review', row.id, row.assignmentId, row.decision || 'pending', row.softwareId, row.reviewerUserId, '', '', '', '', row.reviewDate, '', isoOf(row.updatedAt, row.createdAt)])
        ])
      },
      synthesis: {
        csv: () => saveCsv(`workflow-synthesis-${stamp()}`, [
          ['processId', 'processTitle', 'service', 'owner', 'status', 'stepCount', 'flowCount', 'taskCount', 'unassignedStepCount', 'softwareCount', 'approvalLevel', 'approvalRequiredLevels', 'updatedAt'],
          ...rows.processes.map((process) => {
            const steps = flow.stepsOf(process.id);
            const { level, requiredLevels } = flow.validationOf(process);
            return [process.id, process.title, nameOf('service', process.serviceId) || process.serviceId, nameOf('agent', process.ownerAgentId) || process.ownerAgentId, process.status || 'draft', steps.length, flow.flowsOf(process.id).length,
              rows.tasks.filter((task) => task.processId === process.id).length, steps.filter((step) => !flow.isAssigned(step)).length, idList(steps.flatMap((step) => idList(step.linkedSoftwareIds))).length, level, requiredLevels, isoOf(process.updatedAt)];
          })
        ])
      }
    };

    /** Accès par logiciel ; `keeps(row)` suit les filtres de l'écran. */
    function saveAccess(keeps) {
      const [accesses, requests, reviews] = [rows.permissionAssignments, rows.permissionRequests, rows.permissionReviews.map((review) => ({ ...rows.permissionAssignments.find((access) => access.id === review.assignmentId), ...review }))].map((list) => list.filter(keeps));
      const count = (list, softwareId, test) => list.filter((row) => (row.softwareId || '') === softwareId && test(row)).length;
      const softwareIds = [...new Set([...accesses, ...requests, ...reviews].map((row) => row.softwareId || ''))];
      saveCsv(`workflow-permissions-matrix-${stamp()}`, [
        ['softwareId', 'softwareName', 'activeAssignments', 'reviewDueAssignments', 'expiredAssignments', 'revokedAssignments', 'submittedRequests', 'approvedRequests', 'pendingReviews'],
        ...softwareIds.map((id) => [id, nameOf('software', id) || id || 'Logiciel non référencé', count(accesses, id, ({ status }) => status === 'active'), count(accesses, id, ({ status }) => status === 'review_due'), count(accesses, id, flow.isExpired),
          count(accesses, id, flow.isRevoked), count(requests, id, ({ status }) => status === 'submitted'), count(requests, id, ({ status }) => status === 'approved'), count(reviews, id, ({ decision }) => (decision || 'pending') === 'pending')])
          .sort((a, b) => a[1].localeCompare(b[1], 'fr'))
      ]);
    }

    return { printSheet, printImpacts, savePlan, printView, saveAccess, saveFile: (content, format) => FILES[content][format](), hasSheet: (kind) => kind in SHEETS };
  }

  global.TaskMDAWorkflowExports = { createModule };
}(window));

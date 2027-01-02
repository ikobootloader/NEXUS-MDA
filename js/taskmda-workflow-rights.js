/**
 * Droits de l'auteur d'un changement de Workflow, de l'État du SI, d'une thématique ou d'un réglage d'équipe, vérifiés à la
 * réception. Les règles sont celles de l'écran, et seul compte ce que le changement modifie vraiment sur ce poste.
 * - Administrateur, et personne dont la fiche d'agent, reliée à son compte, permet de modifier Workflow : tout.
 * - Les autres : leur propre fiche d'agent sans ses droits, l'accord attendu d'eux sur un processus, le lien d'une tâche vers
 *   Workflow, une thématique nouvelle, et la trace de leurs gestes.
 * Ce que quelqu'un a fait tant qu'il en avait le droit reste valable ensuite.
 */
(function (global) {
  'use strict';

  const OWN_AGENT_FIELDS = ['displayName', 'title', 'titleRefId', 'email', 'canEditWorkflow'];
  const PLACE_FIELDS = ['roleIds', 'groupIds', 'serviceId', 'serviceIds', 'communityId', 'communityIds', 'managerAgentId'];
  const isBlank = (value) => !value || (Array.isArray(value) && !value.length);
  const userOf = (agent) => String(agent?.metadata?.userId || '');
  /** Date la plus récente qu'annonce un changement : antidater une partie seulement ne sert à rien. */
  const timeOf = ({ createdAt, updatedAt, entity }) => Math.max(...[createdAt, updatedAt, entity?.updatedAt, ...Object.values(entity?.fieldTimes || {})].map((time) => Number(time) || 0));

  /**
   * - `wasManager(userId, time)` : administrateur ou super-administrateur, aujourd'hui ou à cette date ;
   * - `isUnconfirmed(userId)` : personne nouvelle, que l'administrateur n'a pas encore confirmée ; `read(storeName)` : fiches de ce poste ;
   * - `readFormer()`, `saveFormer(former)` : `{ userId: date }`, jusqu'à quand une personne a pu modifier Workflow.
   */
  function createModule(opts) {
    const { canAgentEditWorkflow, listRoleIds, readValidation } = global.TaskMDAWorkflow;

    /** Fiches reliées à ce compte qui permettent de modifier Workflow. */
    const listEditorAgents = async (userId) => (await opts.read('workflowAgents')).filter((agent) => userOf(agent) === userId && canAgentEditWorkflow(agent));

    /** À appeler quand une fiche d'agent vient de changer ou de disparaître (`after` nul). */
    async function noteAgent(before, after, time) {
      const editorOf = (agent) => (agent && canAgentEditWorkflow(agent) ? userOf(agent) : '');
      const former = editorOf(before);
      if (!former || former === editorOf(after) || (await listEditorAgents(former)).length) return;
      const known = await opts.readFormer();
      if (!(known[former] >= time)) await opts.saveFormer({ ...known, [former]: time });
    }

    async function canEdit(userId, time) {
      if (!userId) return false;
      if (opts.wasManager(userId, time)) return true;
      if (await opts.isUnconfirmed(userId)) return false;
      const until = (await opts.readFormer())[userId] || 0;
      // L'historique est relu à chaque ouverture : une fiche supprimée y reparaît un instant, sans rendre le droit retiré.
      return time <= until || (await listEditorAgents(userId)).some((agent) => Number(agent.updatedAt || agent.createdAt || 0) > until);
    }

    /** Sa propre fiche : nom, fonction, adresse. Ni ses droits, ni sa place dans l'organisation. */
    function isOwnAgent(fields, before, after, userId) {
      if (!after || userOf(after) !== userId || canAgentEditWorkflow(after) !== (!!before && canAgentEditWorkflow(before))) return false;
      return before ? userOf(before) === userId && fields.every((field) => OWN_AGENT_FIELDS.includes(field)) : PLACE_FIELDS.every((field) => isBlank(after[field]));
    }

    /** Accord ou refus d'une personne qui tient un rôle demandé, au niveau en cours. */
    async function isOwnApproval(fields, before, after, userId) {
      if (before?.status !== 'review' || !after || !fields.every((field) => ['status', 'validation'].includes(field))) return false;
      const [was, is] = [readValidation(before), readValidation(after)];
      const rulesOf = ({ requiredLevels, requiredRoleIds, levelRules }) => JSON.stringify([requiredLevels, requiredRoleIds, levelRules]);
      if (rulesOf(was) !== rulesOf(is)) return false;
      const { requiredRoleIds } = was.levelRules[Math.min(was.requiredLevels, was.level + 1) - 1];
      const roleIds = listRoleIds(await opts.read('workflowAgents'), await opts.read('workflowRoles'), userId);
      if (!(requiredRoleIds.length ? roleIds.some((id) => requiredRoleIds.includes(id)) : roleIds.length)) return false;
      if (after.status === 'draft') return !is.level && !is.approvers.length;
      const known = new Set(was.approvers.map((entry) => JSON.stringify(entry)));
      return is.approvers.every((entry) => known.has(JSON.stringify(entry)) || entry.byUserId === userId)
        && is.level <= was.level + 1 && (after.status === 'review' || (after.status === 'published' && is.level >= is.requiredLevels));
    }

    async function isOpenToAll({ entityType, entityId, byUserId }, fields, before, after) {
      switch (entityType) {
        case 'global_theme': return !!after;
        case 'audit': case 'history': return !before && after?.byUserId === byUserId;
        case 'job_title': return !before && /^wf-job-title-default-/.test(entityId) && after?.metadata?.source === 'default_seed';
        case 'task': return !!before && !!after && fields.every((field) => field === 'linkedGlobalTaskIds');
        case 'agent': return isOwnAgent(fields, before, after, byUserId);
        case 'process': return isOwnApproval(fields, before, after, byUserId);
        default: return false;
      }
    }

    /** Droit qui manque à l'auteur, `admin` ou `editor`, ou `null`. `state` : `{ record, deletedAt }`, cette fiche sur ce poste. */
    async function findProblem(change, state) {
      const { record, changed } = global.TaskMDARecordMerge.applyChange(state, change);
      if (!changed.length) return null;
      const [userId, time] = [String(change.byUserId || ''), timeOf(change)];
      if (change.entityType === 'team_setting') return opts.wasManager(userId, time) ? null : 'admin';
      if (await canEdit(userId, time)) return null;
      const fields = [...new Set(changed.map(({ id }) => id.split(/[/#]/)[0]))];
      return await isOpenToAll(change, fields, state.record, record) ? null : change.entityType === 'global_theme' ? 'admin' : 'editor';
    }

    return { findProblem, noteAgent };
  }

  global.TaskMDAWorkflowRights = { createModule, timeOf };
}(window));

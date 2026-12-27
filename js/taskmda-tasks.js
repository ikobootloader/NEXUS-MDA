(function initTaskMdaTasksModule(global) {
  'use strict';

  // En-tête, valeur et largeur de chaque colonne.
  const COLUMNS = [
    ['annee', (row, year) => year, 8], ['source', ({ source }) => source, 14], ['projet', ({ projectName }) => projectName, 26], ['task_id', ({ taskId }) => taskId, 18],
    ['titre', ({ title }) => title, 36], ['statut', ({ status }) => status, 12], ['urgence', ({ urgency }) => urgency, 10], ['responsable', ({ assignee }) => assignee, 24],
    ['groupe', ({ groupName }) => groupName, 24], ['thematique', ({ theme }) => theme, 20], ['date_demande', ({ requestDate }) => requestDate, 20], ['date_limite', ({ dueDate }) => dueDate, 20],
    ['date_accomplie', ({ completedAt }) => completedAt, 20], ['archivee', ({ archived }) => archived, 10], ['visibilite', ({ visibility }) => visibility, 14], ['description', ({ description }) => description, 60]
  ];

  async function exportCompletedTasksYearXlsx(rows, year, fileBaseName) {
    await global.loadLibrary('excel');
    const { utils, writeFile } = global.XLSX;
    const worksheet = utils.aoa_to_sheet([COLUMNS.map(([name]) => name), ...rows.map((row) => COLUMNS.map(([, read]) => read(row, year)))]);
    worksheet['!autofilter'] = { ref: worksheet['!ref'] };
    worksheet['!cols'] = COLUMNS.map(([, , wch]) => ({ wch }));
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook, worksheet, 'Tâches accomplies');
    const filename = `${fileBaseName}_${year}_${global.TaskMDACoreUtils.formatExportDateTag().replace('_', '-')}.xlsx`;
    writeFile(workbook, filename);
    return filename;
  }

  global.TaskMDATasks = {
    exportCompletedTasksYearXlsx
  };
}(window));

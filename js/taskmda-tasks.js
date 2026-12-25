(function initTaskMdaTasksModule(global) {
  'use strict';

  function formatExportDateTag(dateValue) {
    const coreFormatExportDateTag = global.TaskMDACoreUtils?.formatExportDateTag;
    if (typeof coreFormatExportDateTag === 'function') {
      return String(coreFormatExportDateTag(dateValue)).replace('_', '-');
    }
    const date = dateValue instanceof Date ? dateValue : new Date(dateValue || Date.now());
    const yyyy = String(date.getFullYear());
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    const hh = String(date.getHours()).padStart(2, '0');
    const mi = String(date.getMinutes()).padStart(2, '0');
    return `${yyyy}${mm}${dd}-${hh}${mi}`;
  }

  function buildCompletedTasksYearWorkbook(rows, year) {
    if (!global.XLSX || !global.XLSX.utils) return null;
    const list = Array.isArray(rows) ? rows : [];
    const sheetRows = list.map((row) => ({
      annee: Number(year) || '',
      source: String(row?.source || ''),
      projet: String(row?.projectName || ''),
      task_id: String(row?.taskId || ''),
      titre: String(row?.title || ''),
      statut: String(row?.status || ''),
      urgence: String(row?.urgency || ''),
      responsable: String(row?.assignee || ''),
      groupe: String(row?.groupName || ''),
      thematique: String(row?.theme || ''),
      date_demande: String(row?.requestDate || ''),
      date_limite: String(row?.dueDate || ''),
      date_accomplie: String(row?.completedAt || ''),
      archivee: String(row?.archived || ''),
      visibilite: String(row?.visibility || ''),
      description: String(row?.description || '')
    }));
    const headers = [
      'annee',
      'source',
      'projet',
      'task_id',
      'titre',
      'statut',
      'urgence',
      'responsable',
      'groupe',
      'thematique',
      'date_demande',
      'date_limite',
      'date_accomplie',
      'archivee',
      'visibilite',
      'description'
    ];
    const workbook = global.XLSX.utils.book_new();
    const worksheet = global.XLSX.utils.json_to_sheet(sheetRows, { header: headers });
    worksheet['!autofilter'] = { ref: `A1:P${Math.max(1, sheetRows.length + 1)}` };
    worksheet['!cols'] = [
      { wch: 8 }, { wch: 14 }, { wch: 26 }, { wch: 18 },
      { wch: 36 }, { wch: 12 }, { wch: 10 }, { wch: 24 },
      { wch: 24 }, { wch: 20 }, { wch: 20 }, { wch: 20 },
      { wch: 20 }, { wch: 10 }, { wch: 14 }, { wch: 60 }
    ];
    global.XLSX.utils.book_append_sheet(workbook, worksheet, 'Tâches accomplies');
    return workbook;
  }

  function exportCompletedTasksYearXlsx(rows, year, fileBaseName) {
    const workbook = buildCompletedTasksYearWorkbook(rows, year);
    if (!workbook || !global.XLSX || typeof global.XLSX.writeFile !== 'function') return '';
    const safeBase = String(fileBaseName || 'taskmda_taches_accomplies').trim() || 'taskmda_taches_accomplies';
    const filename = `${safeBase}_${Number(year) || 'annee'}_${formatExportDateTag(Date.now())}.xlsx`;
    global.XLSX.writeFile(workbook, filename);
    return filename;
  }

  global.TaskMDATasks = {
    buildCompletedTasksYearWorkbook,
    exportCompletedTasksYearXlsx
  };
}(window));

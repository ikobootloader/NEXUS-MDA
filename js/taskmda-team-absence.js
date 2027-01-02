/**
 * Verrouillage après une absence. Ce qui était en cours de saisie est gardé, chiffré, et rouvert à la session suivante.
 *
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

const ABSENCE_NOTE = 'taskmda_absence_lock';
const TYPED_ROW = 'unfinishedTyping';
const ABSENCE_CHECK_MS = 30000;
const ABSENCE_CLOSE_MS = 20000;
const ABSENCE_BUSY_MS = 600000;
let lastActivity = 0;
let isLockingSession = false;
let presence = null; // présence devant l'ordinateur, lue par Chrome si la personne l'autorise

/** Un geste après le délai verrouille aussi : au réveil de l'ordinateur, il arrive avant la vérification suivante. */
function noteActivity() {
  if (Date.now() - lastActivity >= viewOptions.ui.lockMinutes * 60000) void lockAfterAbsence();
  else lastActivity = Date.now();
}

function checkAbsence() {
  const isPresent = presence?.userState === 'active' && presence.screenState === 'unlocked';
  const isOver = Date.now() - lastActivity >= viewOptions.ui.lockMinutes * 60000;
  if (isPresent || isOver) noteActivity();
}

function startAbsenceWatch() {
  lastActivity = Date.now();
  ['pointerdown', 'pointermove', 'keydown', 'wheel'].forEach((type) => document.addEventListener(type, noteActivity, { capture: true, passive: true }));
  setInterval(checkAbsence, ABSENCE_CHECK_MS);
  void watchPresence().catch((error) => console.warn('[Absence] présence illisible', error));
}

const readPresenceRight = async () => ('IdleDetector' in window ? (await navigator.permissions.query({ name: 'idle-detection' })).state : 'denied');
const canAskPresence = async () => await readPresenceRight() === 'prompt';

async function watchPresence() {
  if (presence || await readPresenceRight() !== 'granted') return;
  const detector = new IdleDetector();
  await detector.start({ threshold: 60000 });
  presence = detector;
}

async function allowPresence() {
  await IdleDetector.requestPermission();
  await watchPresence();
  showToast(presence ? 'Travailler dans un autre logiciel ne verrouille plus NEXUS' : 'Autorisation refusée : rien ne change');
}

async function lockAfterAbsence() {
  if (isLockingSession) return;
  document.querySelectorAll('dialog[open]').forEach((dialog) => dialog.close());
  // Un enregistrement se termine : nouvel essai à la vérification suivante, mais un travail bloqué ne garde pas la session ouverte.
  if (loadingCounter > 0 && Date.now() - lastActivity < viewOptions.ui.lockMinutes * 60000 + ABSENCE_BUSY_MS) return;
  isLockingSession = true;
  try {
    // Un dossier partagé qui ne répond plus ne doit pas laisser la session ouverte.
    await Promise.race([keepTyped(), new Promise((resolve) => setTimeout(resolve, ABSENCE_CLOSE_MS))]);
  } catch (error) {
    console.error('[Absence] saisie non gardée', error);
  }
  sessionStorage.setItem(ABSENCE_NOTE, viewOptions.ui.lockMinutes);
  closeSession();
}

/** Fichier choisi sur le disque, pas encore enregistré : il ne se garde pas avec la saisie, et reste à joindre de nouveau. */
const isLocalFile = (item) => item instanceof File || item?.file instanceof File;

async function keepTyped() {
  const input = document.getElementById('message-input');
  const message = currentProjectId && coreUtils.htmlToText(input.innerHTML).trim() ? { projectId: currentProjectId, html: input.innerHTML } : null;
  await closeOtherSheets(null, { isAway: true });
  const sheet = window.TaskMDAUI.takeTyped();
  await window.TaskMDAUI.settleUndo();
  if (!message && !sheet) return;
  let hasLostFiles = false;
  const value = JSON.parse(JSON.stringify({ message, sheet }, (key, item) => {
    if (key === 'state') return null; // relu à la réouverture
    if (!Array.isArray(item) || !item.some(isLocalFile)) return item;
    hasLostFiles = true;
    return item.filter((file) => !isLocalFile(file));
  }));
  await putEncrypted('appSettings', { key: TYPED_ROW, value: { ...value, hasLostFiles }, updatedAt: Date.now() }, 'key');
}

/** Rouvre ce qui était en cours de saisie quand NEXUS s'est verrouillé. */
async function resumeTyped() {
  const typed = (await getDecrypted('appSettings', TYPED_ROW, 'key'))?.value;
  if (!typed) return;
  const { message, sheet, hasLostFiles } = typed;
  try {
    if (message) {
      await showProjectDetail(message.projectId);
      document.getElementById('message-input').innerHTML = sanitizeProjectDescriptionHtml(message.html);
    }
    if (sheet?.kind === 'content') await itemsRuntime.sheet.resumeContent(sheet.draft);
    else if (sheet) {
      const sheets = { task: taskSheetRuntime, project: projectSheetRuntime, item: itemsRuntime.sheet, feed: feedRuntime.sheet, side: sideSheet };
      await (sheet.kind === 'workflow' ? (await getWorkflowRuntime()).sheet : sheets[sheet.kind]).resume(sheet.draft);
    }
    await deleteFromStore('appSettings', TYPED_ROW);
    showToast(hasLostFiles ? 'Votre saisie est rouverte. Les fichiers sont à joindre de nouveau' : 'Votre saisie est rouverte', 6000);
  } catch (error) {
    console.error('[Absence] saisie non rouverte', error);
  }
}

/** Écran de mot de passe : dit pourquoi la session s'est fermée. */
function explainAbsenceLock() {
  const minutes = sessionStorage.getItem(ABSENCE_NOTE);
  sessionStorage.removeItem(ABSENCE_NOTE);
  if (minutes) document.getElementById('lockSub').textContent = `NEXUS s’est verrouillé après ${minutes} minutes d’absence. Entrez votre mot de passe pour reprendre.`;
}

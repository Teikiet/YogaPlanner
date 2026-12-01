import * as storage from './storage.js';
import * as library from './library.js';
import * as sequence from './sequence.js';
import { downloadSequencePdf } from './pdf.js';
import { buildExportPayload, downloadJson, exportFilename, readImportFile } from './importExport.js';
import './admin.js';

const byId = (id) => document.getElementById(id);

const els = {
  libraryGrid: byId('library-grid'),
  librarySearch: byId('library-search'),
  libraryCategory: byId('library-category'),
  libraryEmpty: byId('library-empty'),
  libraryCount: byId('library-count'),
  sequenceGrid: byId('sequence-grid'),
  sequenceEmpty: byId('sequence-empty'),
  sequenceCount: byId('sequence-count'),
  meta: byId('sequence-meta'),
  title: byId('seq-title'),
  teacher: byId('seq-teacher'),
  date: byId('seq-date'),
  description: byId('seq-description'),
  toasts: byId('toasts'),
  importFile: byId('import-file'),
  tabLibrary: byId('tab-library'),
  tabSequence: byId('tab-sequence'),
  dialogPdf: byId('dialog-pdf'),
  dialogUpload: byId('dialog-upload'),
  dialogOpen: byId('dialog-open'),
  dialogSave: byId('dialog-save'),
  dialogRename: byId('dialog-rename'),
  dialogConfirm: byId('dialog-confirm'),
};

let autosaveTimer = null;

function toast(message, tone = 'info') {
  const node = document.createElement('div');
  node.className = `toast toast--${tone}`;
  node.textContent = message;
  els.toasts.append(node);
  window.setTimeout(() => {
    node.classList.add('toast--leaving');
    window.setTimeout(() => node.remove(), 300);
  }, 4200);
}

function openDialog(dialog) {
  if (!dialog.open) dialog.showModal();
}

function confirmDialog({ title = 'Are you sure?', message = '', confirmLabel = 'Delete' } = {}) {
  const dialog = els.dialogConfirm;
  const ok = byId('confirm-ok');
  const cancel = byId('confirm-cancel');

  byId('confirm-title').textContent = title;
  byId('confirm-message').textContent = message;
  ok.textContent = confirmLabel;

  if (dialog.open) dialog.close();

  return new Promise((resolve) => {
    let answer = false;
    const onClose = () => {
      dialog.removeEventListener('close', onClose);
      resolve(answer);
    };

    dialog.addEventListener('close', onClose);
    ok.onclick = () => {
      answer = true;
      dialog.close();
    };
    cancel.onclick = () => {
      answer = false;
      dialog.close();
    };

    if (!dialog.open) dialog.showModal();
    cancel.focus();
  });
}

async function persistCurrentSequence() {
  const current = { ...sequence.getSequence(), id: storage.CURRENT_SEQUENCE_ID, updatedAt: Date.now() };
  await storage.put(storage.STORE_SEQUENCES, current);
}

function scheduleAutosave() {
  window.clearTimeout(autosaveTimer);
  autosaveTimer = window.setTimeout(() => {
    persistCurrentSequence().catch((error) => {
      console.error(error);
      toast('Could not autosave to this browser. Use Export to keep a copy.', 'error');
    });
  }, 400);
}

function setPanel(name) {
  const showLibrary = name === 'library';
  els.tabLibrary.classList.toggle('is-active', showLibrary);
  els.tabSequence.classList.toggle('is-active', !showLibrary);
  els.tabLibrary.setAttribute('aria-selected', String(showLibrary));
  els.tabSequence.setAttribute('aria-selected', String(!showLibrary));
  document.body.dataset.panel = showLibrary ? 'library' : 'sequence';
}

async function boot() {
  if (!window.jspdf || !window.Sortable) {
    await new Promise((resolve) => window.addEventListener('load', resolve, { once: true }));
  }

  if (!window.Sortable) {
    console.warn('SortableJS is unavailable; dragging is disabled but the up/down buttons still work.');
  }
  if (!window.jspdf) {
    console.warn('jsPDF is unavailable; PDF downloads will not work.');
  }

  await library.initLibrary(
    {
      grid: els.libraryGrid,
      search: els.librarySearch,
      category: els.libraryCategory,
      empty: els.libraryEmpty,
      count: els.libraryCount,
    },
    {
      onAddPose: (pose) => sequence.addPose(pose.id),
      onRenameCustomPose: (pose) => openRenameDialog(pose),
      onDeleteCustomPose: (pose) => requestDeleteCustomPose(pose),
      onCustomPosesChanged: () => sequence.refreshCards(),
      onBuiltInPosesChanged: () => sequence.refreshCards(),
    }
  );

  sequence.initSequence({
    elements: {
      grid: els.sequenceGrid,
      empty: els.sequenceEmpty,
      count: els.sequenceCount,
      meta: els.meta,
      title: els.title,
      teacher: els.teacher,
      date: els.date,
      description: els.description,
    },
    libraryGrid: els.libraryGrid,
    getPose: library.getPose,
    getPoseImageSrc: library.getPoseImageSrc,
    onChange: scheduleAutosave,
    requestDelete: confirmDialog,
    announce: (message) => toast(message),
    onPoseDrag: library.notePoseDrag,
  });

  await restoreCurrentSequence();
  bindToolbar();
  bindDialogs();
  bindTabs();
  setPanel('library');
}

async function restoreCurrentSequence() {
  try {
    const saved = await storage.get(storage.STORE_SEQUENCES, storage.CURRENT_SEQUENCE_ID);
    if (saved && Array.isArray(saved.items)) {
      sequence.setSequence(saved);
      if (saved.items.length) toast('Restored your last sequence.');
    }
  } catch (error) {
    console.error(error);
    toast('Could not read saved data from this browser.', 'error');
  }
}

function bindToolbar() {
  byId('btn-new').addEventListener('click', startNewSequence);
  byId('btn-save').addEventListener('click', openSaveDialog);
  byId('btn-open').addEventListener('click', openSavedDialog);
  byId('btn-export').addEventListener('click', exportBackup);
  byId('btn-import').addEventListener('click', () => els.importFile.click());
  byId('btn-pdf').addEventListener('click', () => {
    if (!sequence.getSequence().items.length) {
      toast('Add at least one pose before downloading a PDF.', 'error');
      return;
    }
    openDialog(els.dialogPdf);
  });

  els.importFile.addEventListener('change', importBackup);
  byId('btn-add-pose').addEventListener('click', openUploadDialog);
  byId('btn-browse-library').addEventListener('click', () => {
    setPanel('library');
    els.librarySearch.focus();
  });
}

async function startNewSequence() {
  const current = sequence.getSequence();
  const hasWork = current.items.length > 0 || current.title.trim() || current.description.trim();

  if (hasWork) {
    const confirmed = await confirmDialog({
      title: 'Start a new sequence?',
      message: 'This clears the current sequence. Save it first if you want to keep a copy.',
      confirmLabel: 'Start new',
    });
    if (!confirmed) return;
  }

  sequence.resetSequence();
  toast('Started a new sequence.');
}

function openSaveDialog() {
  byId('save-name').value = sequence.getSequence().title || 'Untitled sequence';
  openDialog(els.dialogSave);
  byId('save-name').focus();
  byId('save-name').select();
}

async function exportBackup() {
  const current = sequence.getSequence();
  try {
    const payload = buildExportPayload(current, library.getAllCustomPoses());
    downloadJson(payload, exportFilename(current));
    toast('Backup file downloaded.');
  } catch (error) {
    console.error(error);
    toast('Could not build the backup file.', 'error');
  }
}

async function importBackup(event) {
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!file) return;

  try {
    const { sequence: imported, customPoses } = await readImportFile(file);
    for (const pose of customPoses) {
      await storage.put(storage.STORE_CUSTOM_POSES, pose);
    }
    await library.reloadCustomPoses();
    sequence.setSequence({ ...imported, id: storage.CURRENT_SEQUENCE_ID });
    toast(`Imported "${imported.title || 'sequence'}" with ${imported.items.length} poses.`);
  } catch (error) {
    console.error(error);
    toast(error.message || 'That file could not be imported.', 'error');
  }
}

async function openSavedDialog() {
  await refreshSavedList();
  openDialog(els.dialogOpen);
}

async function refreshSavedList() {
  const list = byId('saved-list');
  list.replaceChildren();

  let entries = [];
  try {
    const all = await storage.getAll(storage.STORE_SEQUENCES);
    entries = all
      .filter((entry) => entry && entry.id !== storage.CURRENT_SEQUENCE_ID && Array.isArray(entry.items))
      .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  } catch (error) {
    console.error(error);
    toast('Could not read saved sequences.', 'error');
  }

  byId('saved-empty').hidden = entries.length > 0;
  for (const entry of entries) {
    list.append(createSavedRow(entry));
  }
}

function createSavedRow(entry) {
  const li = document.createElement('li');
  li.className = 'saved-item';

  const info = document.createElement('div');
  info.className = 'saved-item__info';

  const name = document.createElement('strong');
  name.textContent = entry.name || entry.title || 'Untitled sequence';

  const meta = document.createElement('span');
  const count = entry.items.length;
  const parts = [`${count} ${count === 1 ? 'pose' : 'poses'}`];
  if (entry.title) parts.push(entry.title);
  if (entry.date) parts.push(entry.date);
  if (entry.savedAt) parts.push(new Date(entry.savedAt).toLocaleDateString('en-US'));
  meta.textContent = parts.join(' · ');

  info.append(name, meta);

  const actions = document.createElement('div');
  actions.className = 'saved-item__actions';

  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'btn btn--small';
  open.textContent = 'Open';
  open.addEventListener('click', () => {
    const loaded = { ...entry, id: storage.CURRENT_SEQUENCE_ID };
    delete loaded.name;
    delete loaded.savedAt;
    delete loaded.updatedAt;
    sequence.setSequence(loaded);
    els.dialogOpen.close();
    setPanel('sequence');
    toast(`Opened "${entry.name || entry.title || 'sequence'}".`);
  });

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'btn btn--small btn--danger';
  del.textContent = 'Delete';
  del.addEventListener('click', async () => {
    const confirmed = await confirmDialog({
      title: 'Delete saved sequence?',
      message: `"${entry.name || entry.title || 'Untitled sequence'}" will be removed. The sequence you are editing is not affected.`,
      confirmLabel: 'Delete',
    });
    if (!confirmed) return;
    await storage.remove(storage.STORE_SEQUENCES, entry.id);
    await refreshSavedList();
    toast('Saved sequence deleted.');
  });

  actions.append(open, del);
  li.append(info, actions);
  return li;
}

function bindDialogs() {
  document.querySelectorAll('dialog [data-close]').forEach((button) => {
    button.addEventListener('click', () => button.closest('dialog').close());
  });

  const saveForm = byId('save-form');
  saveForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = byId('save-name').value.trim();
    if (!name) return;

    const entry = { ...sequence.getSequence(), id: storage.uid('seq'), name, savedAt: Date.now() };
    try {
      await storage.put(storage.STORE_SEQUENCES, entry);
      els.dialogSave.close();
      toast(`Saved "${name}".`);
    } catch (error) {
      console.error(error);
      toast('Could not save this sequence.', 'error');
    }
  });

  const pdfForm = byId('pdf-form');
  pdfForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(pdfForm);
    const submit = byId('pdf-submit');
    const current = sequence.getSequence();

    submit.disabled = true;
    submit.textContent = 'Preparing…';

    try {
      await downloadSequencePdf(current, library.getPoseMap(), {
        paper: String(data.get('paper') || 'a4'),
        layout: String(data.get('layout') || 'grid'),
      });
      els.dialogPdf.close();
      toast('PDF downloaded.');
    } catch (error) {
      console.error(error);
      toast(error.message || 'Could not build the PDF.', 'error');
    } finally {
      submit.disabled = false;
      submit.textContent = 'Generate PDF';
    }
  });

  const uploadForm = byId('upload-form');
  uploadForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const errorEl = byId('upload-error');
    const submit = byId('upload-submit');
    errorEl.hidden = true;
    submit.disabled = true;
    submit.textContent = 'Adding…';

    try {
      const pose = await library.addCustomPose(
        byId('upload-file').files && byId('upload-file').files[0],
        byId('upload-name').value
      );
      els.dialogUpload.close();
      toast(`Added "${pose.name}" to My Poses.`);
    } catch (error) {
      errorEl.textContent = error.message || 'Could not add that image.';
      errorEl.hidden = false;
    } finally {
      submit.disabled = false;
      submit.textContent = 'Add pose';
    }
  });

  const fileInput = byId('upload-file');
  const preview = byId('upload-preview');
  fileInput.addEventListener('change', () => {
    const file = fileInput.files && fileInput.files[0];
    if (preview.dataset.url) {
      URL.revokeObjectURL(preview.dataset.url);
      delete preview.dataset.url;
    }
    if (!file) {
      preview.hidden = true;
      preview.removeAttribute('src');
      return;
    }
    const url = URL.createObjectURL(file);
    preview.dataset.url = url;
    preview.src = url;
    preview.alt = `Preview of ${file.name}`;
    preview.hidden = false;
  });

  const renameForm = byId('rename-form');
  renameForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = byId('rename-name').value.trim();
    if (!renameTargetId || !name) return;

    try {
      await library.renameCustomPose(renameTargetId, name);
      els.dialogRename.close();
      sequence.refreshCards();
      toast('Pose renamed.');
    } catch (error) {
      console.error(error);
      toast(error.message || 'Could not rename that pose.', 'error');
    }
  });
}

let renameTargetId = null;

function openUploadDialog() {
  const form = byId('upload-form');
  form.reset();
  byId('upload-error').hidden = true;

  const preview = byId('upload-preview');
  if (preview.dataset.url) {
    URL.revokeObjectURL(preview.dataset.url);
    delete preview.dataset.url;
  }
  preview.hidden = true;
  preview.removeAttribute('src');

  openDialog(els.dialogUpload);
  byId('upload-name').focus();
}

function openRenameDialog(pose) {
  renameTargetId = pose.id;
  const input = byId('rename-name');
  input.value = pose.name;
  openDialog(els.dialogRename);
  input.focus();
  input.select();
}

async function requestDeleteCustomPose(pose) {
  const usage = sequence.getPoseUsage(pose.id);
  const message = usage
    ? `"${pose.name}" is used ${usage} ${usage === 1 ? 'time' : 'times'} in this sequence. Deleting it leaves ${usage === 1 ? 'that card' : 'those cards'} without an image.`
    : `"${pose.name}" will be removed from My Poses. This cannot be undone.`;

  const confirmed = await confirmDialog({
    title: `Delete "${pose.name}"?`,
    message,
    confirmLabel: 'Delete pose',
  });
  if (!confirmed) return;

  try {
    await library.deleteCustomPose(pose.id);
    toast(`Deleted "${pose.name}".`);
  } catch (error) {
    console.error(error);
    toast('Could not delete that pose.', 'error');
  }
}

function bindTabs() {
  els.tabLibrary.addEventListener('click', () => setPanel('library'));
  els.tabSequence.addEventListener('click', () => setPanel('sequence'));

  for (const tab of [els.tabLibrary, els.tabSequence]) {
    tab.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const next = tab === els.tabLibrary ? els.tabSequence : els.tabLibrary;
      setPanel(next === els.tabLibrary ? 'library' : 'sequence');
      next.focus();
    });
  }
}

boot().catch((error) => {
  console.error(error);
  toast(error && error.message ? error.message : 'The planner could not start.', 'error');
});



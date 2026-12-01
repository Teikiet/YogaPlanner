/**
 * Admin mode: publish poses straight to the repository with the GitHub Contents API.
 * No backend, no build step, no third-party scripts.
 */

import { POSES_PATH, POSES_DIR, REPO_OWNER, REPO_NAME, REPO_BRANCH } from './config.js';
import { GitHubError, verifyAccess, getFile, getFileSha, putFile, deleteFile } from './github.js';
import { applyPoseManifest, preparePoseImage } from './library.js';

const TOKEN_KEY = 'yogaPlannerAdminToken';

const state = {
  token: '',
  poses: [],
  categories: [],
  selectedId: '',
  previews: new Map(),
  pending: null,
  operationKey: '',
  selectedFile: null,
  previewUrl: '',
  busy: false,
  deleteArmed: false,
  filterQuery: '',
  filterMissing: false,
};

let els = null;

function byId(id) {
  return document.getElementById(id);
}

function collectElements() {
  const elements = {
    dialog: byId('dialog-admin'),
    link: byId('admin-link'),
    signin: byId('admin-signin'),
    signinForm: byId('admin-signin-form'),
    token: byId('admin-token'),
    remember: byId('admin-remember'),
    signinError: byId('admin-signin-error'),
    signinSubmit: byId('admin-signin-submit'),
    workspace: byId('admin-workspace'),
    status: byId('admin-status'),
    signout: byId('admin-signout'),
    count: byId('admin-count'),
    list: byId('admin-pose-list'),
    filter: byId('admin-filter'),
    filterMissing: byId('admin-filter-missing'),
    editorTitle: byId('admin-editor-title'),
    form: byId('admin-pose-form'),
    name: byId('admin-name'),
    sanskrit: byId('admin-sanskrit'),
    category: byId('admin-category'),
    newCategory: byId('admin-new-category'),
    credit: byId('admin-credit'),
    image: byId('admin-image'),
    imageHint: byId('admin-image-hint'),
    preview: byId('admin-preview'),
    formError: byId('admin-form-error'),
    reset: byId('admin-reset'),
    publish: byId('admin-publish'),
    remove: byId('admin-delete'),
    removeWarning: byId('admin-delete-warning'),
  };

  return Object.values(elements).every(Boolean) ? elements : null;
}

/* ---------- token storage ---------- */

function readStoredToken() {
  return window.sessionStorage.getItem(TOKEN_KEY) || window.localStorage.getItem(TOKEN_KEY) || '';
}

function storeToken(token, remember) {
  window.sessionStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(TOKEN_KEY);
  if (remember) window.localStorage.setItem(TOKEN_KEY, token);
  else window.sessionStorage.setItem(TOKEN_KEY, token);
}

function clearStoredToken() {
  window.sessionStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(TOKEN_KEY);
}

/* ---------- small helpers ---------- */

function slugify(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function uniqueId(poses, base) {
  const taken = new Set(poses.map((pose) => pose.id));
  if (!taken.has(base)) return base;
  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

function buildFilename(name, extension) {
  const taken = new Set(state.poses.map((pose) => pose.file));
  const stem = slugify(name) || 'pose';
  let stamp = Math.floor(Date.now() / 1000);
  let candidate = `${stem}-${stamp}.${extension}`;
  while (taken.has(candidate)) {
    stamp += 1;
    candidate = `${stem}-${stamp}.${extension}`;
  }
  return candidate;
}

function rawUrl(file) {
  return `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${REPO_BRANCH}/${POSES_DIR}/${file}`;
}

function notify(message, tone = 'info') {
  const container = byId('toasts');
  if (!container) return;
  const node = document.createElement('div');
  node.className = `toast toast--${tone}`;
  node.textContent = message;
  container.append(node);
  window.setTimeout(() => {
    node.classList.add('toast--leaving');
    window.setTimeout(() => node.remove(), 300);
  }, 5200);
}

function errorMessage(error) {
  if (error instanceof GitHubError) return error.message;
  return error && error.message ? error.message : 'Something went wrong.';
}

/* ---------- dialog plumbing ---------- */

function openAdmin() {
  if (!els.dialog.open) els.dialog.showModal();
  if (state.token) return;

  const stored = readStoredToken();
  if (stored) {
    els.remember.checked = Boolean(localStorage.getItem(TOKEN_KEY));
    autoSignIn(stored);
    return;
  }
  showSignIn('');
}

function closeAdmin() {
  if (els.dialog.open) els.dialog.close();
}

function initAdmin() {
  els = collectElements();
  if (!els) return;

  els.link.addEventListener('click', (event) => {
    event.preventDefault();
    if (window.location.hash !== '#admin') window.history.replaceState(null, '', '#admin');
    openAdmin();
  });

  window.addEventListener('hashchange', () => {
    if (window.location.hash === '#admin') openAdmin();
  });

  els.dialog.addEventListener('close', () => {
    disarmDelete();
    if (window.location.hash === '#admin') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  });

  els.signinForm.addEventListener('submit', onSignIn);
  els.signout.addEventListener('click', signOut);
  els.form.addEventListener('submit', onPublish);
  els.reset.addEventListener('click', () => resetForm());
  els.category.addEventListener('change', () => toggleNewCategory());
  els.image.addEventListener('change', onImageChange);
  els.remove.addEventListener('click', onDelete);

  els.filter.addEventListener('input', () => {
    state.filterQuery = els.filter.value;
    renderList();
  });
  els.filterMissing.addEventListener('change', () => {
    state.filterMissing = els.filterMissing.checked;
    renderList();
  });

  if (window.location.hash === '#admin') openAdmin();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAdmin, { once: true });
} else {
  initAdmin();
}

/* ---------- sign in ---------- */

function showSignIn(message = '') {
  els.signin.hidden = false;
  els.workspace.hidden = true;
  if (message) {
    els.signinError.textContent = message;
    els.signinError.hidden = false;
  } else {
    els.signinError.textContent = '';
    els.signinError.hidden = true;
  }
}

function setSignInBusy(busy) {
  els.signinSubmit.disabled = busy;
  els.signinSubmit.textContent = busy ? 'Checking…' : 'Sign in';
}

async function onSignIn(event) {
  event.preventDefault();
  const token = els.token.value.trim();
  if (!token) return;

  setSignInBusy(true);
  els.signinError.hidden = true;
  try {
    const repo = await verifyAccess(token);
    state.token = token;
    storeToken(token, els.remember.checked);
    els.token.value = '';
    await enterWorkspace(repo);
  } catch (error) {
    state.token = '';
    clearStoredToken();
    showSignIn(errorMessage(error));
  } finally {
    setSignInBusy(false);
  }
}

async function autoSignIn(token) {
  setSignInBusy(true);
  try {
    const repo = await verifyAccess(token);
    state.token = token;
    await enterWorkspace(repo);
  } catch (error) {
    clearStoredToken();
    state.token = '';
    showSignIn(errorMessage(error));
  } finally {
    setSignInBusy(false);
  }
}

async function enterWorkspace(repo) {
  els.signin.hidden = true;
  els.workspace.hidden = false;

  const canPush = repo && repo.permissions && repo.permissions.push === false ? ' This token may not be able to publish.' : '';
  setStatus(`Signed in to ${REPO_OWNER}/${REPO_NAME} (${REPO_BRANCH}).${canPush}`);

  try {
    await loadManifest();
  } catch (error) {
    if (error instanceof GitHubError && [401, 403, 404].includes(error.status)) {
      clearStoredToken();
      state.token = '';
      showSignIn(error.message);
      return;
    }
    setStatus(errorMessage(error));
    notify(errorMessage(error), 'error');
    return;
  }

  resetForm();
  els.name.focus();
}

async function loadManifest() {
  const file = await getFile(POSES_PATH, state.token);

  let data;
  try {
    data = JSON.parse(file.text || '[]');
  } catch (error) {
    throw new Error('poses/poses.json on GitHub is not valid JSON.');
  }
  if (!Array.isArray(data)) throw new Error('poses/poses.json on GitHub is not an array.');

  state.poses = data;
  state.categories = [...new Set(data.map((pose) => pose.category).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b)
  );
  renderList();
}

function signOut() {
  clearStoredToken();
  state.token = '';
  state.poses = [];
  state.previews.clear();
  state.pending = null;
  disarmDelete();
  els.token.value = '';
  showSignIn('');
}

/* ---------- list and categories ---------- */

function visiblePoses() {
  const query = state.filterQuery.trim().toLowerCase();
  return state.poses.filter((pose) => {
    if (state.filterMissing && pose.file) return false;
    if (!query) return true;
    return [pose.name, pose.sanskrit, pose.category].some((value) =>
      String(value || '').toLowerCase().includes(query)
    );
  });
}

function renderList() {
  els.list.replaceChildren();

  const visible = visiblePoses();
  els.count.textContent = `Showing ${visible.length} of ${state.poses.length} poses`;

  for (const pose of visible) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'admin-pose__button';
    button.setAttribute('aria-pressed', String(pose.id === state.selectedId));

    const preview = state.previews.get(pose.file) || (pose.file ? rawUrl(pose.file) : '');
    let thumb;
    if (preview) {
      thumb = document.createElement('img');
      thumb.src = preview;
      thumb.alt = pose.name;
      thumb.loading = 'lazy';
    } else {
      thumb = document.createElement('span');
      thumb.className = 'admin-pose__noimage';
      thumb.textContent = 'No image';
    }

    const text = document.createElement('span');
    text.className = 'admin-pose__text';
    const name = document.createElement('strong');
    name.textContent = pose.name;
    const sub = document.createElement('span');
    sub.textContent = pose.sanskrit || pose.file || 'No image yet';
    text.append(name, sub);

    const badge = document.createElement('span');
    badge.className = 'admin-pose__category';
    badge.textContent = pose.category || 'Other';

    button.append(thumb, text, badge);
    button.addEventListener('click', () => {
      if (!state.busy) selectPose(pose.id);
    });

    item.append(button);
    els.list.append(item);
  }
}

function renderCategoryOptions(selected = '') {
  const categories = [...state.categories];
  if (selected && !categories.includes(selected)) categories.unshift(selected);

  els.category.replaceChildren();
  for (const category of categories) {
    els.category.append(new Option(category, category));
  }
  els.category.append(new Option('New category…', '__new'));

  els.category.value = selected || categories[0] || '__new';
  toggleNewCategory();
}

function toggleNewCategory() {
  const isNew = els.category.value === '__new';
  els.newCategory.hidden = !isNew;
  if (isNew) els.newCategory.focus();
}

function currentCategory() {
  if (els.category.value === '__new') return els.newCategory.value.trim();
  return els.category.value;
}

/* ---------- editor ---------- */

function selectPose(poseId) {
  const pose = state.poses.find((entry) => entry.id === poseId);
  if (!pose) return;

  disarmDelete();
  state.selectedId = pose.id;
  state.operationKey = `edit:${pose.id}`;
  state.pending = null;
  clearSelectedFile();

  els.name.value = pose.name;
  els.sanskrit.value = pose.sanskrit || '';
  els.credit.value = pose.credit || '';
  renderCategoryOptions(pose.category);
  const preview = state.previews.get(pose.file) || (pose.file ? rawUrl(pose.file) : '');
  if (preview) showPreview(preview, pose.name);
  else hidePreview();
  els.imageHint.textContent = pose.file
    ? '(leave blank to keep the current image)'
    : '(choose a file to add an image)';
  els.editorTitle.textContent = `Edit pose: ${pose.name}`;
  els.remove.hidden = false;
  clearFormError();
  updatePublishLabel();
  renderList();
}

function resetForm() {
  disarmDelete();
  state.selectedId = '';
  state.operationKey = `add:${Date.now().toString(36)}`;
  state.pending = null;
  clearSelectedFile();

  els.form.reset();
  renderCategoryOptions('');
  els.imageHint.textContent = '(required)';
  hidePreview();
  els.editorTitle.textContent = 'Add a pose';
  els.remove.hidden = true;
  clearFormError();
  updatePublishLabel();
  renderList();
}

function clearSelectedFile() {
  if (state.previewUrl) {
    URL.revokeObjectURL(state.previewUrl);
    state.previewUrl = '';
  }
  if (els.image) els.image.value = '';
  state.selectedFile = null;
}

function onImageChange() {
  clearFormError();
  const file = els.image.files && els.image.files[0];

  if (!file) {
    state.selectedFile = null;
    const pose = state.poses.find((entry) => entry.id === state.selectedId);
    if (pose) showPreview(state.previews.get(pose.file) || rawUrl(pose.file), pose.name);
    else hidePreview();
    return;
  }

  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    showFormError('Choose a PNG, JPEG, or WebP image.');
    clearSelectedFile();
    return;
  }

  state.selectedFile = file;
  state.pending = null;
  if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
  state.previewUrl = URL.createObjectURL(file);
  showPreview(state.previewUrl, `Preview of ${file.name}`);
}

function showPreview(src, alt) {
  els.preview.src = src;
  els.preview.alt = alt || '';
  els.preview.hidden = false;
}

function hidePreview() {
  els.preview.removeAttribute('src');
  els.preview.alt = '';
  els.preview.hidden = true;
}

function showFormError(message) {
  els.formError.textContent = message;
  els.formError.hidden = false;
}

function clearFormError() {
  els.formError.textContent = '';
  els.formError.hidden = true;
}

function setStatus(text) {
  els.status.textContent = text;
}

function updatePublishLabel() {
  els.publish.textContent = state.selectedId ? 'Publish changes' : 'Publish';
}

function setBusy(busy) {
  state.busy = busy;
  els.publish.disabled = busy;
  els.reset.disabled = busy;
  els.remove.disabled = busy;
  els.signout.disabled = busy;
  els.publish.textContent = busy ? 'Publishing…' : state.selectedId ? 'Publish changes' : 'Publish';
}

function armDelete() {
  state.deleteArmed = true;
  els.remove.textContent = 'Confirm delete';
  els.removeWarning.hidden = false;
  els.removeWarning.textContent = 'Deleting removes this pose and its image. Saved sequences that use it will show a missing image.';
}

function disarmDelete() {
  state.deleteArmed = false;
  if (!els) return;
  els.remove.textContent = 'Delete this pose';
  els.removeWarning.hidden = true;
  els.removeWarning.textContent = '';
}

/* ---------- publishing ---------- */

function reusablePending() {
  return Boolean(state.pending && state.pending.operationKey === state.operationKey);
}

async function onPublish(event) {
  event.preventDefault();
  if (state.busy) return;
  clearFormError();

  const name = els.name.value.trim();
  const sanskrit = els.sanskrit.value.trim();
  const category = currentCategory();
  const credit = els.credit.value.trim();
  const editing = Boolean(state.selectedId);

  if (!name) {
    showFormError('Give the pose a name.');
    return;
  }
  if (!category) {
    showFormError('Choose a category or type a new one.');
    return;
  }
  if (!editing && !state.selectedFile && !reusablePending()) {
    showFormError('Choose an image for the new pose.');
    return;
  }

  setBusy(true);
  try {
    const message = await publish({ name, sanskrit, category, credit, editing });
    notify('Published. Live for everyone in about a minute.');
    setStatus(`Published: ${message}`);
  } catch (error) {
    showFormError(errorMessage(error));
    setStatus(errorMessage(error));
  } finally {
    setBusy(false);
  }
}

async function publish({ name, sanskrit, category, credit, editing }) {
  const pose = editing ? state.poses.find((entry) => entry.id === state.selectedId) : null;
  if (editing && !pose) throw new Error('That pose is no longer in the repository. Reload admin mode.');

  let imagePath = null;
  let imageDataUrl = null;

  if (reusablePending()) {
    imagePath = state.pending.path;
    imageDataUrl = state.pending.dataUrl;
    setStatus('Retrying with the image that was already uploaded…');
  } else if (state.selectedFile) {
    const prepared = await preparePoseImage(state.selectedFile);
    const filename = buildFilename(name, prepared.extension);

    await putFile({
      path: `${POSES_DIR}/${filename}`,
      base64: prepared.base64,
      message: `${editing ? 'Replace image' : 'Add pose'}: ${name}`,
      token: state.token,
    });

    imagePath = filename;
    imageDataUrl = prepared.dataUrl;
    state.pending = { operationKey: state.operationKey, path: filename, dataUrl: imageDataUrl };
    setStatus('Image uploaded. Updating poses.json…');
  }

  const message = editing
    ? imagePath
      ? `Replace image: ${name}`
      : `Edit pose: ${name}`
    : `Add pose: ${name}`;

  const { poses, context } = await commitManifest((arr, ctx) => {
    if (editing) {
      const entry = arr.find((item) => item.id === pose.id);
      if (!entry) {
        throw new Error('That pose was removed from the repository while you were editing. Reload admin mode.');
      }
      entry.name = name;
      entry.sanskrit = sanskrit;
      entry.category = category;
      if (credit) entry.credit = credit;
      else delete entry.credit;

      if (imagePath) {
        ctx.oldFile = entry.file;
        entry.file = imagePath;
      }
    } else {
      const id = uniqueId(arr, slugify(name) || 'pose');
      ctx.id = id;
      const entry = { id, name, sanskrit, file: imagePath, category };
      if (credit) entry.credit = credit;
      arr.push(entry);
    }
  }, message);

  if (context.oldFile && !poses.some((item) => item.file === context.oldFile)) {
    await removeImage(context.oldFile);
  }

  if (imagePath && imageDataUrl) state.previews.set(imagePath, imageDataUrl);

  state.poses = poses;
  state.categories = [...new Set(poses.map((item) => item.category).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b)
  );
  applyPoseManifest(poses, state.previews);
  state.pending = null;
  clearSelectedFile();

  const focusId = context.id || (pose ? pose.id : '');
  if (focusId) selectPose(focusId);
  else resetForm();

  return message;
}

async function commitManifest(mutate, message) {
  let lastError = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const file = await getFile(POSES_PATH, state.token);

    let poses;
    try {
      poses = JSON.parse(file.text || '[]');
    } catch (error) {
      throw new Error('poses/poses.json on GitHub is not valid JSON.');
    }
    if (!Array.isArray(poses)) throw new Error('poses/poses.json on GitHub is not an array.');

    const context = {};
    mutate(poses, context);

    try {
      await putFile({
        path: POSES_PATH,
        text: `${JSON.stringify(poses, null, 2)}\n`,
        sha: file.sha,
        message,
        token: state.token,
      });
      return { poses, context };
    } catch (error) {
      lastError = error;
      const retryable =
        error instanceof GitHubError && (error.status === 409 || error.status === 422) && attempt === 0;
      if (!retryable) throw error;
    }
  }

  throw lastError || new Error('Could not update poses/poses.json.');
}

async function removeImage(file) {
  try {
    const sha = await getFileSha(`${POSES_DIR}/${file}`, state.token);
    await deleteFile({
      path: `${POSES_DIR}/${file}`,
      sha,
      message: `Remove old image: ${file}`,
      token: state.token,
    });
  } catch (error) {
    if (!(error instanceof GitHubError) || error.status !== 404) {
      notify(`Published, but the old image ${file} could not be removed.`, 'error');
    }
  }
}

async function onDelete() {
  if (state.busy) return;

  const pose = state.poses.find((entry) => entry.id === state.selectedId);
  if (!pose) return;

  if (!state.deleteArmed) {
    armDelete();
    return;
  }

  setBusy(true);
  clearFormError();
  try {
    const { poses, context } = await commitManifest((arr, ctx) => {
      const index = arr.findIndex((item) => item.id === pose.id);
      if (index === -1) throw new Error('That pose is already gone. Reload admin mode.');
      ctx.oldFile = arr[index].file;
      arr.splice(index, 1);
    }, `Delete pose: ${pose.name}`);

    if (context.oldFile && !poses.some((item) => item.file === context.oldFile)) {
      await removeImage(context.oldFile);
    }

    state.previews.delete(pose.file);
    state.poses = poses;
    state.categories = [...new Set(poses.map((item) => item.category).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b)
    );
    applyPoseManifest(poses, state.previews);
    resetForm();
    notify(`Deleted ${pose.name}.`);
    setStatus(`Published: Delete pose: ${pose.name}`);
  } catch (error) {
    showFormError(errorMessage(error));
    setStatus(errorMessage(error));
  } finally {
    setBusy(false);
  }
}




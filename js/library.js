import { getAll, put, remove, uid, STORE_CUSTOM_POSES } from './storage.js';

const CUSTOM_CATEGORY = 'My Poses';
const MAX_IMAGE_EDGE = 600;
const MAX_FILE_BYTES = 12 * 1024 * 1024;

const state = {
  builtIn: [],
  custom: [],
  byId: new Map(),
  elements: null,
  hooks: {},
  query: '',
  category: '',
  lastDragAt: 0,
};

/** Called by the sortable wiring so a drag does not also trigger a click-to-add. */
export function notePoseDrag() {
  state.lastDragAt = Date.now();
}

/** Strip accents so "savasana" finds "Śavāsana". */
function normalise(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export async function initLibrary(elements, hooks = {}) {
  state.elements = elements;
  state.hooks = hooks;

  elements.search.addEventListener('input', () => {
    state.query = elements.search.value;
    renderGrid();
  });

  elements.category.addEventListener('change', () => {
    state.category = elements.category.value;
    renderGrid();
  });

  await loadPoses();
}

async function loadPoses() {
  const response = await fetch(`./poses/poses.json?v=${Date.now()}`, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Could not load poses/poses.json (HTTP ${response.status}).`);
  }

  const data = await response.json();
  if (!Array.isArray(data)) throw new Error('poses/poses.json must contain an array.');

  state.builtIn = data.filter(isValidPose).map((pose) => normaliseBuiltIn(pose));

  state.custom = await loadCustomPoses();
  rebuildIndex();
  renderCategories();
  renderGrid();
}

function isValidPose(pose) {
  return Boolean(pose && pose.id && pose.name);
}

function normaliseBuiltIn(pose) {
  return {
    id: String(pose.id),
    name: String(pose.name),
    sanskrit: pose.sanskrit ? String(pose.sanskrit) : '',
    category: pose.category ? String(pose.category) : 'Other',
    file: pose.file ? String(pose.file) : '',
    custom: false,
    previewDataUrl: '',
  };
}

/**
 * Replace the built-in pose list after the admin publishes.
 * `previews` maps a file name to a local data URL so the admin sees new images at once.
 */
export function applyPoseManifest(poses, previews = new Map()) {
  state.builtIn = (Array.isArray(poses) ? poses : [])
    .filter(isValidPose)
    .map((pose) => {
      const entry = normaliseBuiltIn(pose);
      const preview = previews.get(entry.file);
      if (preview) entry.previewDataUrl = preview;
      return entry;
    });

  rebuildIndex();
  renderCategories();
  renderGrid();
  state.hooks.onBuiltInPosesChanged?.();
}

async function loadCustomPoses() {
  const poses = await getAll(STORE_CUSTOM_POSES);
  return poses
    .filter((pose) => pose && pose.id && pose.imageData)
    .map((pose) => ({
      id: String(pose.id),
      name: String(pose.name || 'Untitled pose'),
      sanskrit: '',
      category: CUSTOM_CATEGORY,
      imageData: String(pose.imageData),
      custom: true,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function rebuildIndex() {
  state.byId = new Map();
  for (const pose of [...state.builtIn, ...state.custom]) {
    state.byId.set(pose.id, pose);
  }
}

function renderCategories() {
  const select = state.elements.category;
  const previous = state.category;
  const categories = [...new Set([...state.builtIn, ...state.custom].map((pose) => pose.category))].sort((a, b) =>
    a.localeCompare(b)
  );

  select.replaceChildren();
  select.append(new Option('All categories', ''));
  for (const category of categories) {
    select.append(new Option(category, category));
  }

  if (categories.includes(previous)) {
    select.value = previous;
  } else {
    state.category = '';
    select.value = '';
  }
}

function matchesFilters(pose) {
  if (state.category && pose.category !== state.category) return false;
  if (!state.query.trim()) return true;
  const needle = normalise(state.query);
  return normalise(pose.name).includes(needle) || normalise(pose.sanskrit).includes(needle);
}

function renderGrid() {
  const { grid, empty, count } = state.elements;
  const visible = [...state.builtIn, ...state.custom].filter(matchesFilters);

  grid.replaceChildren();
  for (const pose of visible) {
    grid.append(createTile(pose));
  }

  empty.hidden = visible.length > 0;
  if (visible.length === 0) {
    empty.textContent =
      state.builtIn.length + state.custom.length === 0
        ? 'No poses yet. Add an entry to poses/poses.json or upload your own.'
        : 'No poses match your search.';
  }

  const total = state.builtIn.length + state.custom.length;
  count.textContent = visible.length === total ? `${total} poses` : `${visible.length} of ${total} poses`;
}

function createTile(pose) {
  const tile = document.createElement('div');
  tile.className = 'pose-tile';
  tile.dataset.poseId = pose.id;

  const main = document.createElement('button');
  main.type = 'button';
  main.className = 'pose-tile__main';
  main.setAttribute(
    'aria-label',
    `Add ${pose.name}${pose.sanskrit ? ` (${pose.sanskrit})` : ''} to the sequence`
  );

  const imageSource = getPoseImageSrc(pose);

  const name = document.createElement('span');
  name.className = 'pose-tile__name';
  name.textContent = pose.name;

  if (imageSource) {
    const image = document.createElement('img');
    image.className = 'pose-tile__image';
    image.src = imageSource;
    image.alt = pose.name;
    image.loading = 'lazy';
    image.decoding = 'async';
    image.addEventListener('error', () => {
      image.remove();
      tile.classList.add('pose-tile--missing');
    });
    main.append(image, name);
  } else {
    tile.classList.add('pose-tile--no-image');
    const placeholder = document.createElement('span');
    placeholder.className = 'pose-tile__no-image';
    placeholder.textContent = 'No image yet';
    main.append(placeholder, name);
  }

  if (pose.sanskrit) {
    const sanskrit = document.createElement('span');
    sanskrit.className = 'pose-tile__sanskrit';
    sanskrit.textContent = pose.sanskrit;
    main.append(sanskrit);
  }

  main.addEventListener('click', () => {
    if (Date.now() - state.lastDragAt < 400) return;
    state.hooks.onAddPose?.(pose);
  });

  tile.append(main);

  if (pose.custom) {
    const actions = document.createElement('div');
    actions.className = 'pose-tile__actions';

    const rename = document.createElement('button');
    rename.type = 'button';
    rename.className = 'chip-btn';
    rename.textContent = 'Rename';
    rename.setAttribute('aria-label', `Rename ${pose.name}`);
    rename.addEventListener('click', (event) => {
      event.stopPropagation();
      state.hooks.onRenameCustomPose?.(pose);
    });

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'chip-btn chip-btn--danger';
    del.textContent = 'Delete';
    del.setAttribute('aria-label', `Delete ${pose.name}`);
    del.addEventListener('click', (event) => {
      event.stopPropagation();
      state.hooks.onDeleteCustomPose?.(pose);
    });

    actions.append(rename, del);
    tile.append(actions);
  }

  return tile;
}

export function getPoseImageSrc(pose) {
  if (!pose) return '';
  if (pose.previewDataUrl) return pose.previewDataUrl;
  if (pose.imageData) return pose.imageData;
  if (!pose.file) return '';
  if (/^(https?:|data:|blob:|\/)/i.test(pose.file)) return pose.file;
  return `./poses/${pose.file}`;
}

export function getPose(poseId) {
  return state.byId.get(poseId) || null;
}

export function getAllPoses() {
  return [...state.builtIn, ...state.custom];
}

export function getAllCustomPoses() {
  return state.custom.map((pose) => ({ ...pose }));
}

export function getPoseMap() {
  return state.byId;
}

export async function reloadCustomPoses() {
  state.custom = await loadCustomPoses();
  rebuildIndex();
  renderCategories();
  renderGrid();
  state.hooks.onCustomPosesChanged?.();
}

/** Downscale an uploaded image and store it as a PNG data URL. */
export async function addCustomPose(file, name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) throw new Error('Give the pose a name.');
  if (!file) throw new Error('Choose an image file.');
  if (!file.type.startsWith('image/')) throw new Error('Choose a PNG, JPG, or WebP image.');
  if (file.size > MAX_FILE_BYTES) throw new Error('That image is larger than 12 MB.');

  const imageData = await downscaleToPng(file);
  const pose = {
    id: uid('custom'),
    name: trimmed,
    category: CUSTOM_CATEGORY,
    imageData,
    createdAt: new Date().toISOString(),
  };

  await put(STORE_CUSTOM_POSES, pose);
  await reloadCustomPoses();
  return pose;
}

export async function renameCustomPose(poseId, name) {
  const pose = state.custom.find((entry) => entry.id === poseId);
  const trimmed = String(name || '').trim();
  if (!pose) throw new Error('That pose no longer exists.');
  if (!trimmed) throw new Error('Give the pose a name.');

  await put(STORE_CUSTOM_POSES, {
    id: pose.id,
    name: trimmed,
    category: CUSTOM_CATEGORY,
    imageData: pose.imageData,
    createdAt: pose.createdAt || new Date().toISOString(),
  });
  await reloadCustomPoses();
}

export async function deleteCustomPose(poseId) {
  await remove(STORE_CUSTOM_POSES, poseId);
  await reloadCustomPoses();
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('That image could not be read.'));
    image.src = src;
  });
}

async function downscaleToPng(file) {
  const { dataUrl } = await resizeImage(file, { mimeType: 'image/png' });
  return dataUrl;
}

/**
 * Prepare a pose image for the repository: downscale to at most 600 px on the longest side.
 * PNG stays PNG; JPEG and WebP become JPEG at quality 0.85.
 */
export async function preparePoseImage(file) {
  if (!file) throw new Error('Choose an image file.');
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a PNG, JPEG, or WebP image.');
  }
  if (file.size > MAX_FILE_BYTES) throw new Error('That image is larger than 12 MB.');

  const isPng = file.type === 'image/png';
  const mimeType = isPng ? 'image/png' : 'image/jpeg';
  const extension = isPng ? 'png' : 'jpg';

  const { dataUrl, width, height } = await resizeImage(file, {
    mimeType,
    quality: isPng ? undefined : 0.85,
  });

  return { dataUrl, base64: dataUrl.split(',')[1], mimeType, extension, width, height };
}

async function resizeImage(file, { maxEdge = MAX_IMAGE_EDGE, mimeType = 'image/png', quality } = {}) {
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await loadImage(objectUrl);
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;

    if (!width || !height) throw new Error('That image has no readable dimensions.');

    const scale = Math.min(1, maxEdge / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, targetWidth, targetHeight);
    context.drawImage(image, 0, 0, targetWidth, targetHeight);

    return {
      dataUrl: canvas.toDataURL(mimeType, quality),
      width: targetWidth,
      height: targetHeight,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}



import { uid } from './storage.js';

const state = {
  sequence: null,
  elements: null,
  hooks: {},
  libraryGrid: null,
};

function todayIso() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function emptySequence() {
  return {
    id: uid('seq'),
    title: '',
    teacher: '',
    date: todayIso(),
    description: '',
    items: [],
  };
}

function normaliseSequence(input) {
  const base = emptySequence();
  const sequence = input && typeof input === 'object' ? input : {};

  const items = Array.isArray(sequence.items)
    ? sequence.items
        .filter((item) => item && item.poseId)
        .map((item) => ({
          itemId: item.itemId ? String(item.itemId) : uid('item'),
          poseId: String(item.poseId),
          note: item.note ? String(item.note) : '',
          comment: item.comment ? String(item.comment) : '',
        }))
    : [];

  return {
    id: sequence.id ? String(sequence.id) : base.id,
    title: sequence.title ? String(sequence.title) : '',
    teacher: sequence.teacher ? String(sequence.teacher) : '',
    date: sequence.date ? String(sequence.date) : base.date,
    description: sequence.description ? String(sequence.description) : '',
    items,
  };
}

export function initSequence(options) {
  const { elements, libraryGrid, getPose, getPoseImageSrc, onChange, requestDelete, announce, onPoseDrag } = options;

  state.elements = elements;
  state.libraryGrid = libraryGrid;
  state.hooks = { getPose, getPoseImageSrc, onChange, requestDelete, announce, onPoseDrag };
  state.sequence = emptySequence();

  syncMeta();
  bindMeta();
  bindCards();
  setupSortable();
  render();
}

function bindMeta() {
  state.elements.meta.addEventListener('submit', (event) => {
    event.preventDefault();
  });

  state.elements.meta.addEventListener('input', (event) => {
    const sequence = state.sequence;
    switch (event.target.id) {
      case 'seq-title':
        sequence.title = event.target.value;
        break;
      case 'seq-teacher':
        sequence.teacher = event.target.value;
        break;
      case 'seq-date':
        sequence.date = event.target.value;
        break;
      case 'seq-description':
        sequence.description = event.target.value;
        break;
      default:
        return;
    }
    notify();
  });
}

function syncMeta() {
  const { title, teacher, date, description } = state.elements;
  title.value = state.sequence.title;
  teacher.value = state.sequence.teacher;
  date.value = state.sequence.date;
  description.value = state.sequence.description;
}

function bindCards() {
  const { grid } = state.elements;

  grid.addEventListener('input', (event) => {
    const field = event.target.dataset.field;
    if (!field) return;
    const card = event.target.closest('[data-item-id]');
    if (!card) return;
    const item = findItem(card.dataset.itemId);
    if (!item) return;
    item[field] = event.target.value;
    notify();
  });

  grid.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;

    const card = button.closest('[data-item-id]');
    if (!card) return;
    const itemId = card.dataset.itemId;
    const action = button.dataset.action;

    switch (action) {
      case 'up':
        moveItem(itemId, -1);
        break;
      case 'down':
        moveItem(itemId, 1);
        break;
      case 'duplicate':
        duplicateItem(itemId);
        break;
      case 'delete':
        await requestDeleteItem(itemId);
        break;
      default:
        break;
    }
  });
}

function findItem(itemId) {
  return state.sequence.items.find((item) => item.itemId === itemId) || null;
}

function findIndex(itemId) {
  return state.sequence.items.findIndex((item) => item.itemId === itemId);
}

async function requestDeleteItem(itemId) {
  const index = findIndex(itemId);
  if (index === -1) return;
  const item = state.sequence.items[index];
  const pose = state.hooks.getPose(item.poseId);
  const label = pose ? pose.name : 'this pose';

  const confirmed = await state.hooks.requestDelete?.({
    title: 'Delete pose?',
    message: `Remove "${label}" (position ${index + 1}) from the sequence?`,
    confirmLabel: 'Delete pose',
  });

  if (!confirmed) return;
  state.sequence.items.splice(index, 1);
  render();
  notify();
  state.hooks.announce?.(`Removed ${label} from the sequence.`);
}

function moveItem(itemId, delta) {
  const from = findIndex(itemId);
  if (from === -1) return;
  const to = from + delta;
  if (to < 0 || to >= state.sequence.items.length) return;

  const [item] = state.sequence.items.splice(from, 1);
  state.sequence.items.splice(to, 0, item);
  render();
  notify();
  state.hooks.announce?.(`Moved to position ${to + 1}.`);
}

function duplicateItem(itemId) {
  const index = findIndex(itemId);
  if (index === -1) return;

  const original = state.sequence.items[index];
  const copy = {
    itemId: uid('item'),
    poseId: original.poseId,
    note: original.note,
    comment: original.comment,
  };

  state.sequence.items.splice(index + 1, 0, copy);
  render();
  notify();
  state.hooks.announce?.(`Duplicated ${state.hooks.getPose(copy.poseId)?.name || 'pose'}.`);
}

export function addPose(poseId, index = null) {
  const pose = state.hooks.getPose(poseId);
  if (!pose) return;

  const item = { itemId: uid('item'), poseId, note: '', comment: '' };
  const target = index === null || Number.isNaN(index) ? state.sequence.items.length : index;
  state.sequence.items.splice(Math.max(0, Math.min(target, state.sequence.items.length)), 0, item);

  render();
  notify();
  state.hooks.announce?.(`Added ${pose.name} as pose ${findIndex(item.itemId) + 1}.`);
}

function notify() {
  state.hooks.onChange?.(getSequence());
}

export function getSequence() {
  const sequence = state.sequence;
  return {
    id: sequence.id,
    title: sequence.title,
    teacher: sequence.teacher,
    date: sequence.date,
    description: sequence.description,
    items: sequence.items.map((item) => ({ ...item })),
  };
}

export function setSequence(sequence) {
  state.sequence = normaliseSequence(sequence);
  syncMeta();
  render();
  notify();
}

export function resetSequence() {
  state.sequence = emptySequence();
  syncMeta();
  render();
  notify();
}

export function getPoseUsage(poseId) {
  return state.sequence.items.filter((item) => item.poseId === poseId).length;
}

/** Re-render cards (e.g. after a custom pose was renamed or removed). */
export function refreshCards() {
  render();
}

export function render() {
  const { grid, empty, count } = state.elements;
  const items = state.sequence.items;

  grid.replaceChildren();
  items.forEach((item, index) => grid.append(createCard(item, index)));

  empty.hidden = items.length > 0;
  count.textContent = `${items.length} ${items.length === 1 ? 'pose' : 'poses'}`;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function actionButton(action, label, ariaLabel, extraClass = '') {
  const button = el('button', `chip-btn ${extraClass}`.trim(), label);
  button.type = 'button';
  button.dataset.action = action;
  button.setAttribute('aria-label', ariaLabel);
  return button;
}

function createCard(item, index) {
  const pose = state.hooks.getPose(item.poseId);
  const name = pose ? pose.name : 'Pose unavailable';

  const card = el('article', pose ? 'card' : 'card card--missing');
  card.dataset.itemId = item.itemId;

  const head = el('div', 'card__head');
  const order = el('span', 'card__order', String(index + 1));
  order.setAttribute('aria-label', `Position ${index + 1}`);

  const handle = el('button', 'card__handle', '⠿');
  handle.type = 'button';
  handle.title = 'Drag to reorder';
  handle.setAttribute('aria-label', `Reorder ${name}: drag, or use the up and down buttons`);
  head.append(order, handle);

  const figure = el('div', 'card__figure');
  const imageSource = pose ? state.hooks.getPoseImageSrc(pose) : '';
  if (imageSource) {
    const image = el('img', 'card__image');
    image.src = imageSource;
    image.alt = pose.name;
    image.loading = 'lazy';
    image.decoding = 'async';
    image.draggable = false;
    figure.append(image);
  } else {
    figure.append(el('span', 'card__missing', pose ? 'No image yet' : 'Image unavailable'));
  }

  const body = el('div', 'card__body');
  body.append(el('h3', 'card__name', name));
  if (pose && pose.sanskrit) {
    body.append(el('p', 'card__sanskrit', pose.sanskrit));
  }

  const noteLabel = el('label', 'field field--tight');
  noteLabel.append(el('span', 'field__label', 'Note'));
  const noteInput = el('input');
  noteInput.type = 'text';
  noteInput.dataset.field = 'note';
  noteInput.value = item.note;
  noteInput.placeholder = 'e.g. 5 breaths each side';
  noteInput.maxLength = 120;
  noteInput.setAttribute('aria-label', `Note for ${name}`);
  noteLabel.append(noteInput);

  const commentLabel = el('label', 'field field--tight');
  commentLabel.append(el('span', 'field__label', 'Comment'));
  const commentInput = el('textarea');
  commentInput.rows = 2;
  commentInput.dataset.field = 'comment';
  commentInput.value = item.comment;
  commentInput.placeholder = 'Cue or teaching point';
  commentInput.maxLength = 400;
  commentInput.setAttribute('aria-label', `Comment for ${name}`);
  commentLabel.append(commentInput);

  body.append(noteLabel, commentLabel);

  const actions = el('div', 'card__actions');
  actions.append(
    actionButton('up', '↑ Up', `Move ${name} up`),
    actionButton('down', '↓ Down', `Move ${name} down`),
    actionButton('duplicate', 'Duplicate', `Duplicate ${name}`),
    actionButton('delete', 'Delete', `Delete ${name}`, 'chip-btn--danger')
  );

  card.append(head, figure, body, actions);
  return card;
}

function setupSortable() {
  const Sortable = window.Sortable;

  if (typeof Sortable !== 'function') {
    console.warn('SortableJS did not load; use the Up/Down buttons to reorder poses.');
    return;
  }

  if (state.libraryGrid) {
    Sortable.create(state.libraryGrid, {
      group: { name: 'yoga-poses', pull: 'clone', put: false },
      sort: false,
      animation: 150,
      delay: 120,
      delayOnTouchOnly: true,
      touchStartThreshold: 4,
      filter: '.pose-tile__actions',
      preventOnFilter: false,
      onStart(event) {
        event.item.classList.add('is-dragging');
        state.hooks.onPoseDrag?.();
      },
      onEnd(event) {
        event.item.classList.remove('is-dragging');
        state.hooks.onPoseDrag?.();
      },
    });
  }

  Sortable.create(state.elements.grid, {
    group: { name: 'yoga-poses', put: true },
    animation: 150,
    delay: 120,
    delayOnTouchOnly: true,
    touchStartThreshold: 4,
    handle: '.card__handle',
    ghostClass: 'card--ghost',
    onAdd(event) {
      const poseId = event.item && event.item.dataset ? event.item.dataset.poseId : null;
      const newIndex = event.newIndex;
      if (event.item && event.item.parentNode) {
        event.item.parentNode.removeChild(event.item);
      }
      // Let Sortable finish its own bookkeeping before the grid is re-rendered.
      if (poseId) queueMicrotask(() => addPose(poseId, newIndex));
    },
    onEnd(event) {
      if (event.from !== event.to) return;
      if (event.oldIndex === event.newIndex) return;
      if (event.oldIndex == null || event.newIndex == null) return;

      const items = state.sequence.items;
      const [moved] = items.splice(event.oldIndex, 1);
      items.splice(event.newIndex, 0, moved);
      refreshOrderNumbers();
      notify();
      state.hooks.announce?.(`Moved to position ${event.newIndex + 1}.`);
    },
  });
}

function refreshOrderNumbers() {
  state.elements.grid.querySelectorAll('[data-item-id]').forEach((card, index) => {
    const order = card.querySelector('.card__order');
    if (!order) return;
    order.textContent = String(index + 1);
    order.setAttribute('aria-label', `Position ${index + 1}`);
  });
}



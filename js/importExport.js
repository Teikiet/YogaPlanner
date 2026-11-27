import { uid } from './storage.js';

function slugify(value) {
  const slug = String(value || 'yoga-sequence')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'yoga-sequence';
}

function normaliseSequence(input) {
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
    id: sequence.id ? String(sequence.id) : uid('seq'),
    title: sequence.title ? String(sequence.title) : '',
    teacher: sequence.teacher ? String(sequence.teacher) : '',
    date: sequence.date ? String(sequence.date) : '',
    description: sequence.description ? String(sequence.description) : '',
    items,
  };
}

export function buildExportPayload(sequence, customPoses) {
  const usedPoseIds = new Set(sequence.items.map((item) => item.poseId));
  const includedPoses = customPoses
    .filter((pose) => usedPoseIds.has(pose.id) && pose.imageData)
    .map((pose) => ({
      id: pose.id,
      name: pose.name,
      category: pose.category || 'My Poses',
      imageData: pose.imageData,
      createdAt: pose.createdAt || new Date().toISOString(),
    }));

  return {
    app: 'yoga-planner',
    version: 1,
    exportedAt: new Date().toISOString(),
    sequence: {
      id: sequence.id,
      title: sequence.title,
      teacher: sequence.teacher,
      date: sequence.date,
      description: sequence.description,
      items: sequence.items.map((item) => ({ ...item })),
    },
    customPoses: includedPoses,
  };
}

export function exportFilename(sequence) {
  return `${slugify(sequence && sequence.title)}-backup.json`;
}

export function downloadJson(payload, filename) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function readImportFile(file) {
  let text;
  try {
    text = await file.text();
  } catch (error) {
    throw new Error('That file could not be read.');
  }

  let payload;
  try {
    payload = JSON.parse(text);
  } catch (error) {
    throw new Error('That file is not valid JSON.');
  }

  if (!payload || typeof payload !== 'object') {
    throw new Error('That file does not look like a Yoga Planner backup.');
  }

  const rawSequence = payload.sequence || (Array.isArray(payload.items) ? payload : null);
  if (!rawSequence || !Array.isArray(rawSequence.items)) {
    throw new Error('That backup does not contain a sequence.');
  }

  const customPoses = Array.isArray(payload.customPoses)
    ? payload.customPoses
        .filter((pose) => pose && pose.id && pose.imageData)
        .map((pose) => ({
          id: String(pose.id),
          name: String(pose.name || 'Imported pose'),
          category: 'My Poses',
          imageData: String(pose.imageData),
          createdAt: pose.createdAt ? String(pose.createdAt) : new Date().toISOString(),
        }))
    : [];

  return { sequence: normaliseSequence(rawSequence), customPoses };
}

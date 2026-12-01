import { getPoseImageSrc } from './library.js';

const PAGE_SIZES = {
  a4: { width: 210, height: 297 },
  letter: { width: 215.9, height: 279.4 },
};

const MARGIN = 13;
const FOOTER_SPACE = 10;
const GRID_COLUMNS = 4;
const GRID_GAP = 4;

const COLORS = {
  ink: [43, 51, 46],
  body: [61, 69, 63],
  muted: [112, 120, 113],
  accent: [86, 124, 104],
  border: [214, 220, 213],
  surface: [242, 245, 240],
  white: [255, 255, 255],
};

let fontPromise = null;

function getFontBase64() {
  if (!fontPromise) {
    fontPromise = fetch('./vendor/NotoSans-Regular.ttf')
      .then((response) => {
        if (!response.ok) throw new Error(`Font request failed (HTTP ${response.status}).`);
        return response.arrayBuffer();
      })
      .then(arrayBufferToBase64);
  }
  return fontPromise;
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary);
}

function createContext(doc, fontName) {
  return {
    doc,
    fontName,
    setFont(size, color) {
      doc.setFont(fontName, 'normal');
      doc.setFontSize(size);
      if (color) doc.setTextColor(color[0], color[1], color[2]);
    },
    wrap(text, size, width) {
      this.setFont(size);
      return doc.splitTextToSize(String(text || ''), width);
    },
  };
}

function formatDate(value) {
  if (!value) return '';
  const parts = String(value).split('-').map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) return String(value);
  const [year, month, day] = parts;
  return new Date(year, month - 1, day).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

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

function drawHeader(ctx, sequence, topY, contentWidth) {
  const { doc } = ctx;
  const title = (sequence.title || '').trim() || 'Yoga Class Sequence';
  let y = topY + 6;

  ctx.setFont(19, COLORS.ink);
  for (const line of ctx.wrap(title, 19, contentWidth)) {
    doc.text(line, MARGIN, y);
    y += 7.6;
  }

  const meta = [sequence.teacher, formatDate(sequence.date)].filter(Boolean);
  if (meta.length) {
    ctx.setFont(10, COLORS.muted);
    doc.text(meta.join('   •   '), MARGIN, y);
    y += 5.6;
  }

  const description = (sequence.description || '').trim();
  if (description) {
    ctx.setFont(9.5, COLORS.body);
    for (const line of ctx.wrap(description, 9.5, contentWidth)) {
      doc.text(line, MARGIN, y);
      y += 4.4;
    }
  }

  doc.setDrawColor(COLORS.accent[0], COLORS.accent[1], COLORS.accent[2]);
  doc.setLineWidth(0.6);
  doc.line(MARGIN, y + 0.5, MARGIN + contentWidth, y + 0.5);

  return y + 7;
}

function drawFooters(ctx, pageWidth, pageHeight) {
  const { doc } = ctx;
  const total = doc.internal.getNumberOfPages();
  const ruleY = pageHeight - MARGIN - 4;
  const labelY = pageHeight - MARGIN + 1;

  for (let page = 1; page <= total; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(COLORS.border[0], COLORS.border[1], COLORS.border[2]);
    doc.setLineWidth(0.25);
    doc.line(MARGIN, ruleY, pageWidth - MARGIN, ruleY);

    ctx.setFont(8, COLORS.muted);
    doc.text(`Page ${page} of ${total}`, pageWidth / 2, labelY, { align: 'center' });
  }
}

export async function buildSequencePdf(sequence, posesById, options = {}) {
  const { jsPDF } = window.jspdf || {};
  if (typeof jsPDF !== 'function') {
    throw new Error('The PDF library did not load. Check that vendor/jspdf.umd.min.js exists.');
  }

  const paper = PAGE_SIZES[options.paper] || PAGE_SIZES.a4;
  const layout = options.layout === 'list' ? 'list' : 'grid';
  const doc = new jsPDF({
    unit: 'mm',
    format: [paper.width, paper.height],
    orientation: 'portrait',
    compress: true,
  });

  let fontName = 'helvetica';
  try {
    const base64 = await getFontBase64();
    doc.addFileToVFS('NotoSans-Regular.ttf', base64);
    doc.addFont('NotoSans-Regular.ttf', 'NotoSans', 'normal');
    fontName = 'NotoSans';
  } catch (error) {
    console.warn('Falling back to the built-in PDF font — diacritics may not render.', error);
  }

  const ctx = createContext(doc, fontName);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - MARGIN * 2;
  const contentBottom = pageHeight - MARGIN - FOOTER_SPACE;

  const images = await loadPoseImages(sequence, posesById);
  const startY = drawHeader(ctx, sequence, MARGIN, contentWidth);

  if (layout === 'list') {
    drawListLayout(ctx, sequence.items, posesById, images, startY, contentWidth, contentBottom);
  } else {
    drawGridLayout(ctx, sequence.items, posesById, images, startY, contentWidth, contentBottom);
  }

  drawFooters(ctx, pageWidth, pageHeight);
  return doc;
}

export async function downloadSequencePdf(sequence, posesById, options = {}) {
  const doc = await buildSequencePdf(sequence, posesById, options);
  doc.save(`${slugify(sequence.title)}.pdf`);
}

async function loadPoseImages(sequence, posesById) {
  const images = new Map();
  const poseIds = [...new Set(sequence.items.map((item) => item.poseId))];

  await Promise.all(
    poseIds.map(async (poseId) => {
      const pose = posesById.get(poseId);
      if (!pose) return;
      try {
        const src = getPoseImageSrc(pose);
        if (!src) return;
        images.set(poseId, await toPngImage(src));
      } catch (error) {
        console.warn(`Could not prepare the image for ${poseId}.`, error);
      }
    })
  );

  return images;
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    if (/^https?:/i.test(src)) image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Image could not be loaded.'));
    image.src = src;
  });
}

/** Normalise any pose image to a flattened PNG data URL for crisp, predictable PDF output. */
async function toPngImage(src) {
  const image = await loadImageElement(src);
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!width || !height) throw new Error('Image has no readable dimensions.');

  const maxEdge = 700;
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

  return { dataUrl: canvas.toDataURL('image/png'), width: targetWidth, height: targetHeight };
}

function drawImageBox(ctx, image, x, y, width, height) {
  const { doc } = ctx;

  if (!image) {
    doc.setFillColor(COLORS.surface[0], COLORS.surface[1], COLORS.surface[2]);
    doc.rect(x, y, width, height, 'F');
    ctx.setFont(7, COLORS.muted);
    doc.text('No image yet', x + width / 2, y + height / 2 + 1, { align: 'center' });
    return;
  }

  const ratio = Math.min(width / image.width, height / image.height);
  const drawWidth = image.width * ratio;
  const drawHeight = image.height * ratio;
  const drawX = x + (width - drawWidth) / 2;
  const drawY = y + (height - drawHeight) / 2;

  try {
    doc.addImage(image.dataUrl, 'PNG', drawX, drawY, drawWidth, drawHeight);
  } catch (error) {
    console.warn('Could not add an image to the PDF.', error);
  }
}

function drawEmptyState(ctx, y) {
  ctx.setFont(10, COLORS.muted);
  ctx.doc.text('This sequence has no poses yet.', MARGIN, y + 4);
}

function drawGridLayout(ctx, items, posesById, images, startY, contentWidth, contentBottom) {
  const { doc } = ctx;
  if (!items.length) {
    drawEmptyState(ctx, startY);
    return;
  }

  const cardWidth = (contentWidth - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS;
  let y = startY;

  for (let start = 0; start < items.length; start += GRID_COLUMNS) {
    const rowItems = items.slice(start, start + GRID_COLUMNS);
    const cards = rowItems.map((item) => buildGridCard(ctx, cardWidth, item, posesById.get(item.poseId)));
    const rowHeight = Math.max(...cards.map((card) => card.height));

    if (y + rowHeight > contentBottom) {
      doc.addPage();
      y = MARGIN + 2;
    }

    cards.forEach((card, column) => {
      const x = MARGIN + column * (cardWidth + GRID_GAP);
      drawGridCard(ctx, x, y, cardWidth, rowHeight, card, start + column + 1, images.get(rowItems[column].poseId));
    });

    y += rowHeight + GRID_GAP;
  }
}

function buildGridCard(ctx, width, item, pose) {
  const inner = width - 8;
  const imageHeight = inner * 0.72;
  const nameLines = ctx.wrap(pose ? pose.name : 'Pose unavailable', 9, inner);
  const sanskritLines = pose && pose.sanskrit ? ctx.wrap(pose.sanskrit, 7, inner) : [];
  const noteLines = item.note ? ctx.wrap(item.note, 8, inner) : [];
  const commentLines = item.comment ? ctx.wrap(item.comment, 7.5, inner) : [];

  const textHeight =
    nameLines.length * 4.2 +
    sanskritLines.length * 3.4 +
    (noteLines.length ? 2.2 + noteLines.length * 3.7 : 0) +
    (commentLines.length ? 1.8 + commentLines.length * 3.4 : 0);

  return {
    inner,
    imageHeight,
    height: 4 + imageHeight + 4.8 + textHeight + 2.5,
    nameLines,
    sanskritLines,
    noteLines,
    commentLines,
  };
}

function drawListLayout(ctx, items, posesById, images, startY, contentWidth, contentBottom) {
  const { doc } = ctx;
  if (!items.length) {
    drawEmptyState(ctx, startY);
    return;
  }

  const imageSize = 42;
  let y = startY;

  items.forEach((item, index) => {
    const card = buildListCard(ctx, contentWidth, imageSize, item, posesById.get(item.poseId));
    if (y + card.height > contentBottom) {
      doc.addPage();
      y = MARGIN + 2;
    }
    drawListCard(ctx, MARGIN, y, contentWidth, card.height, card, index + 1, images.get(item.poseId), imageSize);
    y += card.height + GRID_GAP;
  });
}

function buildListCard(ctx, width, imageSize, item, pose) {
  const padding = 5;
  const textWidth = width - padding * 2 - imageSize - 6;
  const nameLines = ctx.wrap(pose ? pose.name : 'Pose unavailable', 11, textWidth);
  const sanskritLines = pose && pose.sanskrit ? ctx.wrap(pose.sanskrit, 8, textWidth) : [];
  const noteLines = item.note ? ctx.wrap(item.note, 9, textWidth) : [];
  const commentLines = item.comment ? ctx.wrap(item.comment, 8.5, textWidth) : [];

  const textHeight =
    nameLines.length * 5 +
    sanskritLines.length * 3.8 +
    (noteLines.length ? 2.6 + noteLines.length * 4.3 : 0) +
    (commentLines.length ? 2.2 + commentLines.length * 4.1 : 0);

  return {
    padding,
    imageSize,
    textWidth,
    height: Math.max(imageSize + padding * 2, textHeight + padding * 2 + 1.5),
    nameLines,
    sanskritLines,
    noteLines,
    commentLines,
  };
}

function drawListCard(ctx, x, y, width, height, card, number, image, imageSize) {
  const { doc } = ctx;
  const padding = card.padding;

  doc.setDrawColor(COLORS.border[0], COLORS.border[1], COLORS.border[2]);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, width, height, 2.2, 2.2);

  drawImageBox(ctx, image, x + padding, y + padding, imageSize, imageSize);

  const badgeX = x + padding + 4.5;
  const badgeY = y + padding + 4.5;
  doc.setFillColor(COLORS.accent[0], COLORS.accent[1], COLORS.accent[2]);
  doc.circle(badgeX, badgeY, 3.6, 'F');
  ctx.setFont(7.5, COLORS.white);
  doc.text(String(number), badgeX, badgeY + 1.2, { align: 'center' });

  const left = x + padding + imageSize + 6;
  let textY = y + padding + 4.4;

  ctx.setFont(11, COLORS.ink);
  for (const line of card.nameLines) {
    doc.text(line, left, textY);
    textY += 5;
  }

  if (card.sanskritLines.length) {
    ctx.setFont(8, COLORS.muted);
    for (const line of card.sanskritLines) {
      doc.text(line, left, textY);
      textY += 3.8;
    }
  }

  if (card.noteLines.length) {
    textY += 2.6;
    ctx.setFont(9, COLORS.body);
    for (const line of card.noteLines) {
      doc.text(line, left, textY);
      textY += 4.3;
    }
  }

  if (card.commentLines.length) {
    textY += 2.2;
    ctx.setFont(8.5, COLORS.muted);
    for (const line of card.commentLines) {
      doc.text(line, left, textY);
      textY += 4.1;
    }
  }
}

function drawGridCard(ctx, x, y, width, height, card, number, image) {

  const { doc } = ctx;

  doc.setDrawColor(COLORS.border[0], COLORS.border[1], COLORS.border[2]);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, width, height, 2.2, 2.2);

  const left = x + 4;
  const top = y + 4;
  drawImageBox(ctx, image, left, top, card.inner, card.imageHeight);

  const badgeX = left + 4.5;
  const badgeY = top + 4.5;
  doc.setFillColor(COLORS.accent[0], COLORS.accent[1], COLORS.accent[2]);
  doc.circle(badgeX, badgeY, 3.6, 'F');
  ctx.setFont(7.5, COLORS.white);
  doc.text(String(number), badgeX, badgeY + 1.2, { align: 'center' });

  let textY = top + card.imageHeight + 4.8;

  ctx.setFont(9, COLORS.ink);
  for (const line of card.nameLines) {
    doc.text(line, left, textY);
    textY += 4.2;
  }

  if (card.sanskritLines.length) {
    ctx.setFont(7, COLORS.muted);
    for (const line of card.sanskritLines) {
      doc.text(line, left, textY);
      textY += 3.4;
    }
  }

  if (card.noteLines.length) {
    textY += 2.2;
    ctx.setFont(8, COLORS.body);
    for (const line of card.noteLines) {
      doc.text(line, left, textY);
      textY += 3.7;
    }
  }

  if (card.commentLines.length) {
    textY += 1.8;
    ctx.setFont(7.5, COLORS.muted);
    for (const line of card.commentLines) {
      doc.text(line, left, textY);
      textY += 3.4;
    }
  }
}


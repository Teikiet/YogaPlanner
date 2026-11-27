# Yoga Class Planner

A static, no-backend class planner for yoga teachers. Pick poses from a library, arrange them in
order, add a note and comment under each, then download a printable PDF. Everything runs in the
browser and deploys to GitHub Pages as-is.

## Quick start

The app fetches `poses/poses.json`, so it must be served over HTTP rather than opened as a file:

```bash
cd YogaPlanner
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

## Using the planner

- **Library panel** – search by English or Sanskrit name (accents are ignored), filter by category,
  then click a pose to append it or drag it into the sequence at a specific position.
- **Sequence panel** – each card has an order number, image, name, a short **Note** (e.g. "5 breaths
  each side") and a longer **Comment** (cue or teaching point). Use the card buttons to move, duplicate
  or delete, or drag the ⠿ handle to reorder. Order numbers update automatically.
- **Saving** – the current sequence autosaves to this browser after every change and is restored on
  load. **Save** stores a named copy; **Open** lists saved copies and lets you reopen or delete them.
- **Backup** – **Export JSON** downloads the current sequence plus every custom pose image it uses.
  **Import JSON** restores both, which is how you move work between devices or share it.
- **PDF** – **Download PDF** offers A4 or Letter paper and two layouts:
  - *Grid*: four poses per row, compact.
  - *List*: one pose per row with a larger image and more room for comments.

  Cards are never split across pages, the header appears only on page one, and every page has a page
  number. The Noto Sans font is embedded so Sanskrit diacritics (e.g. "Śavāsana") render correctly.
  The file is named after the class title.

Data lives in this browser only (IndexedDB). There is no account and no cloud sync — Export is the
backup.

## Adding built-in poses

1. Add an image to `poses/` — PNG preferred, roughly square, about 600 px, white or transparent
   background. JPG also works. SVG files are rasterised through a canvas before they reach the PDF.
2. Add an entry to `poses/poses.json`:

   ```json
   {
     "id": "downward-dog",
     "name": "Downward-Facing Dog",
     "sanskrit": "Adho Mukha Śvānāsana",
     "file": "downward-dog.png",
     "category": "Standing"
   }
   ```

   `id` must be unique. `sanskrit` and `category` are optional (`category` defaults to "Other").
   `file` is resolved relative to `poses/`; an absolute URL also works.
3. Reload the page. No build step is needed.

## Custom poses

**+ Add your own pose** accepts PNG, JPG or WebP, downscales it to at most 600 px on the longest side,
flattens it onto white, stores it in IndexedDB under **My Poses**, and makes it available in the
library. Custom poses can be renamed or deleted from their tile. You are warned if a pose is used in
the current sequence before deleting it. Custom poses are private to your browser — they are only
shared through Export/Import.

## Deploying to GitHub Pages

1. Commit and push the project to a GitHub repository (the included folder structure is already the
   site root).
2. In the repository, go to **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, select the `main` branch and the
   `/ (root)` folder, then save.
4. Wait for the deployment notice and open the published URL. All asset paths are relative
   (`./poses/...`, `./vendor/...`), so project sites served from `/<repo-name>/` work.

## Project structure

```
index.html
css/styles.css
js/
  app.js          startup, toolbar, dialogs, autosave wiring
  library.js      loads poses.json + custom poses, renders the library
  sequence.js     sequence state, add/remove/reorder/edit, sortable cards
  storage.js      IndexedDB wrapper (custom poses, saved sequences)
  pdf.js          jsPDF layout (grid and list), embedded Noto Sans
  importExport.js JSON backup/restore
poses/
  poses.json      manifest of built-in poses
  *.jpg           placeholder pose photos
vendor/
  jspdf.umd.min.js
  Sortable.min.js
  NotoSans-Regular.ttf
```

## Placeholder images

The 21 starter poses use photos mirrored from Wikimedia Commons so the app is demonstrable out of
the box. They are placeholders: check each file page for licensing and replace them with your own
images before publishing the site publicly.

- `Downward-Facing-Dog.JPG` — <https://commons.wikimedia.org/wiki/File:Downward-Facing-Dog.JPG>
- `Virabhadrasana II - Warrior II Pose.jpg` —
  <https://commons.wikimedia.org/wiki/File:Virabhadrasana_II_-_Warrior_II_Pose.jpg>
- `Vriksasana Yoga-Asana Nina-Mel.jpg` —
  <https://commons.wikimedia.org/wiki/File:Vriksasana_Yoga-Asana_Nina-Mel.jpg>
- `Balasana zamkovoi.jpg` — <https://commons.wikimedia.org/wiki/File:Balasana_zamkovoi.jpg>
- `Bhujangasana Yoga-Asana Nina-Mel.jpg` —
  <https://commons.wikimedia.org/wiki/File:Bhujangasana_Yoga-Asana_Nina-Mel.jpg>
- `Shavasana.jpg` — <https://commons.wikimedia.org/wiki/File:Shavasana.jpg>
- `Ardha-Matsyendrasana Yoga-Asana Nina-Mel.jpg` —
  <https://commons.wikimedia.org/wiki/File:Ardha-Matsyendrasana_Yoga-Asana_Nina-Mel.jpg>
- `Yoga at Your Park - Bitilasana.jpg` —
  <https://commons.wikimedia.org/wiki/File:Yoga_at_Your_Park_-_Bitilasana.jpg>
- `Tadasana Yoga-Asana Nina-Mel.jpg` —
  <https://commons.wikimedia.org/wiki/File:Tadasana_Yoga-Asana_Nina-Mel.jpg>
- `Virabhadrasana I - Warrior Pose I.jpg` —
  <https://commons.wikimedia.org/wiki/File:Virabhadrasana_I_-_Warrior_Pose_I.jpg>
- `Trikonasana Yoga-Asana Nina-Mel.jpg` —
  <https://commons.wikimedia.org/wiki/File:Trikonasana_Yoga-Asana_Nina-Mel.jpg>
- `Utkatasana Yoga-Asana Nina-Mel.jpg` —
  <https://commons.wikimedia.org/wiki/File:Utkatasana_Yoga-Asana_Nina-Mel.jpg>
- `Chaturanga-Dandasana high Yoga-Asana Nina-Mel.jpg` (Plank) —
  <https://commons.wikimedia.org/wiki/File:Chaturanga-Dandasana_high_Yoga-Asana_Nina-Mel.jpg>
- `Chaturanga-Dandasana low Yoga-Asana Nina-Mel.jpg` (Chaturanga) —
  <https://commons.wikimedia.org/wiki/File:Chaturanga-Dandasana_low_Yoga-Asana_Nina-Mel.jpg>
- `Paripurna-Navasana Yoga-Asana Nina-Mel.jpg` —
  <https://commons.wikimedia.org/wiki/File:Paripurna-Navasana_Yoga-Asana_Nina-Mel.jpg>
- `Setubandhasana oblique view.JPG` —
  <https://commons.wikimedia.org/wiki/File:Setubandhasana_oblique_view.JPG>
- `Ustrasana - Camel Pose.jpg` —
  <https://commons.wikimedia.org/wiki/File:Ustrasana_-_Camel_Pose.jpg>
- `Eka Pada Rajakapotasana - One Legged Royal Pigeon Pose.jpg` —
  <https://commons.wikimedia.org/wiki/File:Eka_Pada_Rajakapotasana_-_One_Legged_Royal_Pigeon_Pose.jpg>
- `Paschimottanasana.jpg` —
  <https://commons.wikimedia.org/wiki/File:Paschimottanasana.jpg>
- `Baddha konasana.jpg` —
  <https://commons.wikimedia.org/wiki/File:Baddha_konasana.jpg>
- `Viparita-Karani Yoga-Asana Nina-Mel.jpg` —
  <https://commons.wikimedia.org/wiki/File:Viparita-Karani_Yoga-Asana_Nina-Mel.jpg>

## Notes and limits

- Modern browsers with ES modules, IndexedDB, `<dialog>` and canvas support (current Chrome, Edge,
  Firefox and Safari).
- SortableJS provides mouse and touch dragging; the Up/Down buttons remain available as a keyboard
  and fallback control.
- `vendor/` is checked in, so the app has no runtime CDN dependency and works offline once loaded.
- Out of scope for v1: accounts, cloud sync, share links, section headers within a sequence, timers.


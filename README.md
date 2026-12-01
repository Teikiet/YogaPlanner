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
   This step is optional: a pose without a `file` shows a “No image yet” placeholder until you add one.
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

## Admin mode (publish poses for everyone)

The **Admin** link in the footer opens a panel that publishes pose changes straight to this
repository with the GitHub Contents API. There is no backend: the “password” is a GitHub
fine-grained personal access token, and GitHub rejects any write that the token is not allowed to
make.

### Create a token

1. GitHub → **Settings → Developer settings → Personal access tokens → Fine-grained tokens →
   Generate new token**.
2. **Repository access:** *Only select repositories* → **YogaPlanner**.
3. **Repository permissions → Contents → Read and write.** Leave everything else as *No access*.
4. Set an **expiry date** and renew the token when it lapses.

Paste the token into the admin panel. It is kept in `sessionStorage` for the tab, or in
`localStorage` if you tick **Remember on this device**. **Sign out** clears both. The token is only
ever sent to `api.github.com` — never written into the repository, the URL, the console, or an
export file.

### What the panel can do

- **Add pose** – name (required), Sanskrit name, category (existing list or “New category…”),
  optional credit, and an image (PNG, JPEG, or WebP, downscaled to 600 px). PNG stays PNG; JPEG and
  WebP are re-encoded as JPEG at quality 0.85.
- **Replace image** – pick a pose, choose a new file, publish. Every upload gets a new versioned
  filename (for example `tree-pose-1764528000.png`), so browsers never show a stale photo. The old
  file is deleted after the manifest is updated.
- **Edit details** – name, Sanskrit name, category, and credit. The `id` never changes, so saved
  sequences keep working.
- **Delete pose** – press Delete, then Confirm delete. The entry and its image file are removed;
  saved sequences that used it open with a missing image rather than breaking.

Use the **Filter poses** box and the **Missing images only** toggle to work through the entries that
still need a photo: select one, choose a file, and press **Publish changes**. A pose with no image
shows a “No image yet” placeholder in the library, on sequence cards, and in the PDF.

Each publish commits directly to the branch in `js/config.js` (`main` by default) with a clear
message such as `Add pose: Tree Pose`. The manifest is written before the old image is deleted, so
`poses.json` never points at a missing file. Your own library updates immediately; everyone else
sees it after GitHub Pages rebuilds, about a minute later.

### More admins, and revoking access

Add the person as a repository collaborator and let them create their own token — never share yours.
To revoke access, delete the token on the same GitHub token page.

### Notes

- A fork must edit `js/config.js` (owner, repo, branch).
- If publishing returns **403**, the token is missing **Contents: Read and write**.
- Admin changes only become publicly visible once **GitHub Pages** is enabled (see below).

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
  admin.js        admin mode: token sign-in and publishing
  config.js       repository owner, name, and branch for admin mode
  github.js       GitHub Contents API wrapper (get/put/delete)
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

The library ships with **141 built-in poses**: 121 yoga asanas and 20 free-weight exercises, across
Warm-up, Standing, Balance, Seated, Backbend, Twist, Hip Opener, Core, Inversion, Restorative and
Weights.

**21 of them have placeholder photos** mirrored from Wikimedia Commons, so the app is demonstrable out
of the box. Check each file page for licensing and replace them with your own images before
publishing publicly. The other 120 entries (the newer asanas and all the free-weight exercises) have
**no image yet** — they show a neutral placeholder, and you add a photo for any of them from
**Admin mode** (see below).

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


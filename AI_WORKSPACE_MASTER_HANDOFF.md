# AI WORKSPACE — MASTER HANDOFF DOCUMENT (v2)

Project Blueprint, Technical Specification & Actual Development Status
Last updated: Desember 2026 (menggantikan handoff v1)

---

## 0. CATATAN PENTING

Dokumen ini menggantikan handoff versi pertama yang masih menyebut
DB_VERSION=1, storage.js di js/core/, dan semua modul sebagai placeholder.
Dokumen v1 sudah tidak valid sebagai acuan. Semua informasi di bawah
mencerminkan kode aktual di repository.

---

## 1. INSTRUKSI UNTUK AI YANG MELANJUTKAN PROJECT

Kamu membantu melanjutkan pengembangan AI Workspace.

Aturan wajib:
1. Jangan mengulang perencanaan konsep dari nol.
2. Jangan mengganti tumpukan teknologi tanpa alasan kuat.
3. Pertahankan fungsi lama yang masih dipakai.
4. Setiap perubahan sebutkan file terdampak, jenis perubahan
   (kode lengkap / patch find-replace persis), dan pengujian.
5. Berikan instruksi bertahap; utamakan bisa diterapkan dari HP.
6. Jangan menganggap fitur selesai karena UI-nya sudah ada.
7. Jangan menghapus/menulis ulang file besar tanpa membaca versi aktual.
8. Jika ragu, tanyakan dulu; jangan berasumsi kondisi repository.
9. Bahasa komunikasi: Indonesia.

Prinsip: kembangkan berdasarkan kondisi kode aktual, bukan asumsi.

---

## 2. VISI DAN TUJUAN PROJECT (tidak berubah)

AI Workspace adalah lingkungan kerja AI personal:
- AI Assistant (diskusi, reasoning, analisis)
- AI Developer (baca, perbaiki, buat, refactor kode)
- AI Workspace (project, file, memory, dokumen, konteks)

Target: penggunaan pribadi dulu, gratis diprioritaskan, multi-provider,
local-first, mobile-first, bisa dikembangkan ke multi-user nanti.

---

## 3. ARSITEKTUR AKTUAL

| Komponen | Teknologi | Lokasi |
|---|---|---|
| Frontend | HTML/CSS/JS vanilla | GitHub repo publik (root, flat) |
| Hosting | GitHub Pages | https://themanollegend.github.io/ai-workspace-app/ |
| Local DB | IndexedDB v5 | `AIWorkspaceDB` |
| PWA | manifest + service worker + icon.svg | root repo |
| Backend | Google Apps Script Web App (`Code.gs` + `appsscript.json`) | Apps Script project |
| Backend Cloud Project | Google Cloud Project sendiri (bukan default) | "AI Workspace Backend" (Project Number spesifik) |
| Backup data | GitHub data repo privat (`WORKSPACE_DATA_REPO`) + Google Drive (alternatif) | repo privat terpisah |
| Log/Indeks | Google Spreadsheet (`SPREADSHEET_ID`) | sheet `BackupLog`, `SyncLog`, `LCA_*` |
| AI API | Gemini, Groq, OpenRouter (multi-key, free tier) | via backend Apps Script |
| External Chat | Claude Web, DeepSeek Web, Gemini Web (browser) | handoff dari app |

Struktur file: FLAT di root (bukan js/core/, bukan css/). Jangan
memindahkan file ke subfolder tanpa refactor `<script>` dan service-worker.

---

## 4. STRATEGI AI PROVIDER (aktual)

Provider API aktif di backend:
- Gemini (free tier), key pool 1–4
- Groq (free tier, rotasi multi-key), key pool 1–4
- OpenRouter (free), key pool 1–4

Aturan:
- API key hanya di Apps Script Script Properties, tidak pernah di frontend.
- Fallback multi-model & multi-provider.
- Model berbayar (Claude/DeepSeek API) tidak dipakai. Claude/DeepSeek
  hanya lewat External Chat (Claude Web / DeepSeek Web) via handoff.
- Ollama ditampilkan sebagai opsi tetapi belum diimplementasikan; model
  free tier dan lokal tidak memblokir alur.
- Model default Gemini diperbarui: `gemini-3.5-flash-lite` & `gemini-3.8-flash`
  (2.5/2.0 sudah 404).

### 4A. Fallback (modelCandidates)

Frontend mengirim `modelCandidates: [{provider, modelId}, ...]` ke
`Code.gs` (maks 4 kandidat). Backend loop urut; satu provider gagal →
lanjut berikutnya. Setiap kandidat punya key pool sendiri dengan rotasi
otomatis. 404 (model hilang) dan 413 (payload besar) memicu next candidate.

Kandidat dibentuk `WorkspaceModels.resolveModelChain(mode, skillId, selectedModelId)`:
- Kandidat pertama = model pilihan user (jika manual) atau null (Auto).
- Lalu preferensi skill (jika ada).
- Lalu preferensi mode.
- Maks 4 kandidat, hanya model gratis (kecuali user memilih model paid manual).

### 4B. Model Manager (frontend)

`model-manager.js` berisi:
- MODES: auto, coding, reasoning, analysis, chat
- MODELS: katalog model (Gemini 3.5 Flash Lite, Gemini 3.8 Flash,
  Groq GPT-OSS 120B, Groq Qwen 3.8 27B, Groq GPT-OSS 20B, OpenRouter Free)
- SKILLS: 11 domain skill (lihat §5B)
- resolveModeAndSkill(text, modeChoice, skillChoice, isAppScript)
- resolveModel(selectedId, provider, mode)
- resolveModelChain(mode, skillId, selectedModelId)
- buildSkillPrompt(skillId, metaIds)
- detectMode / detectSkillId (keyword sederhana)

Model dropdown menampilkan `Auto (sesuai mode/skill)` + daftar model
`Label · via Provider`. Info bar di bawah toolbar chat menampilkan
deskripsi model, mode aktif, skill, jumlah meta-skill, urutan kandidat,
dan model yang terakhir dipakai ("Dipakai: ...").

### 4C. Skills: 2 lapis

Meta-skills (26, di `meta-skills.js`):
- Core selalu aktif (5): safety-guardrail, intent-decoder, fact-verifier,
  uncertainty-calibrator, self-critique
- Adaptif per mode (array BY_MODE di meta-skills.js):
  - coding: code-architect, bug-hunter, edge-case-shield,
            security-auditor, test-designer, schema-validator
  - reasoning: deep-reasoning, decision-matrix, complexity-router
  - analysis: deep-reasoning, schema-validator, citation-tracker
  - chat: tone-adapter, response-architect, explainer-leveler,
          proactive-guide, citation-tracker, tool-orchestrator
- Versi ringkas (core) — 3–6 baris per skill — bukan 100 baris.

Domain-skills (11, di `model-manager.js`):
- code-reader, bug-hunter, code-builder, refactorer, architect, planner,
  gas-helper, ui-crafter, data-explainer, doc-summarizer, sync-ops
- Domain skill dipilih otomatis dari keyword, atau manual via dropdown.
- Override domain skill khusus project AppScript: jika project.scriptId
  ada dan prompt cocok → domain skill otomatis (gas-helper / ui-crafter /
  sync-ops).

Prompt yang dikirim ke AI = Core Quality Rules (5 meta) + Mode Rules
(meta adaptif dari mode, max 4) + Domain Skill (jika ada).

---

## 5. AI CHAT (aktual)

Fitur:
- AI Chat dengan model gratis (Gemini/OpenRouter/Groq).
- Model dropdown: Auto + katalog. Mode chips: Auto / Coding / Reasoning /
  Analysis / Chat. Skill dropdown: Auto + 26 meta + 11 domain.
- Info bar di bawah toolbar.
- Kirim pesan via `ChatAdvanced.requestWithFallback(payload)`.
  Payload: action="chat", provider, modelId, modelCandidates,
  fallbackProviders, systemPrompt, messages, projectId.
- Progressive reveal dinonaktifkan (agar markdown tetap utuh); render
  markdown kaya (heading, list, table, code block, link, blockquote).
- Copy chat (semua pesan) dan Copy per-bubble; Regenerate jawaban terakhir.
- Lampiran 📎: kirim isi file penuh di pesan user.
- Chat history TIDAK dipotong 12 pesan lagi (keputusan user).
- Riwayat disimpan di IndexedDB (conversations); tombol New Chat tidak
  menghapus percakapan lama.
- System prompt: project context + daftar file/role/sumber + LCA search
  + memory context + skill prompt.
- Mode/skill otomatis terdeteksi hanya jika user memilih Auto; user bisa
  override manual.

### 5A. Provider settings (backend)

Script Properties wajib (nilai rahasia):
- ACCESS_TOKEN (untuk melindungi backend web app dari publik)
- GITHUB_TOKEN (akses repo untuk GitHub sync + data repo privat)
- GEMINI_API_KEY_1..4 (min 1)
- OPENROUTER_API_KEY_1..4 (opsional)
- GROQ_API_KEY_1..4 (min 1 untuk fallback Groq)
- SPREADSHEET_ID (untuk log & LCA; bisa dibuat via tombol Buat Sheet Log)
- DRIVE_BACKUP_FOLDER (opsional)
- WORKSPACE_DATA_REPO (owner/repo privat, opsional — untuk backup data)
- WORKSPACE_DATA_BRANCH (opsional, default main)
- PROJECT_REGISTRY (dikelola otomatis via Project Registry)

---

## 6. EXTERNAL CHAT & HANDOFF

Halaman External & Handoff membuat Context Package (Markdown) berisi:
- Project context (name, key, status, stack, repoUrl, scriptId, webUrl,
  linkedRegistryKeys, context)
- Daftar file terpilih (dikelompokkan per role + sumber)
- Isi file terpilih (jika dicentang)
- Memory Context project (otomatis via WorkspaceMemory.buildMemoryContext)
- Conversation History (opsional)
- Handoff Instruction

Tombol: Generate, Copy, Download .md. Layanan: Claude Web, DeepSeek Web,
Gemini Web (buka tab baru + salin clipboard otomatis).

### Tingkat 3 MCP Connector: BELUM diimplementasikan (butuh server aman).

---

## 7. PROJECT CONTEXT & LONG CODE ANALYSIS (LCA)

### 7A. Universal Project Context (lokal)

Setiap project punya field:
- id, projectKey (slug unik), name, description, stack, repoUrl,
  scriptId, netlifyUrl/webUrl, registryKey, linkedRegistryKeys,
  githubBranch, status, context, createdAt, updatedAt.

Pencarian & retrieval:
- `WorkspaceIndexer.smartRetrieve(projectId, query, maxChars)` — regex
  sederhana atas path, isi, nama fungsi. Dipakai bila LCA belum ada.
- `WorkspaceLCA.buildLcaContext(projectKey, query, limit)` — baca
  Spreadsheet LCA (functions), ranking keyword, kembalikan ringkasan
  fungsi (nama, file, baris, kategori, purpose, input/output,
  callsFunctions). Ini **prioritas** di system prompt.
- `WorkspaceMemory.buildMemoryContext(projectId, query, maxChars)` —
  memori relevan.
- Bila LCA kosong atau belum tersedia, fallback ke daftar file +
  smartRetrieve ringan.

### 7B. LCA di Spreadsheet

Delapan sheet di Spreadsheet `SPREADSHEET_ID` (dibuat otomatis oleh
`lcaMeta`):
- LCA_Projects: projectKey, name, role, stack, repoUrl, scriptId,
  description, mainFiles, relations, updatedAt
- LCA_Files: projectKey, filePath, language, lineCount, purpose, hash,
  updatedAt
- LCA_Functions: projectKey, filePath, functionName, category, trigger,
  input, output, purpose, callsFunctions, startLine, endLine, hash,
  updatedAt, verified
- LCA_Relations: fromProject, toProject, fromFile, toFile, mechanism,
  description
- LCA_Rules: ruleCode, projectKey, module, title, detail
- LCA_Meta: key, value
- LCA_CodeChunks: ownerType, ownerId, chunkIndex, content
- LCA_Archives: timestamp, fileName, ref, rowCount, note

Actions di `Code.gs`: lcaMeta, lcaGetIndex, lcaSync, lcaSearch,
lcaGetCode. Frontend: `long-code-analysis.js` (WorkspaceLCA). Sync
dilakukan otomatis (debounced 3s) setelah simpan/hapus file, atau
manual via tombol Index Project.

Aturan LCA (penting):
- Kode sumber TIDAK disimpan di LCA_Functions (hanya ringkasan).
- Kode asli (jika perlu) diambil via `lcaGetCode(ownerType, ownerId)`
  (dari LCA_CodeChunks) atau dari file lokal via IndexedDB.
- `purpose` boleh diisi lewat AI: fungsi `fillPurposesWithAI(projectId, maxItems)`
  mengirim batch 8 fungsi (tanpa kode penuh, hanya snippet pendek)
  ke Chat untuk diringkas 1 kalimat → simpan ke sheet.
- `verified` menandai fungsi yang sudah direview manual.

### 7C. Smart retrieval saat LCA tersedia

Saat prompt dibentuk:
1. Ambil `projectKey` + `linkedProjects` (berdasarkan `linkedRegistryKeys`).
2. Baca LCA via `lcaSearch(projectKey, query, 10)` (maks 10 hasil
   per project; setiap hasil = ringkasan fungsi ≤ 200 token).
3. Tambahkan daftar file project (maks 40 path) + snapshot state.
4. Jika LCA kosong → jatuh ke `WorkspaceIndexer.smartRetrieve` ringan.
5. Tambahkan `WorkspaceMemory.buildMemoryContext`.

Karena LCA memuat ringkasan (bukan kode), total system prompt tetap
kecil (< ~4000 token) — menghindari 413 Groq dan 404 Gemini yang
muncul sebelum LCA dipakai.

---

## 8. DEVELOPER WORKSPACE (aktual)

### 8A. Projects (Project Utama)

- + New Project, Edit, Hapus, Cari.
- Active Context (satu project aktif; dipakai Chat & Agent).
- Project Detail (halaman penuh, bertingkat):
  - Header: nama, deskripsi, status, identity chips:
    Key, Registry, GitHub (owner/repo@branch), Apps Script (copy ID),
    URL Web (Buka URL Web), Link ke Registry lain.
  - Toolbar: Active Context toggle, Index Project, AI Agent,
    Buat Context Package, Gabung ke Project Lain, Rapikan Duplikat File,
    Export JSON, Export ZIP, Pull/Push GitHub, Pull/Push Apps Script,
    Buka URL Web, Backup ke Drive, Ambil dari Drive.
  - File browser bertingkat: role Frontend / Backend / Manual (dari
    `file.role`); role Frontend menampilkan file frontend dulu, klik
    folder per source (registryKey) untuk detail.
  - + Add File (buka halaman editor penuh), Cari file.
  - Metadata & Project Context (collapsible).

- Project Registry (panel di bawah Projects):
  - Entry di Script Properties `PROJECT_REGISTRY`.
  - Key Registry, Label, Role, Target Project Key (existing/new),
    Repo GitHub, Branch, Apps Script ID, URL Web (Netlify/Vercel/GH
    Pages), Link ke Registry lain, Metadata Project.
  - Import: pull file via GitHub/Apps Script; auto-detect project match
    (nama, projectKey, repoUrl, scriptId, registryKey) → konfirmasi
    sebelum duplikat.
  - Auto-import sumber ke "Project Utama" yang sudah ada atau baru.
  - Status per entry: "✅ Import terakhir berhasil" atau "❌ gagal".
  - Hybrid: 1 entry bisa berisi GitHub + Apps Script + URL Web sekaligus.

- Dedupe: `dedupeProjectFilesInDb` (hapus duplikat per path, utamakan
  registryKey lalu updatedAt) dan `dedupeDuplicateProjects` (gabung
  project dengan nama sama). Tombol "🧹 Rapikan Duplikat File" di
  detail dan "🧹 Rapikan Project Duplikat" di Projects.

- Merge: `mergeProjects(sourceId, targetId)` — pindahkan file unik,
  timpa jika versi lebih baru; merge metadata; hapus source.

### 8B. File Manager & Editor

- File: path (relatif), language, content, source (github|appscript|manual),
  role (frontend|backend|manual), registryKey.
- Editor halaman penuh (`fileEditorTemplate`): nomor baris, highlight
  ringan (komentar/string/keyword/number), cari, lompat fungsi, Find &
  Replace (Enter/Shift+Enter, ↑/↓, Replace, Replace All, toggle Aa,
  match counter). Textarea tetap jadi input utama.
- Role section header + source bar: menampilkan ringkasan per registry
  key (label, GitHub/GitHub@branch, Apps Script short ID, URL Web) plus
  tombol pull/push khusus source tsb.
- Tombol per file: Buka / Edit, Hapus. Tombol Versi (jika ada riwayat)
  untuk rollback.

### 8C. Import/Export

- Export JSON (project + files + role/source/registryKey) & Export ZIP
  (uncompressed; isi + project-context.md).
- Import ZIP/JSON → buat project atau match ke project lama.
- Import GitHub (Token): pull repo via backend (`githubImportRepo`),
  pilih role, auto-match ke project lama.
- Pull/Push GitHub (via backend): commit memakai base_tree, file repo
  lain tidak terhapus. Hanya file ber-source=github yang dikirim.
- Pull/Push Apps Script (via backend): hanya file ber-source=appscript.
  Penggantian seluruh isi editor (perlu konfirmasi ganda).
  Ingatkan Deploy New version setelah Push (tidak bisa via API).

### 8D. Code Indexer (regex)

`code-indexer.js`: indexProject (functions, params, globals, calls,
callGraph); smartRetrieve (keyword ranking). Disimpan di store
`indexes`. Tetap ada sebagai fallback bila LCA belum siap.

### 8E. AI Agent

`ai-agent.js`: generate plan (JSON {summary, operations:[{path, action,
content, reason}]}); diff per file via `WorkspaceEditor.computeDiff`;
Apply (persetujuan user) → simpan versi lama ke store `versions`,
update file, index ulang project. Rollback per versi.
Mode AI Agent tidak memotong riwayat; model dipilih dari chain normal.

---

## 9. DATA ANALYST

Halaman Data Analyst (lokal):
- Input: upload CSV/TSV/JSON, ambil dari File Project, tempel teks.
- Analisis: jumlah baris/kolom, format, statistik numerik (sum, avg,
  median, min, max), kategori teks (unik, top 5), preview tabel 50
  baris pertama.
- Aksi: Kirim Ringkasan ke AI Chat (prefill prompt), Simpan Hasil
  (documents type dataset-analysis).

## 10. DOCUMENT ANALYSIS

- Format: TXT/MD/CSV/JSON/HTML/JS/GS/CSS/XML/LOG; PDF, DOCX, XLSX
  (butuh internet sekali untuk memuat pdf.js/mammoth.js/SheetJS dari
  CDN).
- Ringkasan: nama, karakter, kata, baris, heading, kata kunci, cuplikan.
- Aksi: Kirim Ringkasan ke AI Chat, Simpan Hasil (documents type
  document-analysis).

## 11. MEMORY CENTER

`memory.js` (WorkspaceMemory):
- Tiga tipe memory: project-memory, conversation-memory,
  knowledge-memory. Disimpan di store `documents` (type sesuai).
- UI: cari, filter tipe/project, tambah/edit/hapus, kirim ke Chat,
  Ringkas Chat Aktif (bikin draft conversation-memory).
- `buildMemoryContext(projectId, query, maxChars)` — ranking keyword +
  bobot tipe + recency; dipakai di system prompt & handoff.

## 12. TOKEN & USAGE TRACKER

`cost-tracker.js` (WorkspaceCost): catat pemakaian token per provider/
model dari response API; total request, prompt, completion, total token;
log 10 terakhir; tombol Refresh & Reset. Kartu di Settings.

## 13. STORAGE SYSTEM (IndexedDB v5)

Database `AIWorkspaceDB`, versi 5, 8 store (semua `keyPath: id` kecuali
settings `key`):

- conversations: {id, title, model, projectId, messages[], updatedAt}
- projects: {id, projectKey, name, description, stack, repoUrl, scriptId,
  netlifyUrl/webUrl, registryKey, linkedRegistryKeys[], githubBranch,
  status, context, createdAt, updatedAt}
- files: {id, projectId, path, language, content, source, role,
  registryKey, createdAt, updatedAt}
- documents: {id, type, title, summary, content?, meta, createdAt,
  updatedAt}
- versions: {id, fileId, projectId, path, content, reason, model,
  createdAt}
- indexes: {projectId, files[], callGraph, fileCount, functionCount,
  updatedAt}
- syncQueue: {id, type, payload, createdAt}
- settings: {key, value}

Backup/restore: `exportBackup()` (semua 8 store + schemaVersion) dan
`importBackup(data)` (put per store; data dengan ID sama ditimpa).
Nama database/store jangan diubah tanpa migrasi.

## 14. CLOUD SYNC & BACKUP

### 14A. Google Drive (via Apps Script)

- Folder `AI Workspace Backups` (default) di Drive pemilik Apps Script.
- `ai-workspace-latest.json` (selalu ditimpa) + snapshot opsional
  (`ai-workspace-backup-YYYYMMDD-HHMMSS.json`) saat tombol Backup.
- `Projects/<Nama Project Utama>/_project.json` + file Frontend/Backend/
  Manual (dibuat hanya jika `projectFolders: true`).
- Log opsional ke sheet `BackupLog` (SPREADSHEET_ID).
- `handleDriveRestore` mendukung `fileId` atau `latest: true`.
- Auto Backup di Drive masih ada, tapi default pindah ke GitHub (lihat
  §14B).

### 14B. GitHub data repo privat (default Auto Backup)

- Script Properties: `WORKSPACE_DATA_REPO = owner/repo` (private repo
  baru, bukan repo kode), `WORKSPACE_DATA_BRANCH` (default `main`).
- Actions di `Code.gs`: `workspaceBackupGithub` (commit
  `workspace-latest.json` ke branch; gunakan `/git/blobs/{sha}` untuk
  file > 1 MB), `workspaceRestoreGithub` (ambil content; fallback
  `/git/blobs/{sha}` bila > 1 MB).
- Frontend: `WorkspaceSync.backupToGithub()` / `restoreFromGithub()`.
- Auto Backup di `runAutoBackup()` mengikuti `settings.autoBackupTarget`
  (default `github`).
- Drive tetap tersedia sebagai alternatif (tombol manual).

### 14C. Auto Backup & debounce

- `wrapDbForAutoSync()` membungkus metode simpan/hapus untuk memicu
  `scheduleAutoBackup()` (debounce ~2.5 dtk).
- Cooldown bila gagal (5 menit untuk quota/429, backoff bertahap
  untuk error lain).
- `pullDriveIfNewer` hanya aktif saat target = Drive; prompt modal hanya
  sekali per versi remote (`dismissedRemoteUpdatedAt`).
- Auto Backup tidak membuat snapshot/folder setiap kali; snapshot hanya
  saat tombol manual.

### 14D. QR Pairing

- Settings → Tampilkan QR Pairing (meng-encode backendUrl + accessToken
  ke URL hash). Scan di HP → buka aplikasi → auto isi Settings
  (`consumePairingHash`).

### 14E. Sync Queue offline

- Aksi gagal (backup/sync) masuk antrean (`syncQueue`), dicoba lagi saat
  online atau lewat tombol "Proses Antrean".

## 15. KEAMANAN (aktual)

- API key & GITHUB_TOKEN hanya di Script Properties.
- ACCESS_TOKEN backend melindungi action; semua request wajib token
  (kecuali bila ACCESS_TOKEN sengaja dikosongkan).
- Backend Web App: Execute as Me, access Anyone (perlu ACCESS_TOKEN).
- Repo data privat wajib `private` dan berisi data pribadi; jangan
  publik.
- Backup workspace (chat, memory, memory, dll) bisa berisi informasi
  sensitif → data repo privat + Drive pemilik saja.
- Frontend tidak pernah menyimpan API key provider.
- Backend pakai Google Cloud Project sendiri (bukan default), untuk
  mengaktifkan API Apps Script/Drive/Sheets yang independen.
- OAuth Consent Screen External + Test Users ditambahkan agar bisa
  consent `script.projects`.
- Scope Apps Script backend (appsscript.json):
  script.external_request, drive, spreadsheets, script.projects.

## 16. PWA

- `manifest.json` (name, short_name, start_url, display standalone,
  icons icon.svg, shortcuts Chat/Projects/Memory).
- `service-worker.js` (cache APP_SHELL, network-first untuk same-origin,
  fallback offline ke index.html).
- Topbar: badge Online/Offline, tombol ☁ (Sync Drive), tombol ↻
  (update SW + reload), tombol ⬇ Install (beforeinstallprompt), tombol ?
  (Help).
- Shortcut keyboard `?` → Help. Hash shortcuts `#page=chat|projects|
  memory` (dibuka via service worker shortcut).
- Untuk WebAPK penuh (Android), sediakan icon PNG 192/512 di root.
- Catatan: `apple-mobile-web-app-capable` deprecated → pakai
  `mobile-web-app-capable` (tetap tambahkan keduanya).

## 17. HELP CENTER

`help.js` (WorkspaceHelp): modal panduan lengkap dengan pencarian,
navigasi kiri, topik sesuai halaman aktif (`PAGE_TO_SECTION`),
kartu "Bantuan & Panduan" di Settings, tombol ? topbar + menu Bantuan.
Konten mencakup ringkasan, setup backend/GCP, chat, project/registry,
pull/push GitHub/Apps Script, agent, external, analyst, documents,
memory, backup/cloud sync, daftar tombol/navigasi, troubleshooting,
roadmap.

## 18. STRUKTUR FILE AKTUAL (root repo)

Frontend (flat, root):
- index.html, app.js, style.css, storage.js
- manifest.json, service-worker.js, icon.svg
- sync.js, code-indexer.js, code-editor.js, ai-agent.js, chat-advanced.js
- memory.js, cost-tracker.js, project-io.js
- help.js, github-sync.js, project-registry.js
- long-code-analysis.js, model-manager.js, meta-skills.js

Backend:
- Code.gs (Apps Script)
- appsscript.json

Opsional backup:
- backend/apps-script/Code.gs (salinan repo, opsional)

Data repo privat:
- `ai-workspace-data` (workspace-latest.json)

URUTAN PEMUATAN SCRIPT di index.html (penting):
storage.js → sync.js → code-indexer.js → code-editor.js → ai-agent.js →
chat-advanced.js → memory.js → cost-tracker.js → project-io.js →
help.js → github-sync.js → project-registry.js →
long-code-analysis.js → meta-skills.js → model-manager.js → app.js.
(meta-skills sebelum model-manager.)

## 19. KONDISI MODUL AKTUAL — SUDAH vs BELUM

### SUDAH berfungsi
- AI Chat multi-provider gratis (Gemini/Groq/OpenRouter), rotasi key
  sampai 4 per provider, fallback lintas model via modelCandidates.
- Model Manager (5 mode), meta-skills (26), domain-skills (11),
  deteksi mode/skill otomatis.
- AI Chat UI: markdown rich, copy chat, regenerate, lampiran, info bar,
  preferensi model/mode/skill persist.
- History, Search, Open, Delete.
- Projects (Project Utama), Active Context, Project Detail bertingkat,
  browser folder role Frontend/Backend/Manual, file editor halaman
  penuh + Find/Replace + nomor baris + lompat fungsi.
- File Manager CRUD, Versi/Rollback (dari AI Agent).
- Import ZIP/JSON, Export JSON/ZIP.
- GitHub Sync: Import/Pull/Push (backend Apps Script, base_tree,
  deteksi duplikat project/file).
- Apps Script Sync: Pull/Push via Script ID (perlu OAuth scope
  script.projects, API aktif, akun Editor).
- Project Registry di Script Properties: entry hybrid
  (GitHub + Apps Script + URL Web), target Project Utama, auto-match.
- Long Code Analysis di Spreadsheet (8 sheet LCA_*), sinkron otomatis
  debounced, preview & retrieval ringan untuk prompt.
- External & Handoff: Context Package (project + files + memory +
  conversation), Copy/Download, layanan Claude/DeepSeek/Gemini Web.
- Data Analyst (CSV/TSV/JSON lokal), Document Analysis (teks + PDF/
  DOCX/XLSX online parser).
- Memory Center (3 tipe), Token Usage Tracker.
- Settings: default model, compact mode, provider badges, Backend URL +
  Access Token + Simpan & Uji, QR Pairing, Backup/Import JSON, Danger
  Zone, Cloud Sync Drive + Spreadsheet log, Backup/Restore GitHub,
  tombol dedupe project.
- Cloud Sync Drive: Backup latest + snapshot, folder Projects per
  Project Utama, Restore latest, daftar backup Drive + Restore.
- Auto Backup (default target GitHub) dengan debounce + cooldown;
  Auto Sync Drive (pull latest) opsional bila target = Drive.
- PWA (manifest + SW + offline shell), install prompt, shortcuts,
  Online/Offline badge, tombol refresh SW.
- Help Center.
- tesMegaFrontend ~146 cek.
- Antrean offline (syncQueue).

### BELUM / ditunda

#### A. Belum dikerjakan sama sekali
1. MCP Connector (External Chat Tingkat 3) — butuh server MCP terpisah.
2. OCR PDF scan/gambar.
3. Panel kanan tiga-kolom (desktop) — sidebar + main baru ada 2 area.
4. Ganti editor ke CodeMirror/Monaco — masih `<textarea>` + highlight
   ringan + nomor baris + Find/Replace.
5. Diff antar versi file (v1 vs v2 side-by-side) — baru tombol Versi
   untuk rollback; diff hanya di AI Agent plan.
6. Preview perubahan manual sebelum Simpan (diff di editor manual).
7. Bandingkan perubahan vs repo GitHub sebelum Push.
8. Hapus 1 fungsi di dalam file via AI Agent (baru aksi delete file
   di plan AI Agent).
9. Pengujian otomatis setelah AI Agent apply plan (alur v1 minta
   "PENGUJIAN" sebelum persetujuan).
10. Update Project Memory otomatis setelah AI Agent apply plan.
11. Data Analyst: XLSX & Google Spreadsheet langsung (baru CSV/TSV/
    JSON; XLSX hanya lewat Document Analysis).
12. Data Analyst: chart/grafik, template HR (turnover, produktivitas,
    perbandingan periode, tren).
13. Document Analysis: bandingkan 2 dokumen, ekstraksi data terstruktur
    (field/tabel), generator laporan.
14. Field Project Context native (database schema, catatan debugging,
    riwayat perubahan project, keputusan pengembangan, dokumentasi).
    Saat ini hanya ada 1 field `context` (teks) + file `.md` opsional.
15. Dependency analysis antar file (bukan hanya callGraph fungsi).
16. Deep Project Analysis bertahap (alur 5 tahap sebagai tombol).
17. Sinkronisasi balik dari External Chat (tarik jawaban otomatis).
18. Penanganan konflik per-field (restore menimpa ID sama).
19. Chat History: search, export 1 percakapan, rename judul.
20. Model Manager: edit/hapus/tambah model lewat UI (masih hardcoded
    di `model-manager.js`).
21. LCA: tombol UI "Isi Purpose dengan AI" (fungsi `fillPurposesWithAI`
    sudah ada di `long-code-analysis.js`, tapi belum ada tombol).
22. Project Registry di Script Properties — belum sinkron antar akun/
    user (shared per backend).

#### B. Sengaja ditunda (keputusan bersama)
- API berbayar (Claude/DeepSeek API) — pakai External Web + Handoff.
- Menjalankan kode project otomatis (v1 §10 menyebut bukan prioritas).
- Local AI (Ollama) — hanya badge status di Settings.
- CodeMirror/Monaco — diputuskan tetap textarea ringan agar
  mobile-friendly.
- Multi-user/Auth — single-user personal dulu.

#### C. Sudah ada, tapi belum optimal
- Auto-pull Drive real-time multi-device penuh (baru prompt periodik
  saat target=Drive; Auto Backup GitHub tidak auto-merge).
- Auto-merge per field (restore menimpa ID sama).
- Deploy New version otomatis di Apps Script setelah Push (tetap
  manual dari editor Apps Script).
- Form upload manual untuk file project (cukup + Add File / import
  ZIP / GitHub / Apps Script).
- Streaming SSE asli dari Apps Script (progressiveReveal dimatikan
  demi markdown utuh).

## 20. BUG / PERBAIKAN YANG MASIH PERLU DIVERIFIKASI

Perbaikan berikut sudah dikirim tapi wajib verifikasi setelah commit
dan Unregister Service Worker → Ctrl+Shift+R:

1. **app.js baris ~2991**: ada `});` + `}` + `renderProjectsList();`
   dobel di akhir setupProjects. Perbaikan: hapus 2 baris berlebih.
   (gejala: Uncaught SyntaxError: Unexpected token ')')
2. **renderBrowserFilesInto** (app.js): prefix role frontend/backend
   harus dibuang saat masuk role; bila belum, `frontend/ui.js` tampil
   sebagai folder `frontend`.
3. **Tes #50/#51 File Editor**: harus pakai selector
   `.file-card:not(.file-folder-card)` + polling `data-editor-shell`.
4. **Tes assertion buildSkillPrompt**: sudah ganti dari `Active Skill`
   ke `Core Quality Rules` + `Domain Skill`.
5. **Duplikasi file project**: pastikan patch dedupe di
   project-registry.js + project-io.js aktif; sisa duplikat bisa
   dibersihkan via tombol 🧹 Rapikan Duplikat File / 🧹 Rapikan Project
   Duplikat, atau Console snippet `dedupeDuplicateProjects()`.
6. **Restore GitHub > 1MB**: pastikan `handleWorkspaceRestoreGithub`
   memakai fallback `/git/blobs/{sha}`. Wajib Deploy New version.
7. **Auto Backup GitHub**: pastikan `settings.autoBackupTarget` default
   `"github"`, `runAutoBackup()` memilih target sesuai, dan
   `pullDriveAuto()` tidak jalan jika target bukan `drive`.
8. **Fallback modelCandidates + 4 key**: pastikan `Code.gs` baru
   (handleChat + callWithRotationRaw + isRequestTooLargeError) sudah
   di-deploy; frontend sudah mengirim `modelCandidates`.

## 21. KEPUTUSAN PROYEK (tidak boleh terlupakan)

| Aspek | Keputusan |
|---|---|
| Nama | AI Workspace |
| Frontend | HTML/CSS/JS vanilla, flat di root repo |
| Hosting | GitHub Pages (repo themanoflegend/ai-workspace-app) |
| Backend | Google Apps Script (`Code.gs`), Web App access Anyone + ACCESS_TOKEN |
| Backend Cloud | Google Cloud Project sendiri "AI Workspace Backend" (bukan default) |
| Local DB | IndexedDB `AIWorkspaceDB` v5 (8 store) |
| Log & LCA | Google Spreadsheet (`SPREADSHEET_ID`), sheet BackupLog/SyncLog/LCA_* |
| Backup data | GitHub data repo privat (default auto) + Google Drive (alternatif/manual) |
| AI API | Gemini/Groq/OpenRouter (gratis), 4 key max per provider |
| Model berbayar | Tidak dipakai (Claude/DeepSeek via External Web) |
| Mode | auto, coding, reasoning, analysis, chat |
| Skills | 26 meta (5 core selalu aktif) + 11 domain |
| Chat history | Disimpan penuh (tidak dipotong) |
| System prompt | LCA ringkasan + daftar file + memory + skill prompt |
| PWA | Ya (manifest + SW + icon.svg) |
| Target device | HP (Android) & laptop, mobile-first |
| Editor | Halaman penuh + Find/Replace + nomor baris + lompat fungsi |
| Edit via AI | Wajib persetujuan user (AI Agent, diff, versions, rollback) |
| Multi-user/Auth | Belum (personal dulu) |

## 22. TUGAS PERTAMA UNTUK AI BERIKUTNYA

1. Baca dokumen ini + cek file aktual repo (minimal `app.js` versi
   terakhir, `Code.gs`, `index.html`). Jangan menulis ulang file besar
   tanpa memverifikasi versi terkini.
2. Fokus bereskan 8 perbaikan di §20 (bug & verifikasi) satu per satu;
   minta screenshot/console bila ada yang gagal.
3. Jika semua bersih, prioritaskan pekerjaan berikut (urut disarankan):

   **Prioritas 1 — Project Context native (kecil, berdampak)**
   - Tambah field native di project: `dbSchema`, `debugNotes`,
     `changeLog`, `decisions`, `docs` (bisa string/array).
   - Tampilkan di form Project + Project Detail (collapsible).
   - Sertakan di `buildProjectSystemPrompt` + `generateContextPackage`.

   **Prioritas 2 — LCA Purpose lewat AI (fungsi sudah ada)**
   - Tombol "Isi Purpose dengan AI" di Project Detail → panggil
     `WorkspaceLCA.fillPurposesWithAI(project.id, 8)`.
   - Tampilkan hasil ke user untuk verifikasi sebelum tanda `verified`.

   **Prioritas 3 — Diff antar versi file**
   - Pakai `WorkspaceEditor.computeDiff(vLama, vBaru)` di modal
     "Versi": tampilkan 2 versi + tombol rollback.

   **Prioritas 4 — Preview perubahan manual sebelum Simpan**
   - Saat Simpan di editor, tampilkan diff singkat (opsional toggle).
   - Jangan sampai memperlambat alur: default langsung simpan,
     preview opsional.

   **Prioritas 5 — Bandingkan vs repo GitHub sebelum Push**
   - Sebelum Push, panggil GitHub contents untuk daftar path di repo,
     bandingkan `updatedAt` / hash; tampilkan file baru / berubah /
     tidak berubah.

   **Prioritas 6 — Model Manager lewat UI**
   - Tambah/hapus/edit model di Settings (simpan di Script Properties
     `MODEL_CATALOG` + cache IndexedDB).
   - Validasi: provider harus Gemini/OpenRouter/Groq; `category` paid
     wajib konfirmasi; `modelId` tidak boleh duplikat.

   **Prioritas 7 — Data Analyst tingkat lanjut (jika dibutuhkan)**
   - Chart/grafik (bar/line/pie ringan SVG, tanpa library berat).
   - Import XLSX langsung (pakai SheetJS yang sudah dimuat untuk
     Document Analysis) + Google Spreadsheet via backend.
   - Template HR (turnover, produktivitas, perbandingan periode).

   **Prioritas 8 — Document Analysis tingkat lanjut**
   - Bandingkan 2 dokumen (diff section + kemiripan).
   - Ekstraksi field terstruktur (regex + AI opsional).
   - Generator laporan Markdown.

   **Prioritas 9 — Panel kanan tiga-kolom (desktop)**
   - Tampilkan Project Context, file, model aktif, memory di panel
     kanan. Mobile: drawer.
   - Hanya desktop; mobile-first tetap sidebar + main.

   **Prioritas 10 — Auto-update Memory & Index setelah AI Agent**
   - Setelah apply plan: refresh Project Memory (bila ada memory
     terkait file yang berubah) + jalankan pengujian ringan (lint/
     parse) sebelum menandai sukses.

   **Opsional (lanjutan, butuh keputusan user)**
   - MCP Connector (butuh server aman).
   - Sinkronisasi balik External Chat.
   - Penanganan konflik per-field (auto-merge).
   - Streaming SSE (butuh dukungan backend/proxy).
   - Multi-user/Auth.

4. Jangan menyentuh API key, ACCESS_TOKEN, atau Script Properties
   tanpa persetujuan user.

## 23. KRITERIA KEBERHASILAN FASE 1 (SUDAH TERLAMPAUI)

Semua kriteria Fase 1 awal sudah tercapai, bahkan melampaui:
- Dashboard, navigasi 9 halaman, responsive mobile/laptop.
- Chat lokal + multi-provider + fallback + token tracker.
- History, Settings, Project CRUD + Registry + file/editor.
- IndexedDB v5 stabil + backup/restore JSON + Drive + GitHub.
- PWA + Help Center + LCA + Memory + Analyst/Documents + Agent.

Status saat ini bisa dianggap Fase 1+2+3+4 berjalan (dengan LCA),
Fase 5 (AI Agent) berfungsi dasar, Fase 6 (Analyst/Documents) dasar
lengkap.

## 24. PENUTUP

Perlakukan dokumen ini sebagai acuan utama. Setiap perubahan harus
menyebut file terdampak, jenis perubahan (kode lengkap vs patch),
dan daftar pengujian yang harus dijalankan. Pertahankan arsitektur
local-first, mobile-first, hemat biaya, dan berbasis data aktual.

Tujuan akhir: satu lingkungan kerja AI yang mampu mengelola
percakapan, project, kode, data, dokumen, dan konteks lintas model AI
dalam satu aplikasi, dengan fallback aman dan biaya minimal.

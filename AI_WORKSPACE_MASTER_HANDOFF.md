# AI WORKSPACE — MASTER HANDOFF DOCUMENT (v3)

Project Blueprint, Technical Specification & Actual Development Status
Last updated: Desember 2026 (menggantikan v2)

---

## 0. CATATAN PENTING

Dokumen ini menggantikan handoff v2. Arsitektur tetap: frontend flat di root repo,
IndexedDB `AIWorkspaceDB` v5, backend Apps Script `Code.gs`, LCA di Spreadsheet,
backup default GitHub data repo privat (`WORKSPACE_DATA_REPO`).

Insiden yang pernah terjadi & sudah ditangani (verifikasi ulang setelah revert/rollback):
- Commit `4b9bf45` ("Update from AI Workspace") menimpa 5 file dengan state lokal lebih lama.
  Pulihkan dari parent `c3647a4` (revert / ambil file dari commit tersebut), lalu Pull ulang.
- `SyntaxError: Identifier 'sidebar' has already been declared` di `app.js` terjadi karena
  deklarasi ganda / file dimuat dua kali. Pastikan `const sidebar` hanya sekali dan
  `<script src="app.js">` hanya sekali di `index.html`.
- `service-worker.js` v25 punya syntax error (koma hilang setelah `model-manager.js`),
  `team-agent.js` tidak masuk `APP_SHELL`, `CACHE_NAME` lama → SW gagal install/update.
  Sudah diperbaiki ke `CACHE_NAME = "ai-workspace-shell-v26"` + daftar lengkap.
- `index.html` belum memuat `<script src="team-agent.js">` di antara `model-manager.js` dan `app.js`.
  Sudah diperbaiki.

---

## 1. INSTRUKSI UNTUK AI BERIKUTNYA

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

## 2. VISI DAN TUJUAN PROJECT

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
| Frontend | HTML/CSS/JS vanilla | root repo (flat) |
| Hosting | GitHub Pages | themanoflegend/ai-workspace-app |
| Local DB | IndexedDB v5 `AIWorkspaceDB` (8 store) | browser |
| PWA | manifest + service worker (v26) + icon.svg | root |
| Backend | Google Apps Script `Code.gs` + `appsscript.json` | Apps Script |
| Backup data | GitHub data repo privat (`WORKSPACE_DATA_REPO`) default + Drive alternatif | repo privat / Drive |
| Log & LCA | Google Spreadsheet (`SPREADSHEET_ID`) | sheet BackupLog, SyncLog, LCA_* |
| AI API | Gemini, Groq, OpenRouter (multi-key 1–4) | via backend |
| External Chat | Claude Web, DeepSeek Web, Gemini Web | handoff |
| Team Agent | `team-agent.js` (`WorkspaceTeam`) | root, sebelum `app.js` |

Urutan `<script>` di `index.html` (penting):
storage.js → sync.js → code-indexer.js → code-editor.js → ai-agent.js → chat-advanced.js →
memory.js → cost-tracker.js → project-io.js → help.js → github-sync.js → project-registry.js →
long-code-analysis.js → meta-skills.js → model-manager.js → team-agent.js → app.js.

Struktur file tetap FLAT di root.

---

## 4. STRATEGI AI PROVIDER

- Gemini/Groq/OpenRouter free tier; key pool 1–4 per provider di Script Properties.
- Frontend mengirim `modelCandidates` (maks 4). Backend loop kandidat; 404/413 lanjut berikutnya.
- `chat-advanced.js` hanya 1 fetch jika `modelCandidates` ada; tidak lagi loop `fallbackProviders`.
- Timeout 120 dtk (`AbortController`) + cek `navigator.onLine`; error spesifik.
- Model default Gemini: `gemini-3.5-flash-lite`, `gemini-3.8-flash`.
- `Code.gs`: `callWithFixedModelRaw` hanya 1 definisi (duplikat pertama dihapus), `isRequestTooLargeError` men-trigger break → next candidate.
- Model berbayar tidak dipakai; Claude/DeepSeek lewat External Chat.

Skills tetap 2 lapis: 26 meta (`meta-skills.js`, 5 core selalu aktif + BY_MODE) + 11 domain (`model-manager.js`).

---

## 5. AI CHAT

Fitur v2 tetap: model dropdown, mode chips, skill dropdown, info bar, markdown rich,
copy chat, copy per-bubble, regenerate, lampiran, history penuh (tidak dipotong).
Payload chat: `{ action:"chat", provider, modelId, modelCandidates, systemPrompt, messages, projectId }`.
`chatLimit()` masih ada sebagai hook test, tidak dipakai alur chat.
Tombol `👥 Team` di toolbar chat → `WorkspaceTeam.open(activeProjectId)`.

---

## 6. EXTERNAL CHAT & HANDOFF

Context Package (Markdown) berisi:
- Project Context (name, key, status, stack, repoUrl, scriptId, webUrl, description, context,
  linkedRegistryKeys) + field native: `dbSchema`, `debugNotes`, `changeLog`, `decisions`, `docs`.
- `## PROJECT STRUCTURE` — daftar file per role + fungsi terdeteksi (`detectBasicFunctions`).
- `## LCA FUNCTION SUMMARIES` — dari `WorkspaceLCA.buildLcaContext` (timeout 3 dtk, skip jika offline).
- `## SELECTED FILES` — daftar per role/sumber + isi file terpilih.
- Memory Context (`WorkspaceMemory.buildMemoryContext`).
- `## CONVERSATION HISTORY` — mode Full (semua pesan) atau Ringkas (ringkasan topik user + arah jawaban AI, tanpa `[USER]` mentah; tidak memasukkan 12 pesan terakhir penuh).
- `## HANDOFF INSTRUCTION` — memanfaatkan STRUCTURE/LCA sebelum minta file.

Checkbox baru di UI: `Sertakan struktur file`, `Sertakan ringkasan LCA`, dropdown `Mode Riwayat`.
State variabel: `handoffIncludeStructure`, `handoffIncludeLca`, `handoffChatMode`.
Tingkat 3 MCP Connector tetap belum.

---

## 7. PROJECT CONTEXT NATIVE

Field project baru: `dbSchema`, `debugNotes`, `changeLog`, `decisions`, `docs` (string).
Ditampilkan di form Project + Project Detail (collapsible Metadata & Project Context).
Disertakan di `buildProjectSystemPrompt` dan `generateContextPackage`.
AI Agent apply plan otomatis menambah entri ke `changeLog`.

---

## 8. LCA (LONG CODE ANALYSIS)

8 sheet `LCA_*` di Spreadsheet; `lcaSync` backend menulis `LCA_Functions`.
`LCA_CodeChunks` belum diisi otomatis oleh backend (perlu cek/patch terpisah).
Tombol baru di Project Detail: `✨ Isi Purpose LCA (AI)` → `WorkspaceLCA.fillPurposesWithAI(project.id, 8)`.
`scheduleIndexProject` dipanggil setelah simpan/hapus file dan setelah AI Agent apply plan.

---

## 9. TEAM AGENT

File baru: `team-agent.js` (`WorkspaceTeam`).
- 6 role: Planner, Code Reader, Reviewer, Bug Hunter, Test Designer, Doc Writer.
- Paralel maks 3 (`MAX_PARALLEL`), total maks 6 agent; Planner (jika dipilih) jalan lebih dulu.
- Tiap agent memakai `ChatAdvanced.requestWithFallback` dengan `modelCandidates` chain sendiri.
- Aggregator menyatukan hasil menjadi jawaban akhir.
- UI modal terpisah, scrollable (`style.css` fix + inline style).
- Tombol di Chat toolbar (`👥 Team`) dan Project Detail (`👥 Team Agent`).
- Output: Copy per-agent, Copy Laporan (Markdown), Download `.md`,
  `Lanjut di Chat` (modal pilihan: Percakapan Baru / Tambahkan ke Chat Aktif),
  `Simpan ke Memory` (`WorkspaceMemory.saveMemory`, type `project-memory` jika ada projectId,
  else `knowledge-memory`, tags `team-agent`, `handoff`).
- Isi pesan ke Chat = jawaban akhir + ringkasan per-agent (600 char/agent).
- Biaya dicatat via `WorkspaceCost.recordUsage` jika usage tersedia.

---

## 10. DEVELOPER WORKSPACE

Projects, Active Context, Project Detail bertingkat, file browser role Frontend/Backend/Manual,
file editor halaman penuh + Find/Replace + nomor baris + lompat fungsi.
Tombol baru:
- `🕘 Versi` per file → modal riwayat versi + diff + Rollback.
- Checkbox `Preview diff sebelum simpan` di editor file → `confirmDiffModal`.
- `✨ Isi Purpose LCA (AI)` di detail.
- `👥 Team Agent` di detail.
- `⇄ Gabung ke Project Lain` — kini memakai `mergeProjects` dengan `source.registryKey` disimpan ke `linkedRegistryKeys`.
- `🧹 Rapikan Duplikat File` — hanya 1 definisi `dedupeProjectFilesInDb`.
- Cascade delete project (`removeProject` di `storage.js`) — hapus files, index, project-memory docs, syncQueue yang merujuk project.

Import idempotent:
- `project-registry.js` → `resolveTargetProject` cek `linkedRegistryKeys`; `importEntry` update in-place.
- `project-io.js` → `importProjectBundle` fallback `linkedRegistryKeys`; `importFilesToProject` update in-place.
- `sync.js` → `normalizeProjectKeysAfterRestore` setelah restore (dedupe projectKey).

---

## 11. STORAGE SYSTEM

IndexedDB `AIWorkspaceDB` v5, 8 store: conversations, projects, files, documents,
versions, indexes, syncQueue, settings. Field project bertambah (dbSchema, debugNotes,
changeLog, decisions, docs).

`removeProject(id)` cascade: files (via `removeFilesByProject`), index (`removeIndex`),
project-memory docs (type contains "memory"), syncQueue items with `payload.projectId`/`project_id`.
Backup/restore JSON tetap.

---

## 12. CLOUD SYNC & BACKUP

Default auto backup GitHub data repo privat; Drive alternatif/manual.
`handleWorkspaceRestoreGithub` mendukung file > 1 MB via `/git/blobs/{sha}`.
Belum ada restore by commit/ref di UI; pemulihan commit lama manual via GitHub/Import JSON.
Auto backup memakai debounce + cooldown; auto restore Drive hanya saat target=drive.
Setelah restore (`restoreFromDrive`, `restoreLatestFromDrive`, `restoreFromGithub`),
`normalizeProjectKeysAfterRestore()` memastikan projectKey unik.

---

## 13. KEAMANAN

Tidak berubah: API key & GITHUB_TOKEN hanya di Script Properties; ACCESS_TOKEN melindungi backend;
repo data privat; frontend tidak menyimpan API key provider; GCP sendiri + OAuth consent.

---

## 14. PWA

`CACHE_NAME = "ai-workspace-shell-v26"`; `APP_SHELL` memuat semua file JS termasuk `meta-skills.js`,
`model-manager.js`, `team-agent.js`. Service worker network-first, fallback offline ke `index.html`.

---

## 15. HELP CENTER

`help.js` (`WorkspaceHelp`) — modal panduan, topik sesuai halaman, tombol ? topbar + menu Bantuan.
Konten mencakup ringkasan, setup, chat, projects, pull/push, agent, external, analyst, documents,
memory, backup, daftar tombol, troubleshooting, roadmap.

---

## 16. STRUKTUR FILE AKTUAL (root repo)

Frontend (flat, root):
- index.html, app.js, style.css, storage.js
- manifest.json, service-worker.js, icon.svg
- sync.js, code-indexer.js, code-editor.js, ai-agent.js, chat-advanced.js
- memory.js, cost-tracker.js, project-io.js
- help.js, github-sync.js, project-registry.js
- long-code-analysis.js, model-manager.js, meta-skills.js
- team-agent.js (baru)
- AI_WORKSPACE_MASTER_HANDOFF.md

Backend:
- Code.gs (Apps Script)
- appsscript.json

Opsional backup:
- backend/apps-script/Code.gs

Data repo privat:
- `ai-workspace-data` (workspace-latest.json)

---

## 17. KONDISI MODUL AKTUAL — SUDAH vs BELUM

### SUDAH berfungsi
- Semua fitur v2 yang berfungsi (chat multi-provider, fallback, model manager, meta/domain skill,
  projects, file editor, import/export, GitHub/Apps Script sync, registry, LCA, external handoff,
  analyst/documents dasar, memory, cost tracker, settings, cloud sync, PWA, help).
- Fix Failed to fetch (single-fetch + timeout + online check) di chat-advanced.js + Code.gs.
- Handoff Context Package diperkaya (STRUCTURE, LCA, mode Ringkas, field native).
- Project Context native fields (dbSchema, debugNotes, changeLog, decisions, docs).
- Team Agent (6 role, paralel maks 3, aggregator, copy/download/lanjut chat/simpan memory).
- Diff versi file + preview diff manual sebelum simpan.
- Tombol Isi Purpose LCA (AI).
- Cascade delete project (storage.js); cascade parsial di app.js (jika patch A–G sudah diterapkan).
- AI Agent apply plan update changeLog + schedule LCA.
- Data Analyst: XLSX import + grafik SVG sederhana.
- Document Analysis: ekstraksi email/link/tanggal/telepon.
- Import idempotent: registry + project-io update in-place; restore normalizer projectKey.
- `service-worker.js` v26 (syntax error fixed, team-agent.js terdaftar).
- `index.html` memuat `team-agent.js` sebelum `app.js`.
- `tesMegaFrontend` revisi (T1–T6 + polling handoff + blok Team Agent, jika sudah diterapkan).

### BELUM / BUTUH FILE
- Prioritas 5: bandingkan vs repo GitHub sebelum Push (butuh patch di `github-sync.js` — belum).
- Prioritas 6: Model Manager lewat UI (butuh patch di `model-manager.js` — belum).
- Prioritas 9: panel kanan 3 kolom desktop (butuh `style.css` + layout).
- Restore backup by commit/ref di UI.
- LCA CodeChunks terisi otomatis (perlu cek/patch backend + frontend).
- OCR, chart HR template, compare 2 dokumen, report generator penuh, MCP Connector,
  sinkronisasi balik External Chat, streaming SSE, multi-user.
- Auto-merge per field, Deploy New version otomatis Apps Script, upload manual file project.
- Verifikasi ulang seluruh patch setelah insiden rollback `4b9bf45`.

---

## 18. BUG / PERBAIKAN YANG MASIH PERLU DIVERIFIKASI

1. Pastikan `app.js` bebas duplikat `const sidebar` dan file dimuat sekali di `index.html`.
2. Pastikan `service-worker.js` v26 terpasang; Unregister SW + Ctrl+Shift+R.
3. Pastikan `team-agent.js` ada di `index.html` sebelum `app.js`; `WorkspaceTeam` terdefinisi.
4. Pastikan patch fetch (`chat-advanced.js` + `Code.gs`) tidak ikut ter-revert.
5. Pastikan patch handoff A–G (`app.js`) sudah diterapkan (atau gunakan patch ini).
6. Pastikan cascade delete `removeProject` + import idempotent (B1–B4) sudah diterapkan.
7. Jalankan `await tesMegaFrontend()`; pastikan semua PASS dan Console bersih.

---

## 19. KEPUTUSAN PROYEK

| Aspek | Keputusan |
|---|---|
| Nama | AI Workspace |
| Frontend | HTML/CSS/JS vanilla, flat di root repo |
| Hosting | GitHub Pages (repo themanoflegend/ai-workspace-app) |
| Backend | Google Apps Script (`Code.gs`), Web App access Anyone + ACCESS_TOKEN |
| Backend Cloud | Google Cloud Project sendiri "AI Workspace Backend" |
| Local DB | IndexedDB `AIWorkspaceDB` v5 (8 store) |
| Log & LCA | Google Spreadsheet (`SPREADSHEET_ID`), sheet BackupLog/SyncLog/LCA_* |
| Backup data | GitHub data repo privat (default auto) + Google Drive (alternatif/manual) |
| AI API | Gemini/Groq/OpenRouter (gratis), 4 key max per provider |
| Model berbayar | Tidak dipakai (Claude/DeepSeek via External Web) |
| Mode | auto, coding, reasoning, analysis, chat |
| Skills | 26 meta (5 core selalu aktif) + 11 domain |
| Team Agent | multi-role paralel, modal terpisah, bukan 1 AI banyak skill |
| Chat history | Disimpan penuh (tidak dipotong) |
| System prompt | LCA ringkasan + daftar file + memory + skill prompt |
| Handoff mode Ringkas | Ringkasan topik + jawaban AI, tanpa riwayat chat mentah |
| Project Context native | field string di project, disertakan di prompt & handoff |
| Editor | Halaman penuh + Find/Replace + nomor baris + lompat fungsi |
| Diff versi | `WorkspaceEditor.computeDiff/renderDiffHtml` |
| Edit via AI | Wajib persetujuan user (AI Agent, diff, versions, rollback) |
| Import idempotent | Update in-place by path+source; cascade delete project |
| Multi-user/Auth | Belum (personal dulu) |

---

## 20. TUGAS BERIKUTNYA

1. Pastikan repo sudah pulih dari `4b9bf45` (ambil dari `c3647a4`), `app.js` bebas duplikat
   `const sidebar`, `index.html` hanya memuat `app.js` sekali, dan semua patch v3 terpasang.
2. Jalankan `await tesMegaFrontend()`; pastikan semua PASS dan Console bersih.
3. Sisa yang belum dipatch dan butuh file:
   - `github-sync.js`: bandingkan vs repo GitHub sebelum Push (Prioritas 5).
   - `model-manager.js`: CRUD model lewat UI (Prioritas 6).
   - `style.css`: panel 3 kolom desktop (Prioritas 9).
4. Cek LCA CodeChunks: apakah `lcaGetCode` mengembalikan isi; jika kosong, patch backend/frontend
   agar chunk tersimpan.
5. Fitur lanjutan (opsional): OCR, compare dokumen, report generator, auto-merge per field,
   MCP Connector, streaming SSE, multi-user.

---

## 21. KRITERIA KEBERHASILAN

Fase 1–4 berjalan; Fase 5 (AI Agent) berfungsi dasar; Fase 6 (Analyst/Documents) dasar lengkap.
Ditambah: Team Agent, Context Package diperkaya, Project Context native, cascade delete,
import idempotent, service worker v26.

---

## 22. PENUTUP

Perlakukan dokumen ini sebagai acuan utama. Setiap perubahan harus menyebut file terdampak,
jenis perubahan (kode lengkap vs patch find-replace), dan daftar pengujian. Pertahankan
arsitektur local-first, mobile-first, hemat biaya, dan berbasis data aktual.

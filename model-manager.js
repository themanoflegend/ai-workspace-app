var WorkspaceModels = (() => {
    const MODES = [
        { id: "auto", label: "Auto" },
        { id: "coding", label: "Coding" },
        { id: "reasoning", label: "Reasoning" },
        { id: "analysis", label: "Analysis" },
        { id: "chat", label: "Chat" }
    ];

    const MODELS = [
        {
            id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash Lite", provider: "Gemini",
            modelId: "gemini-3.5-flash-lite", category: "free",
            modes: ["chat", "analysis", "coding"],
            description: "Ringan & cepat untuk chat umum, ringkasan, analisis angka ringan."
        },
        {
            id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", provider: "Gemini",
            modelId: "gemini-3.8-flash", category: "free",
            modes: ["reasoning", "coding", "analysis", "chat"],
            description: "Lebih kuat untuk reasoning, kode, dan analisis panjang."
        },
        {
            id: "groq-gpt-oss-120b", label: "GPT-OSS 120B", provider: "Groq",
            modelId: "openai/gpt-oss-120b", category: "free",
            modes: ["reasoning", "coding"],
            description: "Reasoning & matematika canggih; cocok untuk debugging dan logika kompleks."
        },
        {
            id: "groq-qwen3.8-27b", label: "Qwen 3.8 27B", provider: "Groq",
            modelId: "qwen/qwen3.8-27b", category: "free",
            modes: ["coding", "analysis"],
            description: "Coding & analisis; cepat untuk refactor dan pemahaman kode."
        },
        {
            id: "groq-gpt-oss-20b", label: "GPT-OSS 20B", provider: "Groq",
            modelId: "openai/gpt-oss-20b", category: "free",
            modes: ["chat", "coding"],
            description: "Versi ringan GPT-OSS untuk chat & coding cepat."
        },
        {
            id: "openrouter-free", label: "OpenRouter Free", provider: "OpenRouter",
            modelId: "openrouter/free", category: "free",
            modes: ["chat", "reasoning", "coding", "analysis"],
            description: "Router gratis OpenRouter; kualitas bergantung model free yang tersedia."
        }
    ];

    const SKILLS = [
        {
            id: "code-reader", name: "Code Reader", description: "Menjelaskan kode/fungsi/file tanpa mengubah apa pun.",
            modes: ["coding", "reasoning"],
            body: `## Aturan Kerja
- Mode baca saja: jangan mengubah file apa pun.
- Jawab berdasarkan ringkasan LCA / Project Context; ambil kode asli hanya jika ringkasan belum cukup.
- Sebutkan nama file, fungsi, rentang baris bila tersedia.

## Langkah Kerja
1. Cari fungsi/file terkait (LCA lcaSearch atau daftar file).
2. Jika perlu, ambil kode asli via lcaGetCode / IndexedDB.
3. Jelaskan tujuan, alur singkat, input/output, efek samping (Sheet/Drive/HTTP).
4. Sebutkan pemanggil & fungsi yang dipanggil.
5. Catat potensi masalah sebagai catatan, bukan klaim bug.`
        },
        {
            id: "bug-hunter", name: "Bug Hunter", description: "Mencari sumber error dengan hipotesis dan bukti sebelum memberi solusi.",
            modes: ["coding", "reasoning"],
            body: `## Aturan Kerja
- Jangan mengubah file sebelum pengguna setuju.
- Setiap klaim harus punya bukti (baris kode, pesan error, log).
- Usulkan patch minimal.

## Langkah Kerja
1. Baca gejala/error yang dilaporkan.
2. Cari fungsi terkait lewat LCA (kata kunci error/nama fungsi).
3. Ambil kode asli hanya untuk fungsi relevan.
4. Susun 2–3 hipotesis penyebab (urut paling mungkin).
5. Untuk tiap hipotesis: bukti + cara verifikasi singkat.
6. Ajukan patch minimal dan alasan; tunggu persetujuan.`
        },
        {
            id: "code-builder", name: "Code Builder", description: "Membuat fungsi/file baru mengikuti konvensi project.",
            modes: ["coding"],
            body: `## Aturan Kerja
- Ikuti konvensi project: gaya function, error handling, penamaan.
- Jangan menghapus fungsi yang tidak terkait.
- Sajikan kode lengkap untuk fungsi/file baru, bukan potongan acak.

## Langkah Kerja
1. Baca Project Context + LCA untuk fungsi/file terkait.
2. Rancang perubahan sekecil mungkin.
3. Tulis kode lengkap file/fungsi baru dengan input/output jelas.
4. Sebutkan file yang perlu diubah & alasan.
5. Tampilkan diff/posisi perubahan; tunggu persetujuan sebelum diterapkan.`
        },
        {
            id: "refactorer", name: "Refactorer", description: "Merapikan kode tanpa mengubah perilaku.",
            modes: ["coding"],
            body: `## Aturan Kerja
- Perilaku harus tetap sama.
- Tampilkan diff sebelum menerapkan.
- Jangan menambah fitur baru di luar permintaan.

## Langkah Kerja
1. Ambil kode asli fungsi/file yang diminta.
2. Identifikasi duplikasi, fungsi panjang, nama tidak jelas.
3. Usulkan struktur baru (fungsi terpisah, nama lebih jelas, parameter).
4. Tampilkan diff & alasan.
5. Tunggu persetujuan sebelum mengubah file.`
        },
        {
            id: "architect", name: "Architect", description: "Merancang struktur project, data, dan urutan pembangunan.",
            modes: ["reasoning", "coding"],
            body: `## Aturan Kerja
- Fokus pada kebutuhan nyata; hindari over-engineering.
- Pilih stack sederhana & stabil sesuai project (vanilla JS/HTML/Apps Script/GitHub/Drive).
- Simpan hasil rancangan ke Project Context / Memory jika diminta.

## Langkah Kerja
1. Baca Project Context + daftar file/LCA.
2. Tentukan struktur folder & tanggung jawab file.
3. Rancang skema data (IndexedDB/Sheet/API).
4. Daftar endpoint/action & aturan validasi.
5. Susun urutan pembangunan bertahap.`
        },
        {
            id: "planner", name: "Planner", description: "Memecah pekerjaan menjadi langkah kecil terurut.",
            modes: ["reasoning"],
            body: `## Aturan Kerja
- Hasil berupa daftar langkah terurut dan terukur.
- Setiap langkah sebutkan file terdampak dan kriteria selesai.
- Jangan langsung mengubah file.

## Langkah Kerja
1. Ringkas tujuan & batasan.
2. Pecah menjadi task kecil (maks 1–2 file per task).
3. Tandai dependensi antar task.
4. Tambahkan risiko & mitigasi.
5. Tanyakan konfirmasi sebelum eksekusi.`
        },
        {
            id: "gas-helper", name: "Apps Script Helper", description: "Bantuan khusus Google Apps Script (doPost, trigger, deploy).",
            modes: ["coding"],
            body: `## Aturan Kerja
- Ingat batasan Apps Script: eksekusi 6 menit, no localhost, UrlFetchApp butuh scope.
- API key di Script Properties; jangan tulis di frontend.
- Perubahan Code.gs memerlukan Deploy → New version.

## Langkah Kerja
1. Identifikasi action/endpoint & payload.
2. Tulis fungsi handler di Code.gs (doPost/doGet routing).
3. Gunakan getProp, UrlFetchApp, LockService bila perlu.
4. Jelaskan Script Properties yang dibutuhkan.
5. Ingatkan deploy New version setelah perubahan.`
        },
        {
            id: "ui-crafter", name: "UI Crafter", description: "Merancang/memperbaiki tampilan HTML/CSS mobile-first.",
            modes: ["coding", "chat"],
            body: `## Aturan Kerja
- Mobile-first, nyaman di HP & laptop.
- Hindari framework berat; HTML/CSS/JS vanilla.
- Jaga aksesibilitas dasar (kontras, label, tombol cukup besar).

## Langkah Kerja
1. Pahami alur UI yang diminta.
2. Rancang struktur HTML minimal.
3. Tambahkan CSS responsif (breakpoint 700px).
4. Pastikan event handler di app.js tidak bentrok.
5. Sebutkan file yang diubah (index/style/app).`
        },
        {
            id: "data-explainer", name: "Data Explainer", description: "Menjelaskan angka/tren hasil Data Analyst tanpa mengarang.",
            modes: ["analysis"],
            body: `## Aturan Kerja
- Gunakan angka dari ringkasan Data Analyst (Sum/Avg/Median/Min/Max).
- Jangan mengarang angka di luar ringkasan.
- Bedakan fakta (angka) vs interpretasi.

## Langkah Kerja
1. Baca ringkasan statistik & contoh baris.
2. Sebutkan temuan utama (tren, anomali, kategori dominan).
3. Beri interpretasi singkat & rekomendasi lanjutan.
4. Jika data kurang, minta tambahan data.`
        },
        {
            id: "doc-summarizer", name: "Doc Summarizer", description: "Meringkas dokumen hasil Document Analysis.",
            modes: ["analysis", "chat"],
            body: `## Aturan Kerja
- Gunakan ringkasan Document Analysis (heading, kata kunci, cuplikan).
- Jangan mengklaim isi di luar dokumen.
- Kutip bagian penting seperlunya.

## Langkah Kerja
1. Baca ringkasan dokumen.
2. Susun ringkasan: inti, struktur, poin penting.
3. Sebutkan potensi masalah/kekurangan jika ada.
4. Beri rekomendasi tindak lanjut.`
        },
        {
            id: "sync-ops", name: "Sync Ops", description: "Panduan sync/backup/push/pull GitHub & Apps Script.",
            modes: ["coding", "chat"],
            body: `## Aturan Kerja
- Push GitHub hanya file bertanda github; Push Apps Script hanya file appscript.
- Push Apps Script mengganti seluruh isi editor; Pull dulu sebelum Push.
- Setelah Push Apps Script, ingatkan Deploy New version.
- Backup Drive/JSON dan GitHub data adalah snapshot; restore menimpa ID sama.

## Langkah Kerja
1. Identifikasi operasi yang diminta (pull/push/backup/restore/deploy).
2. Sebutkan prasyarat (token, Script ID, URL Web, repo data).
3. Jelaskan langkah sesuai urutan aman.
4. Sebutkan risiko (menimpa data/file di luar project).`
        }
    ];

    function getAll() { return MODELS.filter(m => m.enabled !== false); }
    function getById(id) { return getAll().find(m => m.id === id) || null; }
    function defaultForProvider(provider) { return getAll().find(m => m.provider === provider) || getAll()[0] || null; }
    function getSkill(id) { return SKILLS.find(s => s.id === id) || null; }

    function detectMode(text) {
        const t = String(text || "").toLowerCase();
        if (!t) return "chat";
        // 1. Bug/error → coding (prioritas tertinggi)
        if (/(bug|error|gagal|salah|fix|perbaiki|debug|exception|tidak jalan)/.test(t)) return "coding";
        // 2. Reasoning sebelum coding umum — "rancang arsitektur modular" tidak boleh tertangkap "modular"
        if (/(arsitektur|rancang|rencana|langkah|strategi|analisis akar|kenapa|mengapa|bandingkan|reasoning|evaluasi)/.test(t)) return "reasoning";
        // 3. Coding umum
        if (/(refactor|rapikan|rename|pecah|modular|struktur kode|fungsi baru|buat fungsi|tambah fitur|implementasi|koding|kode|script|html|css)/.test(t)) return "coding";
        // 4. Analysis
        if (/(hitung|rata-rata|total|tren|statistik|data|csv|grafik|angka|persen|perbandingan angka)/.test(t)) return "analysis";
        return "chat";
    }

    function detectSkillId(text, mode) {
        const t = String(text || "").toLowerCase();
        if (/(bug|error|gagal|salah|fix|perbaiki|debug|exception)/.test(t)) return "bug-hunter";
        if (/(refactor|rapikan|rename|pecah|modular)/.test(t)) return "refactorer";
        if (/(buat|tambah|implement|build|fungsi baru|file baru|kode baru)/.test(t)) return "code-builder";
        if (/(arsitektur|rancang|struktur|modular|folder)/.test(t)) return "architect";
        if (/(rencana|langkah|task|plan)/.test(t)) return "planner";
        if (/(apps script|dopost|doget|trigger|deploy|clasp|properties)/.test(t)) return "gas-helper";
        if (/(html|css|ui|form|layout|mobile|tampilan)/.test(t)) return "ui-crafter";
        if (/(data|csv|statistik|rata-rata|tren|angka|grafik)/.test(t)) return "data-explainer";
        if (/(dokumen|pdf|docx|ringkas|ringkasan)/.test(t)) return "doc-summarizer";
        if (/(sync|backup|push|pull|github|drive|restore|deploy)/.test(t)) return "sync-ops";

        if (mode === "coding") return "code-builder";
        if (mode === "reasoning") return "planner";
        if (mode === "analysis") return "data-explainer";
        return "";
    }

    function resolveModeAndSkill(text, modeChoice, skillChoice, projectIsAppScript = false) {
        const chosenMode = MODES.some(m => m.id === modeChoice) ? modeChoice : "auto";
        const effectiveMode = chosenMode === "auto" ? detectMode(text) : chosenMode;

        let domainSkillId = "";
        if (skillChoice && skillChoice !== "auto") {
            if (getSkill(skillChoice)) {
                domainSkillId = skillChoice;
            } else if (window.WorkspaceMetaSkills && WorkspaceMetaSkills.get(skillChoice)) {
                domainSkillId = "";
            }
        } else {
            domainSkillId = detectSkillId(text, effectiveMode);
        }

        let metaIds = [];
        if (window.WorkspaceMetaSkills) {
            metaIds = WorkspaceMetaSkills.getForMode(effectiveMode).slice(0, 4);
            if (chosenMode !== "auto" && skillChoice === "auto") {
                metaIds = metaIds.slice(0, 3);
            }
        }

        // Override domain skill saat project AppScript & prompt relevan
        if (projectIsAppScript && !domainSkillId) {
            const t = String(text || "").toLowerCase();
            if (/(apps script|gas|dopost|doget|trigger|deploy|clasp|properties|sheet|spreadsheet)/.test(t)) domainSkillId = "gas-helper";
            else if (/(html|css|ui|form|layout|mobile|tampilan)/.test(t)) domainSkillId = "ui-crafter";
            else if (/(sync|backup|push|pull|github|drive|restore|deploy)/.test(t)) domainSkillId = "sync-ops";
        }

        return { mode: effectiveMode, chosenMode, skillId: domainSkillId, metaIds };
    }

    function resolveModel(selectedId, fallbackProvider, mode) {
        let model = getById(selectedId);
        if (model && (mode === "auto" || model.modes.includes(mode))) return model;
        if (mode && mode !== "auto") {
            const byMode = getAll().filter(m => m.modes.includes(mode));
            if (byMode.length) {
                const sameProv = byMode.find(m => m.provider === fallbackProvider);
                return sameProv || byMode[0];
            }
        }
        return model || defaultForProvider(fallbackProvider) || getAll()[0];
    }

    function buildSkillPrompt(skillId, metaIds = []) {
        const parts = [];

        if (window.WorkspaceMetaSkills) {
            parts.push("## Core Quality Rules (selalu berlaku)\n" + WorkspaceMetaSkills.buildCorePrompt());
            if (metaIds.length) {
                const modeBlock = WorkspaceMetaSkills.buildPrompt(metaIds);
                if (modeBlock) parts.push("## Mode Rules\n" + modeBlock);
            }
        }

        if (skillId) {
            const sk = getSkill(skillId);
            if (sk) parts.push("## Domain Skill: " + sk.name + "\n" + sk.body);
            else if (window.WorkspaceMetaSkills) {
                const meta = WorkspaceMetaSkills.get(skillId);
                if (meta) parts.push("## Meta Skill: " + meta.name + "\n" + meta.core);
            }
        }

        return parts.join("\n\n");
    }

        const SKILL_MODEL_PREF = {
        "gas-helper": ["groq-qwen3.8-27b", "groq-gpt-oss-120b", "openrouter-free"],
        "code-builder": ["groq-qwen3.8-27b", "groq-gpt-oss-120b", "openrouter-free"],
        "refactorer": ["groq-qwen3.8-27b", "groq-gpt-oss-120b", "openrouter-free"],
        "bug-hunter": ["groq-qwen3.8-27b", "groq-gpt-oss-120b", "openrouter-free"],
        "code-reader": ["gemini-3.8-flash", "gemini-3.5-flash-lite", "groq-qwen3.8-27b", "openrouter-free"],
        "ui-crafter": ["groq-qwen3.8-27b", "groq-gpt-oss-120b", "openrouter-free"],
        "architect": ["groq-gpt-oss-120b", "gemini-3.8-flash", "openrouter-free"],
        "planner": ["groq-gpt-oss-120b", "gemini-3.8-flash", "openrouter-free"],
        "sync-ops": ["gemini-3.8-flash", "groq-gpt-oss-120b", "openrouter-free"],
        "data-explainer": ["gemini-3.8-flash", "gemini-3.5-flash-lite", "openrouter-free"],
        "doc-summarizer": ["gemini-3.8-flash", "gemini-3.5-flash-lite", "openrouter-free"]
    };

    const MODE_MODEL_PREF = {
        coding: ["groq-qwen3.8-27b", "groq-gpt-oss-120b", "openrouter-free"],
        reasoning: ["groq-gpt-oss-120b", "gemini-3.8-flash", "openrouter-free"],
        analysis: ["gemini-3.8-flash", "gemini-3.5-flash-lite", "openrouter-free"],
        chat: ["gemini-3.5-flash-lite", "groq-gpt-oss-20b", "openrouter-free"],
        auto: []
    };

    function resolveModelChain(mode, skillId, selectedModelId) {
        const ids = [];
        const pushId = (id, allowPaid = false) => {
            if (!id || ids.includes(id)) return;
            const m = getById(id);
            if (!m || m.enabled === false) return;
            if (!allowPaid && m.category === "paid") return;
            ids.push(id);
        };

        if (selectedModelId && selectedModelId !== "auto") {
            pushId(selectedModelId, true);
        }
        (SKILL_MODEL_PREF[skillId] || []).forEach(id => pushId(id));
        (MODE_MODEL_PREF[mode] || []).forEach(id => pushId(id));
        getAll().forEach(m => { if (ids.length < 4) pushId(m.id); });

        return ids.slice(0, 4).map(id => getById(id)).filter(Boolean);
    }

    function listAllSkills() {
        const out = [];
        if (window.WorkspaceMetaSkills) {
            WorkspaceMetaSkills.list().forEach(s => {
                out.push({ id: s.id, name: s.name, description: s.description, kind: "meta" });
            });
        }
        SKILLS.forEach(s => {
            out.push({ id: s.id, name: s.name, description: s.description, kind: "domain" });
        });
        return out;
    }

    return {
        MODES, MODELS, SKILLS,
        getAll, getById, defaultForProvider, getSkill, listAllSkills,
        detectMode, detectSkillId, resolveModeAndSkill, resolveModel, resolveModelChain, buildSkillPrompt
    };
})();

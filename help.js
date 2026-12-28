var WorkspaceHelp = (() => {
    const PAGE_TO_SECTION = {
        dashboard: "overview",
        chat: "chat",
        projects: "projects",
        external: "external",
        analyst: "analyst",
        documents: "documents",
        memory: "memory",
        history: "history",
        settings: "settings"
    };

    const SECTIONS = [
        {
            id: "overview",
            title: "Ringkasan & Alur Kerja",
            icon: "🏠",
            keywords: ["mulai", "alur", "ringkasan", "urutan", "panduan awal", "dashboard", "konsep", "local-first"],
            html: `
                <h4>Apa itu AI Workspace?</h4>
                <p>Aplikasi workspace <b>local-first</b> (data utama di IndexedDB perangkat) untuk AI Chat gratis (Gemini/OpenRouter/Groq), Developer Workspace (project, file, editor, indexing, AI Agent), External Chat & Handoff (Claude/DeepSeek/Gemini Web), Data Analyst, Document Analysis, Memory Center, Token Usage, Import/Export ZIP/JSON, GitHub/Apps Script Sync, Cloud Sync Drive, dan PWA.</p>

                <h4>Prinsip Keamanan</h4>
                <ul>
                    <li><b>API Key AI, GITHUB_TOKEN, ACCESS_TOKEN</b> hanya disimpan di Script Properties Apps Script. Tidak pernah masuk frontend.</li>
                    <li><b>Backend URL</b> boleh ada di frontend karena URL bukan rahasia; keamanan dari Access Token.</li>
                    <li>File & chat tetap tersedia offline; fitur yang butuh internet: AI Chat, GitHub/Apps Script Pull/Push, Drive Sync, PDF/DOCX/XLSX online parser.</li>
                </ul>

                <h4>Alur Kerja Harian</h4>
                <ol>
                    <li>Buat / Import project di <b>Projects</b> (bisa lewat Project Registry).</li>
                    <li>Isi <b>Project Context</b> dan klik <code>⚡ Index Project</code>.</li>
                    <li>Isi <b>🧠 Project Knowledge</b> di Project Detail (klik <b>✨ Generate dari Project</b> untuk draf otomatis dari semua file, lalu edit Business Rules &amp; Edge Cases). Knowledge bikin AI audit/chat tahu aturan bisnis &amp; tidak salah lapor bug.</li>
                    <li>Klik <b>Jadikan Active Context</b>.</li>
                    <li>Buka <b>AI Chat</b> untuk tanya/analisis. Sebut nama file/fungsi bila perlu atau lampirkan 📎.</li>
                    <li>Untuk ubah kode otomatis: Project Detail → <code>🤖 AI Agent</code> → periksa diff → <b>Setujui &amp; Terapkan</b>.</li>
                    <li>Setelah edit manual: <b>Push GitHub</b> atau <b>Push Apps Script</b> (sesuai sumber file).</li>
                    <li>Butuh diskusi lanjut di Claude/DeepSeek Web: <b>External &amp; Handoff</b>.</li>
                    <li>Simpan pengetahuan penting di <b>Memory Center</b>.</li>
                    <li>Backup / sinkron antar HP ↔ laptop lewat <b>Cloud Sync Drive</b> (otomatis atau manual).</li>
                </ol>
            `
        },
        {
            id: "setup",
            title: "Setup Backend, Token & GCP",
            icon: "🔧",
            keywords: ["backend", "apps script", "api key", "script properties", "deploy", "ping", "gemini", "groq", "openrouter", "web app", "token", "access token", "github token", "gcp", "oauth", "drive api"],
            html: `
                <h4>1. Script Properties di Apps Script</h4>
                <ul>
                    <li><code>GEMINI_API_KEY_1</code> .. <code>_3</code> (opsional <code>GEMINI_MODEL</code>, default <code>gemini-3.5-flash-lite</code>)</li>
                    <li><code>GROQ_API_KEY_1</code> .. <code>_3</code> (opsional <code>GROQ_MODEL</code>, default <code>openai/gpt-oss-120b</code>)</li>
                    <li><code>OPENROUTER_API_KEY_1</code> .. <code>_3</code> (opsional <code>OPENROUTER_MODEL</code>, default <code>openrouter/free</code>)</li>
                    <li><code>ACCESS_TOKEN</code> = string rahasia panjang (pengganti password backend)</li>
                    <li><code>GITHUB_TOKEN</code> = Personal Access Token GitHub (scope <code>repo</code> atau fine-grained Contents Read &amp; Write)</li>
                    <li><code>SPREADSHEET_ID</code> = opsional, untuk log Spreadsheet (bisa dibuat via tombol <b>Buat Sheet Log</b>)</li>
                    <li><code>DRIVE_BACKUP_FOLDER</code> = opsional, default <code>AI Workspace Backups</code></li>
                    <li><code>PROJECT_REGISTRY</code> = otomatis diisi oleh fitur Project Registry</li>
                </ul>

                <h4>2. Hubungkan ke Google Cloud Project sendiri (agar API aktif)</h4>
                <ol>
                    <li>Buat project di <b>Google Cloud Console</b> (misal <i>AI Workspace Backend</i>), catat <b>Project Number</b>.</li>
                    <li>Aktifkan API di <b>APIs &amp; Services → Library</b>: <b>Google Drive API</b>, <b>Google Sheets API</b>, <b>Apps Script API</b>.</li>
                    <li>Atur <b>OAuth consent screen</b> (External) dan tambahkan emailmu di <b>Test users</b>.</li>
                    <li>Di Apps Script → <b>Project Settings → Change project</b> → masukkan Project Number.</li>
                    <li>Pastikan <code>appsscript.json</code> punya scope: <code>script.external_request</code>, <code>drive</code>, <code>spreadsheets</code>, <code>script.projects</code>.</li>
                    <li>Jalankan fungsi pemicu (mis. <code>getBackupFolder</code>) sekali → <b>Review permissions → Advanced → Allow</b>.</li>
                </ol>

                <h4>3. Deploy Web App</h4>
                <ul>
                    <li><b>Deploy → New deployment → Web app</b>: Execute as <b>Me</b>, Who has access <b>Anyone</b>. Copy URL <code>/exec</code>.</li>
                    <li>Setiap update kode/properties/scope: <b>Deploy → Manage deployments → Edit (pensil) → Version: New version → Deploy</b> agar URL tetap sama.</li>
                    <li>Di aplikasi: <b>Settings → 2. AI Providers</b> → tempel Backend URL + Access Token → <b>Simpan &amp; Uji</b>.</li>
                    <li>Di HP baru: bisa scan <b>Tampilkan QR Pairing</b> dari laptop agar URL + token terisi otomatis.</li>
                </ul>
            `
        },
        {
            id: "chat",
            title: "AI Chat & Konteks File",
            icon: "💬",
            keywords: ["chat", "model", "gemini", "groq", "openrouter", "fallback", "lampiran", "smart retrieval", "konteks", "active project", "token", "new chat", "handoff"],
            html: `
                <h4>Cara AI Membaca File Project</h4>
                <ol>
                    <li>Project harus <b>Active Context</b> (Projects → Jadikan Active Context).</li>
                    <li>Setiap chat selalu mengirim <b>daftar file</b> project (+ project linked).</li>
                    <li>Isi file dikirim lewat <b>Smart Retrieval</b>: hanya potongan file paling relevan dengan pesan terakhir (maks ±5.000 karakter).</li>
                    <li>Tombol <b>📎</b> melampirkan isi <b>penuh</b> file ke pesan.</li>
                    <li>Klik <code>⚡ Index Project</code> agar pencocokan nama fungsi akurat.</li>
                    <li><b>Project Knowledge</b> (jika ada) ikut terkirim otomatis — aturan bisnis + katalog fungsi + edge case, prioritas tinggi untuk cegah AI lapor bug yang sebenarnya by-design.</li>
                </ol>

                <h4>Fitur Chat & Tombol</h4>
                <ul>
                    <li><b>AI MODEL</b>: pilih Gemini / OpenRouter / Groq (gratis). Status kanan: <b>Backend: Siap</b> / <b>Backend belum diatur</b>.</li>
                    <li><b>Project Context bar</b>: menampilkan project aktif; klik <i>Atur di Projects</i> untuk ganti.</li>
                    <li><b>⇄ Handoff</b>: buka halaman External &amp; Handoff.</li>
                    <li><b>+ New Chat</b>: mulai sesi baru; riwayat lama tetap di History.</li>
                    <li><b>📎 Lampirkan file</b>: lampiran tampil sebagai badge di atas input; klik <i>Hapus lampiran</i> untuk membatalkan.</li>
                    <li><b>Fallback otomatis</b>: jika provider utama gagal, backend otomatis mencoba provider gratis lain; jawaban diberi catatan dialihkan.</li>
                    <li><b>Progressive reveal</b>: jawaban ditampilkan bertahap setelah respons selesai.</li>
                    <li><b>Token Usage</b>: setiap chat sukses dicatat ke kartu Usage Tracker di Settings.</li>
                </ul>
            `
        },
        {
            id: "projects",
            title: "Projects, Registry & File Manager",
            icon: "▣",
            keywords: ["project", "registry", "file", "linked", "import", "export", "zip", "json", "github", "appscript", "netlify", "hybrid", "accordion", "list file"],
            html: `
                <h4>Projects Lokal</h4>
                <ul>
                    <li><b>+ New Project</b>: isi nama, status, deskripsi, stack, Repository URL, Apps Script ID, Netlify URL, Project Context.</li>
                    <li><b>Cari project</b>, <b>Edit</b>, <b>Hapus</b> (file ikut terhapus), <b>Jadikan Active Context</b>.</li>
                    <li><b>Buka Detail &amp; Files</b>: masuk halaman detail project.</li>
                    <li><b>🧠 Project Knowledge</b> (di Project Detail, di bawah Metadata): penjelasan, aturan bisnis, katalog fungsi, relasi, edge case. Auto-inject ke semua AI flow. Tombol <b>✨ Generate dari Project</b> (AI baca semua file → draf otomatis) dan <b>✏ Edit Knowledge</b> (edit manual dengan template). Lihat section <b>Project Knowledge</b> untuk panduan lengkap.</li>
                </ul>

                <h4>Project Registry (Backend)</h4>
                <p>Daftar sumber project tersimpan di Script Properties backend. Semua perangkat yang login ke backend sama melihat daftar ini — cukup masukkan Backend URL + Access Token sekali di HP.</p>
                <ul>
                    <li><b>+ Tambah Sumber</b>: isi Key Registry (unik, mis. <code>p1-core</code>), Label, Repo GitHub (URL/owner/repo), Branch, Apps Script ID, Netlify URL, Link ke Registry lain, Metadata Project (opsional). Bisa Hybrid: GitHub + Apps Script + Netlify sekaligus.</li>
                    <li><b>Link ke Registry lain</b>: diisi <b>Key Registry</b> project lain, pisahkan koma (contoh: <code>p1-core</code> atau <code>p1-core, p2-wa</code>). Project core harus ikut di-Import agar terbaca.</li>
                    <li><b>Import</b>: tarik file dari GitHub/Apps Script sesuai entry → membuat/update project lokal. Tampil status <code>✅ Import terakhir berhasil</code> / <code>❌ gagal</code> + jumlah file.</li>
                    <li><b>Edit / Hapus</b>: ubah/hapus entry di backend.</li>
                </ul>

                <h4>File Manager & Tampilan List</h4>
                <ul>
                    <li>Daftar file berbentuk <b>accordion ringkas</b>: klik nama file untuk membuka fungsi terdeteksi, preview kode, dan tombol aksi.</li>
                    <li>Badge file: bahasa, <b>sumber</b> (<code>github</code> / <code>appscript</code> / <code>manual</code>), jumlah baris.</li>
                    <li>Tombol per file: <b>Edit</b>, <b>Versi</b> (rollback), <b>Hapus</b>.</li>
                    <li>Form file punya pilihan <b>Sumber / Target Push</b>: Manual / GitHub / Apps Script — menentukan file itu ikut Push ke mana.</li>
                </ul>

                <h4>Tombol di Halaman Projects</h4>
                <ul>
                    <li><b>Import ZIP/JSON</b>, <b>Import GitHub (Token)</b>.</li>
                    <li>Di Project Detail: <b>Export JSON</b>, <b>Export ZIP</b>, <b>Push/Pull GitHub</b>, <b>Pull/Push Apps Script</b>, <b>Buka Netlify</b>, <b>Backup ke Drive</b>, <b>Ambil dari Drive</b>.</li>
                </ul>
            `
        },
        {
            id: "project-knowledge",
            title: "Project Knowledge",
            icon: "🧠",
            keywords: ["knowledge", "pengetahuan", "aturan bisnis", "business rules", "function catalog", "generate knowledge", "aturan project", "dokumentasi project", "konteks ai", "anti false positive", "edge case"],
            html: `
                <h4>Untuk Apa?</h4>
                <p><b>Project Knowledge</b> adalah dokumen markdown per-project yang berisi <b>penjelasan, aturan bisnis, katalog fungsi, relasi antar fungsi, dan edge case</b>. Knowledge ini <b>otomatis di-inject</b> ke semua AI flow (Chat, Team, Audit, Deep Review, Verifier, Handoff), sehingga AI:</p>
                <ul>
                    <li>Paham <b>aturan bisnis</b> project — tidak melaporkan perilaku yang sengaja dibuat sebagai bug.</li>
                    <li>Tahu <b>siapa panggil siapa</b> — tidak salah klaim "call-site rusak".</li>
                    <li>Kenali <b>edge case</b> yang sering kena false positive (cache TTL, auto-delete, kolom khusus).</li>
                    <li>Paham <b>tujuan tiap fungsi</b> — jawaban chat/audit lebih akurat.</li>
                </ul>

                <h4>Struktur (5 section, fleksibel)</h4>
                <ol>
                    <li><b>Overview</b> — 2–4 kalimat: project untuk apa, siapa user-nya, masalah yang diselesaikan.</li>
                    <li><b>Business Rules (WAJIB IKUTI)</b> — aturan bisnis: <i>session wajib, proteksi kolom, urutan langkah, validasi khusus</i>. Format: <code>- **AT-01**: deskripsi — implementasi di file/fungsi</code>.</li>
                    <li><b>Function Catalog</b> — per file, list fungsi + tujuan singkat. Maks 15 fungsi/file.</li>
                    <li><b>Relations &amp; Flow</b> — siapa panggil siapa, event → handler, function → function.</li>
                    <li><b>Known Constraints / Edge Cases</b> — hal yang SENGAJA begini, sering bikin false positive.</li>
                </ol>
                <p><b>Aturan penting:</b> section <b>2 (Business Rules)</b> dan <b>5 (Edge Cases)</b> paling berguna untuk cegah false positive. Tulis "sengaja begini" secara eksplisit.</p>

                <h4>Cara Pakai</h4>
                <ol>
                    <li>Buka <b>Project Detail</b> → scroll ke <b>🧠 Project Knowledge</b>.</li>
                    <li><b>✨ Generate dari Project</b> — AI baca semua file + LCA + symbol → tulis draf otomatis (~4000–8000 char).</li>
                    <li>Review draf, klik <b>✏ Edit Knowledge</b> untuk tambah/perbaiki aturan bisnis manual.</li>
                    <li>Klik <b>📋 Isi Template</b> di modal Edit untuk reset ke template kosong.</li>
                    <li>Klik <b>Simpan Knowledge</b>.</li>
                </ol>

                <h4>Setelah Ada Perubahan Kode</h4>
                <ul>
                    <li>Klik <b>✨ Generate dari Project</b> lagi untuk regenerate (overwrite isi lama).</li>
                    <li>Atau <b>✏ Edit</b> manual — tambah catatan perubahan di Edge Cases.</li>
                </ul>

                <h4>Kapan Knowledge Mengalahkan AI</h4>
                <p>Aturan tertanam di prompt: <i>"Perilaku kode yang SESUAI aturan bisnis di knowledge BUKAN bug. Kalau klaim temuan bertentangan dengan knowledge → label FALSE_POSITIVE / turunkan ke WARN."</i></p>
                <p>Contoh nyata: kalau knowledge bilang <i>"kolom AP–AZ di proteksi (AT-02)"</i>, AI tidak akan melaporkan <i>"Sync tidak menimpa kolom AP–AZ = bug"</i> — karena itu by-design.</p>

                <h4>Tips Menulis Knowledge yang Efektif</h4>
                <ul>
                    <li><b>Tulis "sengaja begini"</b> eksplisit — ini yang paling menurunkan false positive.</li>
                    <li><b>Sebut file + fungsi</b> di tiap aturan — AI bisa cek klaim ke kode nyata.</li>
                    <li><b>Fokus ke aturan yang sering bikin bingung</b> (cache, urutan langkah, proteksi kolom, validasi khusus).</li>
                    <li><b>Jangan tulis kode lengkap</b> — cukup nama fungsi + tujuan 1 kalimat (hemat token).</li>
                    <li><b>Ideal 4000–8000 karakter</b> — di atas itu akan di-truncate oleh prompt (cap per flow: 4000–8000).</li>
                    <li><b>Satu knowledge per project</b> — kalau 5 project terpisah (P1–P5), beri cross-reference: <i>"lihat knowledge project Core untuk aturan P1"</i>.</li>
                </ul>

                <h4>Knowledge vs Field Lain</h4>
                <ul>
                    <li><b>Project Context</b> — catatan bebas (diisi manual di form project).</li>
                    <li><b>Docs</b> — dokumentasi tambahan.</li>
                    <li><b>Knowledge</b> — acuan utama AI (aturan bisnis + katalog fungsi + relasi + edge case). Di-inject ke semua AI flow dengan prioritas tertinggi.</li>
                </ul>
            `
        },
        {
            id: "github-appscript",
            title: "Pull / Push GitHub & Apps Script",
            icon: "⇅",
            keywords: ["pull", "push", "github", "appscript", "deploy", "new version", "source", "target push", "gabung frontend backend", "hybrid"],
            html: `
                <h4>Urutan Aman</h4>
                <ol>
                    <li><b>Pull</b> dulu file terbaru (dari GitHub / Apps Script).</li>
                    <li><b>Edit</b> file di Workspace (pastikan pilihan <b>Sumber / Target Push</b> sesuai).</li>
                    <li><b>Push</b> file kembali.</li>
                </ol>

                <h4>Aturan Push (Non-Destruktif)</h4>
                <ul>
                    <li><b>Push GitHub</b> hanya mengirim file bertanda <code>github</code>. Memakai <code>base_tree</code>, jadi file repo yang tidak ada di project tidak terhapus.</li>
                    <li><b>Push Apps Script</b> hanya mengirim file bertanda <code>appscript</code>. <b>Peringatan:</b> API Apps Script mengganti seluruh isi editor; file di Apps Script yang tidak ada di Workspace akan hilang. Selalu Pull dulu sebelum Push.</li>
                    <li>Setelah Push Apps Script, kode berubah, tetapi <b>deployment Web App belum otomatis versi baru</b>. Buka project Apps Script tujuan → <b>Deploy → Manage deployments → Edit → Version: New version → Deploy</b>.</li>
                </ul>

                <h4>Menggabungkan Frontend (GitHub/Netlify) + Backend (Apps Script)</h4>
                <ol>
                    <li>Gunakan 1 project/registry <b>Hybrid</b>: isi Repo GitHub + Apps Script ID + Netlify URL.</li>
                    <li>File hasil Pull GitHub ditandai <code>github</code>; hasil Pull Apps Script ditandai <code>appscript</code>.</li>
                    <li>Jika ada path sama (mis. <code>index.html</code>), beri prefix folder <code>frontend/</code> dan <code>backend/</code> agar tidak saling timpa.</li>
                    <li>Untuk repo GitHub terpisah (frontend vs backend), buat 2 entry Registry lalu hubungkan dengan <b>Link ke Registry lain</b> supaya AI membaca keduanya.</li>
                    <li>Netlify: jika repo tersambung ke Netlify, Push GitHub otomatis memicu rebuild. Tombol <b>Buka Netlify</b> hanya untuk membuka URL live.</li>
                </ol>
            `
        },
        {
            id: "agent",
            title: "Indexing & AI Developer Agent",
            icon: "🤖",
            keywords: ["index", "indexing", "agent", "ai agent", "diff", "rollback", "smart retrieval", "call graph", "plan", "versi"],
            html: `
                <h4>⚡ Index Project</h4>
                <p>Memindai seluruh file project (+ linked) dan menyimpan ke store <code>indexes</code>: fungsi, parameter, variabel global, panggilan fungsi, call graph. Dipakai Smart Retrieval di Chat dan Agent.</p>

                <h4>🤖 AI Agent</h4>
                <ol>
                    <li>Project Detail → klik <b>🤖 AI Agent</b>.</li>
                    <li>Tulis instruksi perubahan (mis. “Tambahkan validasi nomor WA di fungsi kirim…”).</li>
                    <li>Klik <b>Analisis &amp; Buat Plan</b>. Backend mengambil file relevan (Smart Retrieval) dan meminta plan JSON.</li>
                    <li>Plan ditampilkan per file dalam bentuk <b>diff</b> (hijau tambah, merah hapus).</li>
                    <li>Klik <b>Setujui &amp; Terapkan</b> untuk menyimpan.</li>
                    <li>Sebelum menimpa, isi file lama otomatis disimpan ke store <code>versions</code>.</li>
                    <li>Rollback: buka file → tombol <b>Versi</b> → konfirmasi rollback.</li>
                </ol>
                <p>Agent tidak mengubah file di luar plan yang disetujui.</p>
            `
        },
        {
            id: "external",
            title: "External Chat & Handoff",
            icon: "⇄",
            keywords: ["external", "claude", "deepseek", "gemini web", "handoff", "context package", "copy", "markdown", "netlify"],
            html: `
                <h4>Untuk Claude Web / DeepSeek Web / Gemini Web</h4>
                <p>Memakai akun gratis masing-masing di browser (tanpa API berbayar).</p>
                <h4>Cara Pakai</h4>
                <ol>
                    <li>Pilih Project, centang file yang ingin dimasukkan, pilih percakapan lokal (opsional).</li>
                    <li>Klik <b>Generate Context Package</b> → Markdown muncul di Preview.</li>
                    <li>Klik <b>Copy Context Package</b> atau <b>Download .md</b>.</li>
                    <li>Atau klik <b>Copy Context &amp; Buka</b> pada kartu layanan: tab web terbuka + package disalin otomatis (izinkan clipboard saat browser meminta).</li>
                </ol>
                <p><b>Catatan:</b> jawaban dari web eksternal belum otomatis kembali ke workspace; salin manual ke AI Chat atau simpan sebagai file/catatan. Context Package juga otomatis menyertakan <b>Memory Context</b> project.</p>
            `
        },
        {
            id: "analyst",
            title: "Data Analyst",
            icon: "◈",
            keywords: ["analyst", "csv", "tsv", "json", "statistik", "rata-rata", "median", "tabel", "data", "sum", "avg"],
            html: `
                <h4>Untuk Apa?</h4>
                <p>Menganalisis data tabular secara lokal (CSV/TSV/JSON) dengan perhitungan kode yang dapat diverifikasi, lalu hasilnya bisa dikirim ke AI Chat untuk interpretasi.</p>

                <h4>Isi Fitur</h4>
                <ol>
                    <li><b>Masukkan Data</b>: upload file CSV/TSV/JSON, ambil dari File Project, atau tempel teks.</li>
                    <li>Klik <b>Analisis Data</b>.</li>
                    <li>Hasil <b>Ringkasan Verifikasi</b>:
                        <ul>
                            <li>Jumlah baris, kolom, format.</li>
                            <li>Kolom numerik: terisi/kosong, Sum, Avg (rata-rata), Median, Min, Max.</li>
                            <li>Kolom teks/kategori: jumlah unik, 5 nilai terbanyak.</li>
                        </ul>
                    </li>
                    <li><b>Preview Tabel</b>: maksimal 50 baris pertama.</li>
                    <li><b>Kirim Ringkasan ke AI Chat</b>: mengisi input Chat dengan ringkasan + contoh 5 baris pertama.</li>
                    <li><b>Simpan Hasil</b>: tersimpan di store <code>documents</code> tipe <code>dataset-analysis</code>, muncul di “Hasil Analisis Tersimpan” (bisa kirim ulang ke Chat / hapus).</li>
                </ol>
            `
        },
        {
            id: "documents",
            title: "Document Analysis",
            icon: "▤",
            keywords: ["document", "pdf", "docx", "xlsx", "txt", "md", "ringkasan", "kata kunci", "heading", "ekstrak"],
            html: `
                <h4>Untuk Apa?</h4>
                <p>Membaca dan meringkas dokumen teks/kode lokal serta mengekstrak isi PDF, DOCX, XLSX.</p>

                <h4>Format Didukung</h4>
                <ul>
                    <li>Teks/kode: TXT, MD, CSV, JSON, HTML, JS, GS, CSS, XML, LOG.</li>
                    <li>Dokumen: PDF, DOCX, XLSX (butuh internet sekali untuk memuat pdf.js / mammoth.js / SheetJS dari CDN).</li>
                </ul>

                <h4>Langkah</h4>
                <ol>
                    <li>Upload file atau tempel teks.</li>
                    <li>Klik <b>Analisis Dokumen</b>.</li>
                    <li>Ringkasan menampilkan: nama, karakter, kata, baris, heading/bagian terdeteksi, kata kunci terbanyak, cuplikan 1.200 karakter awal.</li>
                    <li>Klik <b>Kirim Ringkasan ke AI Chat</b> atau <b>Simpan Hasil</b> (<code>document-analysis</code>).</li>
                </ol>
            `
        },
        {
            id: "memory",
            title: "Memory Center",
            icon: "🧠",
            keywords: ["memory", "memori", "knowledge", "conversation", "project memory", "ingatan", "konteks", "ringkas chat"],
            html: `
                <h4>Tiga Tipe Memory</h4>
                <ul>
                    <li><b>Project Memory</b>: fakta/aturan khusus project (diberi bobot tinggi saat project aktif).</li>
                    <li><b>Conversation Memory</b>: ringkasan percakapan.</li>
                    <li><b>Knowledge Memory</b>: catatan umum.</li>
                </ul>

                <h4>Tombol &amp; Cara Pakai</h4>
                <ul>
                    <li><b>+ Tambah Memory</b>: isi tipe, project (untuk Project Memory), judul, tag, isi.</li>
                    <li><b>Ringkas Chat Aktif</b>: membuat draft ringkasan percakapan terakhir → periksa → Simpan.</li>
                    <li><b>Cari / Filter</b> berdasarkan tipe, project, atau kata kunci.</li>
                    <li><b>Kirim ke Chat</b>: mengisi prompt Chat dengan memory tersebut.</li>
                    <li>Memory relevan otomatis disisipkan ke system prompt AI Chat (maks ±3.500 karakter).</li>
                </ul>
            `
        },
        {
            id: "backup",
            title: "Backup, Cloud Sync & Drive",
            icon: "💾",
            keywords: ["backup", "restore", "drive", "spreadsheet", "sync", "queue", "json", "export", "import", "offline", "auto sync", "qr pairing", "latest"],
            html: `
                <h4>Backup Lokal</h4>
                <ul>
                    <li><b>Settings → Export Backup JSON</b>: semua store (conversations, projects, files, documents, versions, indexes, syncQueue, settings).</li>
                    <li><b>Import Backup JSON</b>: data dengan ID sama ditimpa, data lain tetap.</li>
                </ul>

                <h4>Cloud Sync Drive</h4>
                <ul>
                    <li><b>Backup Sekarang (Latest)</b>: upload ke Google Drive folder <code>AI Workspace Backups</code>; membuat file timestamp + menimpa <code>ai-workspace-latest.json</code>.</li>
                    <li><b>Restore Latest</b>: ambil backup terbaru dan gabungkan ke perangkat ini.</li>
                    <li><b>Auto Sync Drive</b>: edit lokal otomatis backup (debounce ±2,5 dtk); saat online/fokus aplikasi cek backup lebih baru dan menawarkan tarik.</li>
                    <li>Tombol topbar <b>☁</b>: tarik update Drive manual. Tombol <b>↻</b>: refresh PWA/Service Worker + reload.</li>
                    <li>Backup/Ambil juga tersedia langsung di <b>Project Detail</b>.</li>
                </ul>

                <h4>Spreadsheet (Log Saja)</h4>
                <ul>
                    <li><b>Buat Sheet Log</b>: membuat Spreadsheet <code>AI Workspace Log</code> dan menyimpan <code>SPREADSHEET_ID</code> otomatis.</li>
                    <li><b>Sync Ringkasan</b>: menambah baris di sheet <code>SyncLog</code> (jumlah chat/project/file/dokumen).</li>
                    <li><code>BackupLog</code>: mencatat riwayat backup Drive (waktu, device, nama file, URL, jumlah data).</li>
                </ul>

                <h4>QR Pairing</h4>
                <p>Settings → <b>Tampilkan QR Pairing</b> → scan di HP agar Backend URL + Access Token terisi otomatis. Jangan bagikan QR/link pairing ke orang lain.</p>
            `
        },
        {
            id: "ui-buttons",
            title: "Daftar Tombol & Navigasi",
            icon: "🎛",
            keywords: ["tombol", "button", "navigasi", "topbar", "sidebar", "menu", "install", "refresh", "online", "offline", "profil", "bantuan"],
            html: `
                <h4>Topbar (kanan atas)</h4>
                <ul>
                    <li><b>Online / Offline</b>: status koneksi.</li>
                    <li><b>☁</b>: ambil update terbaru dari Google Drive (Restore Latest).</li>
                    <li><b>↻</b>: cek update Service Worker lalu muat ulang PWA.</li>
                    <li><b>⬇ Install</b>: install aplikasi (PWA) — muncul jika browser mendukung.</li>
                    <li><b>?</b>: buka Help Center (panduan ini). Shortcut keyboard: <code>?</code>.</li>
                    <li><b>U</b>: ikon profil (dekoratif).</li>
                </ul>

                <h4>Sidebar</h4>
                <ul>
                    <li><b>Dashboard</b> (ringkasan &amp; kartu modul), <b>AI Chat</b>, <b>Projects</b>, <b>External &amp; Handoff</b>, <b>Data Analyst</b>, <b>Documents</b>, <b>Memory</b>, <b>History</b>, <b>Settings</b>, <b>Bantuan</b>.</li>
                    <li>Di HP: tombol <b>☰</b> membuka drawer; klik luar / pilih menu menutup drawer.</li>
                </ul>

                <h4>Project Detail</h4>
                <ul>
                    <li><b>← Kembali ke Projects</b>, <b>Jadikan/Nonaktifkan Active Context</b>, <b>⚡ Index Project</b>, <b>🤖 AI Agent</b>, <b>⇄ Buat Context Package</b>.</li>
                    <li><b>⬇ Pull / ⬆ Push Apps Script</b> (muncul jika ada Script ID), <b>🌐 Buka Netlify</b> (jika ada URL), <b>☁ Backup ke Drive</b>, <b>⬇ Ambil dari Drive</b>.</li>
                    <li><b>Push GitHub</b>, <b>Pull GitHub</b>, <b>Export JSON</b>, <b>Export ZIP</b>.</li>
                    <li><b>+ Add File</b>, kotak cari file.</li>
                    <li><b>🧠 Project Knowledge</b> section (bawah Metadata): <b>✨ Generate dari Project</b>, <b>✏ Edit Knowledge</b>, preview isi knowledge.</li>
                </ul>

                <h4>Settings</h4>
                <ul>
                    <li><b>1. General</b>: default model, compact mode, Simpan General.</li>
                    <li><b>2. AI Providers</b>: badge status key; Backend Endpoint + Access Token; <b>Simpan &amp; Uji</b>; <b>Tampilkan QR Pairing</b>.</li>
                    <li><b>3. Storage &amp; Backup</b>: ringkasan lokal, Export/Import JSON, Danger Zone (Hapus Semua Chat / Project &amp; File).</li>
                    <li><b>4. Cloud Sync</b>: Label Perangkat, Auto Sync Drive, Backup/Restore Latest, Buat Sheet Log, Sync Ringkasan, Proses Antrean, daftar file Drive + tombol Restore.</li>
                    <li><b>5. Status</b>, <b>6. Token &amp; Usage Tracker</b> (Refresh / Reset Usage), <b>7. Bantuan &amp; Panduan</b>.</li>
                </ul>
            `
        },
        {
            id: "troubleshooting",
            title: "Troubleshooting",
            icon: "🛠",
            keywords: ["error", "404", "storage", "workspace db", "unexpected token", "model", "backend", "cache", "service worker", "cors", "403", "drive", "gcp", "script projects", "invalid"],
            html: `
                <h4>404 file JS (mis. project-registry.js)</h4>
                <p>Pastikan file ada di <b>root repo</b> (sejajar <code>index.html</code>) dan sudah dimuat di <code>index.html</code> sebelum <code>app.js</code>.</p>

                <h4>Unexpected token / Missing catch after try</h4>
                <p>Kesalahan sintaks di <code>app.js</code> atau blok tes di <code>index.html</code>. Klik link baris error di Console untuk melihat baris tepatnya.</p>

                <h4>Model Gemini/Groq 404</h4>
                <p>Nama model dipensiunkan. Ubah <code>GEMINI_MODEL</code> / <code>GROQ_MODEL</code> di Script Properties ke model yang tersedia, lalu deploy New version. Backend juga punya daftar fallback model.</p>

                <h4>403 Apps Script API / insufficient authentication scopes</h4>
                <ul>
                    <li>Pastikan <b>Apps Script API</b> di-Enable di Google Cloud Project yang tertaut (bukan project default 1083032840606).</li>
                    <li>Pastikan akun backend punya akses <b>Editor</b> ke project Apps Script tujuan (jika beda email).</li>
                    <li>Cabut akses di <code>myaccount.google.com/permissions</code>, jalankan fungsi pemicu izin, Allow, lalu <b>Deploy New version</b>.</li>
                    <li>Isi <b>Script ID</b> (bukan URL <code>/exec</code>) di Registry.</li>
                </ul>

                <h4>403 drive / Izin ditolak saat mengaktifkan API</h4>
                <ul>
                    <li>Aktifkan <b>Google Drive API</b> (dan Sheets API) di GCP project backend.</li>
                    <li>Pastikan <code>oauthScopes</code> backend memuat <code>drive</code> &amp; <code>spreadsheets</code>.</li>
                    <li>Hapus akses lama → jalankan <code>getBackupFolder</code> → Allow → Deploy New version.</li>
                    <li>Tunggu 1–2 menit setelah Enable API.</li>
                </ul>

                <h4>CORS / Failed to fetch ke script.google.com</h4>
                <p>Biasanya backend gagal/redirect ke halaman login HTML. Pastikan Web App: Execute as <b>Me</b>, access <b>Anyone</b>, dan deploy versi terbaru. Kode <code>jsonOut()</code> jangan diubah memakai <code>.setHeaders()</code> (tidak ada di ContentService).</p>

                <h4>Repo GitHub tidak valid</h4>
                <p>Gunakan <code>owner/repo</code> atau <code>https://github.com/owner/repo</code>. Jangan masukkan <code>github.io</code>, Netlify URL, atau Script ID di kolom Repo GitHub.</p>

                <h4>Push gagal karena belum ada file bertanda sumber</h4>
                <p>Pull dulu atau buka Edit File → ubah <b>Sumber / Target Push</b> ke <code>github</code> / <code>appscript</code>. Push hanya mengirim file dengan sumber yang sama.</p>

                <h4>Pull hanya 18 dari 20 file</h4>
                <p>File biner (PNG/ICO/PDF/ZIP/font) memang dilewati karena tidak bisa disimpan sebagai teks. File teks/svg/tanpa ekstensi umum ikut ter-pull setelah patch filter <code>isAllowedGithubPath</code>.</p>

                <h4>Perubahan tidak terbaca / tombol Install tidak muncul</h4>
                <ul>
                    <li>Naikkan <code>CACHE_NAME</code> di <code>service-worker.js</code>, Unregister SW, lalu Ctrl+Shift+R / pakai tombol <b>↻</b>.</li>
                    <li>Untuk WebAPK penuh di Android, sediakan <code>icon-192.png</code> dan <code>icon-512.png</code> di root.</li>
                </ul>
            `
        },
        {
            id: "roadmap",
            title: "Batasan & Roadmap",
            icon: "🧭",
            keywords: ["roadmap", "batasan", "limit", "belum", "multi user", "streaming", "mcp", "github push", "chart", "ocr"],
            html: `
                <h4>Batasan Saat Ini</h4>
                <ul>
                    <li>Single-user per browser/perangkat; sinkron antar perangkat via Backup/Restore Drive atau GitHub/Registry (bukan auto-merge real-time per field).</li>
                    <li>Belum ada streaming SSE native; progressive reveal hanya animasi lokal setelah respons selesai.</li>
                    <li>Provider berbayar tidak dipakai; Claude/DeepSeek lewat Web + Handoff.</li>
                    <li>Smart Retrieval mengirim potongan relevan (±5.000 karakter), bukan seluruh file.</li>
                    <li>Push Apps Script mengganti seluruh isi editor; deployment Web App tetap perlu New version manual.</li>
                    <li>Import GitHub hanya file teks (biner dilewati).</li>
                    <li>Tidak ada eksekusi kode project otomatis (sandbox).</li>
                </ul>

                <h4>Rencana Lanjutan</h4>
                <ul>
                    <li>OCR PDF scan/gambar, chart visual Data Analyst.</li>
                    <li>MCP Connector &amp; auto-merge multi-device.</li>
                    <li>Multi-user/auth jika dipublikasikan.</li>
                </ul>
            `
        }
    ];

    let activeSectionId = "overview";
    let globalBound = false;

    function esc(v) {
        return String(v ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    function stripHtml(html) {
        return String(html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    }

    function ensureModal() {
        let backdrop = document.getElementById("helpModalBackdrop");
        if (backdrop) return backdrop;

        backdrop = document.createElement("div");
        backdrop.id = "helpModalBackdrop";
        backdrop.className = "ui-modal-backdrop";
        backdrop.innerHTML = `
            <div class="ui-modal help-modal" role="dialog" aria-modal="true" aria-label="Panduan AI Workspace">
                <div class="help-header">
                    <div>
                        <div class="welcome-label" style="margin-bottom:6px;">PANDUAN LENGKAP</div>
                        <h3 class="ui-modal-title" style="margin-bottom:0;">AI Workspace Help Center</h3>
                    </div>
                    <button type="button" class="help-close-btn" id="helpCloseBtn" title="Tutup (Esc)">✕</button>
                </div>
                <div class="help-search-row">
                    <input type="text" id="helpSearch" class="text-input" placeholder="Cari panduan... (contoh: backend, github, drive, tombol, error)">
                    <span id="helpContextHint" class="muted-text"></span>
                </div>
                <div class="help-layout">
                    <div class="help-nav" id="helpNav"></div>
                    <div class="help-content" id="helpContent"></div>
                </div>
            </div>
        `;
        document.body.appendChild(backdrop);

        backdrop.querySelector("#helpCloseBtn").addEventListener("click", close);
        backdrop.addEventListener("click", e => {
            if (e.target === backdrop) close();
        });

        const searchInput = backdrop.querySelector("#helpSearch");
        searchInput.addEventListener("input", () => {
            renderNav(searchInput.value);
        });

        return backdrop;
    }

    function renderContent(sectionId) {
        const content = document.getElementById("helpContent");
        if (!content) return;

        const sec = SECTIONS.find(s => s.id === sectionId) || SECTIONS[0];
        activeSectionId = sec.id;

        content.innerHTML = `
            <div class="help-section">
                <h3>${esc(sec.title)}</h3>
                ${sec.html}
            </div>
        `;
        content.scrollTop = 0;

        const hint = document.getElementById("helpContextHint");
        if (hint) {
            const page = Object.keys(PAGE_TO_SECTION).find(p => PAGE_TO_SECTION[p] === sec.id);
            hint.textContent = page ? `Relevan untuk halaman: ${page}` : "";
        }
    }

    function renderEmptyContent() {
        const content = document.getElementById("helpContent");
        if (!content) return;
        content.innerHTML = `<div class="help-section"><h3>Tidak ada hasil</h3><p class="muted-text">Coba kata kunci lain.</p></div>`;
    }

    function renderNav(filter = "") {
        const nav = document.getElementById("helpNav");
        if (!nav) return;

        const q = String(filter || "").trim().toLowerCase();
        nav.innerHTML = "";

        let firstVisible = null;
        let visibleCount = 0;

        SECTIONS.forEach(sec => {
            const hay = (sec.title + " " + sec.keywords.join(" ") + " " + stripHtml(sec.html)).toLowerCase();
            const visible = !q || hay.includes(q);
            if (!visible) return;

            visibleCount++;
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "help-nav-btn" + (sec.id === activeSectionId ? " active" : "");
            btn.dataset.section = sec.id;
            btn.innerHTML = `<span class="help-nav-icon">${sec.icon}</span><span>${esc(sec.title)}</span>`;

            btn.addEventListener("click", () => {
                activeSectionId = sec.id;
                renderNav(document.getElementById("helpSearch") ? document.getElementById("helpSearch").value : "");
                renderContent(sec.id);
            });

            nav.appendChild(btn);
            if (!firstVisible) firstVisible = btn;
        });

        if (visibleCount === 0) {
            renderEmptyContent();
            return;
        }

        const activeBtn = nav.querySelector(".help-nav-btn.active");
        if (!activeBtn && firstVisible) {
            firstVisible.click();
        } else {
            renderContent(activeSectionId);
        }
    }

    function open(sectionId, pageHint) {
        let target = sectionId;
        if (!target || !SECTIONS.some(s => s.id === target)) {
            const page = pageHint || (typeof currentPage !== "undefined" ? currentPage : "dashboard");
            target = PAGE_TO_SECTION[page] || "overview";
        }
        activeSectionId = target;

        const backdrop = ensureModal();
        requestAnimationFrame(() => backdrop.classList.add("open"));

        const search = document.getElementById("helpSearch");
        if (search) search.value = "";

        renderNav("");
        renderContent(activeSectionId);
    }

    function openForPage(page) {
        open(null, page);
    }

    function close() {
        const backdrop = document.getElementById("helpModalBackdrop");
        if (!backdrop) return;
        backdrop.classList.remove("open");
        setTimeout(() => backdrop.remove(), 200);
    }

    function attachSettingsCard() {
        const grid = document.querySelector(".settings-grid");
        if (!grid) return;

        let card = document.getElementById("helpSettingsCard");
        if (card) return;

        card = document.createElement("section");
        card.className = "settings-card";
        card.id = "helpSettingsCard";
        card.innerHTML = `
            <h3>7. Bantuan &amp; Panduan</h3>
            <p class="muted-text">Penjelasan lengkap fitur, semua tombol, dan cara pakai ada di dalam aplikasi.</p>
            <div class="button-row">
                <button type="button" class="primary-btn" id="openHelpOverviewBtn">Buka Panduan Lengkap</button>
                <button type="button" class="secondary-btn" id="openHelpContextBtn">Panduan Halaman Ini</button>
            </div>
            <div class="button-row" style="margin-top:10px;">
                <button type="button" class="secondary-btn" data-help-section="setup">Setup Backend</button>
                <button type="button" class="secondary-btn" data-help-section="ui-buttons">Daftar Tombol</button>
                <button type="button" class="secondary-btn" data-help-section="github-appscript">Pull/Push</button>
                <button type="button" class="secondary-btn" data-help-section="backup">Cloud Sync</button>
                <button type="button" class="secondary-btn" data-help-section="troubleshooting">Troubleshooting</button>
            </div>
        `;
        grid.appendChild(card);

        card.querySelector("#openHelpOverviewBtn").addEventListener("click", () => open("overview"));
        card.querySelector("#openHelpContextBtn").addEventListener("click", () => openForPage("settings"));
        card.querySelectorAll("[data-help-section]").forEach(btn => {
            btn.addEventListener("click", () => open(btn.dataset.helpSection));
        });
    }

    function init() {
        if (globalBound) return;
        globalBound = true;

        const topBtn = document.getElementById("helpBtn");
        if (topBtn) {
            topBtn.addEventListener("click", () => {
                openForPage(typeof currentPage !== "undefined" ? currentPage : "dashboard");
            });
        }

        const menuBtn = document.getElementById("helpMenuItem");
        if (menuBtn) {
            menuBtn.addEventListener("click", () => {
                openForPage(typeof currentPage !== "undefined" ? currentPage : "dashboard");
            });
        }

        document.addEventListener("keydown", e => {
            if (e.key === "Escape") {
                const backdrop = document.getElementById("helpModalBackdrop");
                if (backdrop && backdrop.classList.contains("open")) close();
                return;
            }
            if (e.key === "?" && !e.ctrlKey && !e.metaKey && !e.altKey) {
                const tag = (e.target && e.target.tagName ? e.target.tagName : "").toLowerCase();
                if (tag === "input" || tag === "textarea" || tag === "select") return;
                if (e.target && e.target.isContentEditable) return;
                e.preventDefault();
                openForPage(typeof currentPage !== "undefined" ? currentPage : "dashboard");
            }
        });
    }

    init();

    return {
        init,
        open,
        openForPage,
        close,
        attachSettingsCard,
        sections: SECTIONS
    };
})();

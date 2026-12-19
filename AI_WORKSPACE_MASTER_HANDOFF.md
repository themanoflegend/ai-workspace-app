Saya sudah menggabungkan seluruh pembahasan kita, mulai dari visi AI Workspace, rancangan arsitektur, strategi provider AI, External Chat, hingga kode frontend yang sudah kamu kirim.

Dokumen berikut saya susun sebagai **MASTER HANDOFF DOCUMENT**. Tujuannya agar ketika kamu membuka percakapan AI baru, AI tersebut bisa langsung memahami proyek, mengetahui apa yang sudah dibuat, apa yang belum, dan melanjutkan dari posisi terakhir tanpa mengulang perencanaan dari awal.

Saya juga memasukkan detail kode aktual, termasuk nama database, nama fungsi, struktur file, dan beberapa hal yang perlu diperhatikan agar AI berikutnya tidak salah menganggap fitur yang masih berupa tampilan sebagai fitur yang sudah berfungsi.

# AI WORKSPACE — MASTER HANDOFF DOCUMENT

## Project Blueprint, Technical Specification & Development Progress

**Nama Project:** AI Workspace\
**Konsep:** Personal AI & Developer Workspace\
**Status:** Tahap 1 — Fondasi Aplikasi\
**Platform:** Web, PWA, Android, Desktop\
**Bahasa pengembangan:** HTML, CSS, JavaScript\
**Bahasa komunikasi pengembangan:** Indonesia

---

# 1. INSTRUKSI UNTUK AI YANG MELANJUTKAN PROJECT

Kamu sedang membantu melanjutkan pengembangan aplikasi bernama **AI Workspace**.

Dokumen ini merupakan gabungan dari:

- Master Project Blueprint.
- Keputusan arsitektur.
- Rancangan fitur.
- Strategi integrasi berbagai AI.
- Struktur teknologi.
- Kode frontend yang sudah dibuat.
- Status perkembangan terakhir.
- Aturan pengembangan selanjutnya.

Baca dan pahami seluruh dokumen ini sebelum memberikan perubahan kode.

**Aturan penting:**

1. Jangan mengulang pembahasan konsep dari awal.
2. Jangan mengganti teknologi yang sudah diputuskan tanpa alasan teknis yang kuat.
3. Jangan langsung membuat ulang seluruh aplikasi.
4. Pertahankan kode yang sudah ada dan pahami hubungan antarfile sebelum mengubahnya.
5. Jangan menghapus fungsi lama yang masih digunakan.
6. Setiap perubahan harus menyebutkan nama file yang terdampak.
7. Jelaskan apakah kode yang diberikan merupakan kode lengkap untuk mengganti file atau hanya tambahan pada bagian tertentu.
8. Hindari memberikan kode parsial yang tidak jelas lokasi pemasangannya.
9. Utamakan solusi yang mudah diterapkan melalui HP Android maupun laptop.
10. Berikan instruksi secara bertahap, bukan sekaligus mengubah banyak file.
11. Setelah perubahan, lakukan pemeriksaan hubungan antarfile dan pengujian fungsi terkait.
12. Jangan menganggap fitur sudah selesai hanya karena tampilannya sudah ada.

Gunakan bahasa Indonesia ketika menjelaskan proses pengembangan.

**Prinsip utama:** Kembangkan aplikasi berdasarkan kondisi kode aktual, bukan berdasarkan asumsi.

---

# 2. VISI DAN TUJUAN PROJECT

AI Workspace merupakan aplikasi AI terpadu yang menggabungkan beberapa kemampuan dalam satu lingkungan kerja.

Aplikasi ini bukan sekadar chatbot.

Target akhirnya adalah menyediakan tempat untuk:

1. Berdiskusi dengan berbagai model AI.
2. Melakukan reasoning dan pemecahan masalah kompleks.
3. Membuat, membaca, dan memperbaiki kode.
4. Mengelola project software.
5. Memahami struktur project secara keseluruhan.
6. Melakukan analisis data dan laporan.
7. Membaca dan menganalisis dokumen.
8. Menyimpan pengetahuan dan memory.
9. Berpindah antarprovider AI tanpa kehilangan konteks pekerjaan.

Ada tiga fungsi utama yang menjadi identitas aplikasi.

### A. AI Assistant

Menjadi tempat berdiskusi, mencari informasi, berpikir, menganalisis, dan menyelesaikan berbagai persoalan.

### B. AI Developer

Membantu mengembangkan aplikasi, membaca kode, mendeteksi masalah, membuat fungsi, melakukan refactoring, dan mengedit beberapa file.

### C. AI Workspace

Menjadi pusat pengelolaan project, file, percakapan, dokumen, data, memory, dan konteks pekerjaan.

**Target penggunaan:**

- Penggunaan pribadi terlebih dahulu.
- Dapat dikembangkan menjadi aplikasi publik atau multi-user.
- Mengutamakan penggunaan gratis.
- Meminimalkan biaya server.
- Tidak bergantung pada satu penyedia AI.
- Dapat digunakan dari HP dan laptop.

---

# 3. KEPUTUSAN ARSITEKTUR UTAMA

Teknologi yang telah direncanakan:

| Komponen            | Teknologi             | Fungsi                     |
| ------------------- | --------------------- | -------------------------- |
| Frontend            | HTML, CSS, JavaScript | Tampilan aplikasi          |
| Framework awal      | Vanilla JavaScript    | Menghindari kompleksitas   |
| PWA                 | Progressive Web App   | Instalasi seperti aplikasi |
| Local Database      | IndexedDB             | Menyimpan data lokal       |
| Cloud Storage       | Google Drive          | Backup file                |
| Cloud Database awal | Google Spreadsheet    | Penyimpanan terstruktur    |
| Backend awal        | Google Apps Script    | Penghubung backend         |
| Hosting             | GitHub Pages          | Hosting frontend           |
| Source Control      | GitHub                | Pengelolaan kode           |
| Editor              | GitHub Codespaces     | Mengedit banyak file       |
| AI Integration      | Multi-Provider API    | Mengakses berbagai model   |
| Code Intelligence   | Code Indexing Engine  | Memahami struktur kode     |

### Prinsip Local-first

Penyimpanan lokal menjadi bagian penting.

Data harus tetap dapat diakses meskipun internet terputus.

Contohnya:

- Riwayat chat tetap terbuka.
- Project tetap dapat dilihat.
- File tetap bisa diedit.
- Pengaturan tetap tersimpan.
- Perubahan bisa masuk antrean sinkronisasi.

Ketika internet kembali, aplikasi melakukan sinkronisasi dengan cloud.

Perlu dibedakan bahwa AI cloud tetap membutuhkan internet. Kemampuan offline terutama berlaku untuk pengelolaan data lokal, kecuali tersedia model AI lokal.

### Fleksibilitas backend

Google Apps Script dan Google Spreadsheet merupakan fondasi awal, bukan ketergantungan permanen.

Jika aplikasi berkembang, backend harus dapat dipindahkan tanpa membangun ulang seluruh frontend.

Untuk pengembangan multi-user, perlu direncanakan autentikasi, isolasi data, kontrol akses, pembatasan API, dan pengelolaan biaya.

---

# 4. STRATEGI AI PROVIDER

Sistem AI harus mendukung banyak provider.

Tidak boleh bergantung pada satu layanan.

### A. Free API

Provider yang diprioritaskan:

- Google Gemini API Free Tier.
- OpenRouter Free Models.
- Provider lain yang menyediakan free tier.

### B. Optional Paid API

Provider yang dapat digunakan apabila memiliki anggaran:

- DeepSeek API.
- Anthropic Claude API.
- Provider berbayar lainnya.

### C. Local AI

Alternatif menggunakan model lokal melalui Ollama atau solusi sejenis.

Keuntungan:

- Tidak membayar biaya API.
- Tidak tergantung kuota cloud.
- Dapat digunakan offline jika model dan perangkat tersedia.

Kekurangan:

- Membutuhkan RAM dan kemampuan komputasi yang memadai.
- Kinerja sangat bergantung pada perangkat.

### D. External Chat

Layanan chat resmi yang dibuka dari AI Workspace:

- Claude Web.
- DeepSeek Web.
- Provider lain yang relevan.

External Chat berbeda dari API Chat.

Akun gratis Claude atau DeepSeek tidak otomatis memberikan akses API gratis.

External Chat menggunakan akun dan antarmuka resmi provider, sedangkan API Chat menggunakan koneksi API.

Ketentuan gratis, kuota, harga, dan dukungan model harus diperiksa kembali saat implementasi karena dapat berubah.

### E. Aturan penggunaan provider

Sistem tidak boleh:

- Menggunakan API berbayar tanpa persetujuan.
- Berpindah ke model berbayar secara diam-diam.
- Mengklaim model gratis jika ternyata berbayar.
- Kehilangan konteks ketika berpindah model.
- Mengandalkan satu provider saja.

---

# 5. AI ROUTER

AI Router merupakan penghubung utama antara aplikasi dan berbagai provider AI.

Struktur konseptual:

```
              AI WORKSPACE
                    |
                    |
                 AI ROUTER
                    |
        +-----------+-----------+
        |           |           |
        v           v           v
      Gemini     DeepSeek    OpenRouter
        |           |           |
        +-----------+-----------+
                    |
                    v
              HASIL ANALISIS
```

Tanggung jawab AI Router:

1. Memilih provider.
2. Memilih model.
3. Mengatur format request.
4. Mengirim pesan.
5. Menerima hasil.
6. Menangani error.
7. Menangani rate limit.
8. Mengatur fallback.
9. Mempertahankan konteks percakapan.
10. Mencatat penggunaan token jika tersedia.
11. Menghitung penggunaan biaya.
12. Membedakan model gratis dan berbayar.

Fallback harus memperhatikan ketersediaan model, kompatibilitas request, dan biaya.

Jika model gagal, aplikasi bisa menawarkan model alternatif kepada pengguna.

---

# 6. EXTERNAL CHAT, PROJECT CONTEXT, DAN AI HANDOFF

Fitur ini merupakan keputusan tambahan yang penting.

Kita ingin tetap bisa memanfaatkan akun gratis Claude dan DeepSeek melalui layanan resminya.

Namun, kita juga ingin penggunaannya terhubung dengan project AI Workspace.

Ada tiga tingkat integrasi.

### Tingkat 1 — External Chat

Aplikasi memiliki menu untuk membuka layanan resmi:

- Claude Web.
- DeepSeek Web.

Pengguna dapat login menggunakan akunnya sendiri.

Keterbatasan:

- Riwayat tidak otomatis masuk ke AI Workspace.
- Tidak otomatis membaca project.
- Tidak otomatis mengedit file.
- Tidak menggunakan API Workspace.

### Tingkat 2 — External Chat + Project Context

AI Workspace menyiapkan konteks sebelum pengguna membuka layanan eksternal.

Konteks meliputi:

- Nama project.
- Tujuan project.
- Struktur folder.
- Nama file.
- Fungsi yang relevan.
- Kode terkait.
- Dokumentasi.
- Masalah yang sedang dianalisis.
- Ringkasan diskusi.

Hasilnya dapat disalin dan diberikan ke Claude atau DeepSeek.

### Tingkat 3 — MCP Connector

MCP dapat menjadi pengembangan lanjutan.

Dengan connector yang sesuai, AI eksternal dapat mengakses tools yang secara eksplisit disediakan oleh AI Workspace.

Contoh:

- Membaca daftar project.
- Mencari fungsi.
- Membaca file tertentu.
- Membaca dokumentasi.
- Mengambil Project Context.
- Menjalankan tindakan yang diizinkan.

MCP memerlukan server dan konfigurasi akses yang aman. Dukungan integrasi harus mengikuti kemampuan serta ketentuan aktual layanan eksternal.

### AI Handoff

Fitur untuk memindahkan konteks dari satu AI ke AI lainnya.

Contoh:

```
Gemini Chat
    |
    v
Pilih diskusi yang ingin diteruskan
    |
    v
Handoff to Claude
    |
    v
AI Workspace membuat Context Package
    |
    v
Salin konteks dan kode
    |
    v
Buka Claude Web
    |
    v
Analisis dilanjutkan
    |
    v
Jawaban dikembalikan secara manual
    |
    v
AI Workspace
```

Implementasi awal menggunakan clipboard dan context package.

Sinkronisasi otomatis menjadi pengembangan lanjutan.

---

# 7. UNIVERSAL PROJECT CONTEXT

Ini merupakan salah satu komponen paling penting.

Project Context harus berada di AI Workspace, bukan hanya di riwayat percakapan suatu provider.

Tujuannya agar ketika berpindah dari Gemini ke Claude, DeepSeek, atau model lain, informasi project tetap tersedia.

Setiap project nantinya memiliki:

1. Project ID.
2. Nama project.
3. Deskripsi.
4. Struktur folder.
5. Daftar file.
6. Dokumentasi.
7. Daftar fungsi.
8. Hubungan antarfile.
9. Struktur database.
10. Catatan debugging.
11. Riwayat perubahan.
12. Keputusan pengembangan.
13. Project Memory.

Semua AI menggunakan sumber konteks project yang sama melalui sistem retrieval.

---

# 8. DEVELOPER WORKSPACE

Modul pengembangan kode.

Fitur yang direncanakan:

### Project Management

- Membuat project.
- Menghapus project.
- Mengganti nama.
- Membuat folder.
- Mengunggah file.
- Menghapus file.
- Mengedit file.
- Mengimpor project.
- Mengekspor project.
- Melihat riwayat perubahan.

### Import Project

Metode:

- ZIP.
- Manual Upload.
- GitHub Repository.

### Code Editor

Fitur:

- Syntax highlighting.
- Nomor baris.
- Pencarian kode.
- Pencarian nama fungsi.
- Copy dan paste.
- Edit kode.
- Membandingkan versi.
- Preview perubahan.

CodeMirror atau Monaco Editor dapat dipertimbangkan pada fase pengembangan editor.

### GitHub Integration

Pengembangan lanjutan:

- Membaca repository.
- Mengambil file.
- Membaca struktur folder.
- Membandingkan perubahan.
- Mengirim perubahan kembali setelah persetujuan.

---

# 9. PROJECT INTELLIGENCE

Tujuannya agar AI memahami keseluruhan project, bukan hanya potongan kode.

Contoh struktur:

```
PROJECT PNM MEKAAR
│
├── Code.gs
├── Config.gs
├── Database.gs
├── WhatsApp.gs
├── Monitoring.gs
├── Report.gs
├── Dashboard.html
├── JavaScript.html
├── Style.html
│
└── Documentation/
```

### Code Indexing

Sistem membaca setiap file dan membuat indeks.

Informasi yang diindeks:

- Nama fungsi.
- Parameter.
- Variabel global.
- Pemanggilan fungsi.
- Hubungan antarfile.
- Lokasi kode.

### Function Mapping

Contoh:

```
kirimWAHasilInterview()
│
├── getDataUnit()
├── formatNomorWA()
├── kirimPesan()
├── simpanLog()
└── updateStatus()
```

### Dependency Analysis

Mencari:

- Fungsi yang memanggil fungsi lain.
- Variabel yang digunakan.
- File yang saling bergantung.
- Dampak perubahan kode.

### Smart Retrieval

Tidak mengirim seluruh kode ke AI setiap kali ada pertanyaan.

Sistem mencari bagian yang relevan.

Misalnya pengguna bertanya:

"Kenapa fungsi pengiriman WhatsApp tidak mengubah status kandidat?"

Sistem mengambil:

- Fungsi pengiriman.
- Fungsi update status.
- Fungsi penyimpanan.
- Variabel terkait.
- Fungsi pemanggil.

Kemudian mengirim konteks yang relevan ke model AI.

### Deep Project Analysis

Analisis besar dilakukan bertahap:

1. Analisis struktur.
2. Analisis file.
3. Analisis hubungan antarfile.
4. Analisis masalah.
5. Penyusunan laporan.

Hasil indexing dan analisis disimpan agar tidak selalu mengulang seluruh proses.

Sistem harus mendukung incremental indexing ketika hanya satu atau beberapa file berubah.

---

# 10. AI DEVELOPER AGENT

AI nantinya dapat membantu melakukan perubahan kode secara aktif.

Fitur:

- Generate Code.
- Edit Code.
- Debug Code.
- Refactor.
- Add Function.
- Remove Function.
- Multi-file Editing.
- Code Comparison.
- Rollback.

Alur:

```
PERINTAH PENGGUNA
       |
       v
AI MEMAHAMI PROJECT
       |
       v
MENCARI FILE TERKAIT
       |
       v
MENGANALISIS KODE
       |
       v
MEMBUAT SOLUSI
       |
       v
PREVIEW / DIFF
       |
       v
PENGUJIAN
       |
       v
PERSETUJUAN USER
       |
       v
SIMPAN PERUBAHAN
       |
       v
UPDATE INDEX DAN MEMORY
```

Tidak ada perubahan permanen tanpa persetujuan pengguna.

Setiap perubahan menyimpan:

- Versi sebelum.
- Versi sesudah.
- Nama file.
- Waktu.
- Deskripsi.
- Model AI yang digunakan.

Harus tersedia rollback.

Menjalankan kode project secara otomatis bukan prioritas tahap awal.

---

# 11. DATA ANALYST

Modul analisis angka dan laporan.

Format input:

- XLSX.
- CSV.
- JSON.
- Google Spreadsheet.

Kemampuan:

- Menghitung data.
- Menganalisis jumlah karyawan.
- Menghitung turnover.
- Mengukur produktivitas.
- Membandingkan periode.
- Mencari tren.
- Membuat grafik.
- Menghasilkan ringkasan dan interpretasi.

AI harus membedakan data aktual, hasil perhitungan, dan interpretasi.

Perhitungan penting sebaiknya dilakukan menggunakan kode yang dapat diverifikasi, bukan hanya mengandalkan perkiraan model.

---

# 12. DOCUMENT ANALYSIS

Format dokumen:

- PDF.
- DOCX.
- XLSX.
- CSV.
- TXT.
- MD.
- GS.
- HTML.
- JS.
- JSON.

Kemampuan:

- Membaca dokumen.
- Merangkum isi.
- Tanya jawab berdasarkan dokumen.
- Membandingkan dua dokumen.
- Mencari informasi tertentu.
- Mengambil data.
- Membuat laporan.

OCR diperlukan untuk dokumen hasil scan.

---

# 13. MEMORY CENTER

Memory dibagi menjadi tiga.

### Conversation Memory

Menyimpan:

- Ringkasan percakapan.
- Konteks diskusi.
- Keputusan penting.
- Pertanyaan yang belum selesai.

### Project Memory

Menyimpan:

- Struktur project.
- Penjelasan file.
- Penjelasan fungsi.
- Dependency.
- Dokumentasi.
- Riwayat perubahan.

### Knowledge Memory

Menyimpan:

- Dokumentasi teknis.
- Panduan coding.
- Catatan API.
- Referensi umum.

Memory harus dapat dilihat, diperbarui, dan dihapus oleh pengguna.

---

# 14. STRUKTUR UI/UX

Konsep visual: AI Developer Workspace.

### Desktop

Tiga area utama:

| Area   | Fungsi                                   |
| ------ | ---------------------------------------- |
| Kiri   | Navigasi dan Project Explorer            |
| Tengah | AI Chat atau Editor                      |
| Kanan  | Project Context, File, Memory, dan Model |

### Mobile

Karena aplikasi dirancang mobile-first:

- Sidebar menjadi drawer.
- Chat menjadi area utama.
- Project Panel dapat dibuka terpisah.
- Editor dapat menggunakan tampilan fullscreen.
- Panel kanan menjadi drawer atau halaman terpisah.
- Semua kontrol harus nyaman disentuh.
- Tidak mengharuskan pengguna berpindah banyak tab.

Desain harus tetap nyaman pada layar laptop.

---

# 15. STORAGE SYSTEM

Penyimpanan direncanakan sebagai kombinasi local dan cloud.

| Jenis data             | Penyimpanan            |
| ---------------------- | ---------------------- |
| Chat history           | IndexedDB              |
| Settings               | IndexedDB              |
| Project metadata       | IndexedDB              |
| Project files          | IndexedDB              |
| Project backup         | Google Drive           |
| Data terstruktur cloud | Google Spreadsheet     |
| API Key                | Backend/secret storage |
| Memory                 | Local + Cloud Sync     |

### Offline

Ketika offline:

- Chat history dapat dibuka.
- Project dapat dikelola.
- File dapat diedit.
- Settings tetap tersedia.
- Perubahan masuk antrean sinkronisasi.

Saat online:

- Sinkronisasi.
- Deteksi perubahan.
- Penanganan konflik.
- Backup.

Cloud backup dan sinkronisasi belum diimplementasikan pada kode yang sudah dikirim.

---

# 16. KEAMANAN

Ketentuan:

1. Tidak menanam API Key di frontend.
2. Tidak mengunggah API Key ke GitHub.
3. Kredensial dikelola di backend atau penyimpanan rahasia.
4. Akses file dibatasi.
5. Backup dapat dipulihkan.
6. Perubahan kode memiliki versi.
7. Penghapusan project membutuhkan konfirmasi.
8. GitHub menggunakan izin minimum.
9. Tidak menjalankan kode tanpa persetujuan.
10. API berbayar memerlukan persetujuan.
11. Data setiap pengguna harus terisolasi jika menjadi multi-user.

Repository Private bukan pengganti sistem pengamanan kredensial.

---

# 17. ROADMAP PENGEMBANGAN

| Fase | Fokus                              | Status            |
| ---- | ---------------------------------- | ----------------- |
| 1    | Fondasi aplikasi dan AI Chat       | Sedang dikerjakan |
| 2    | Local Database dan Cloud Sync      | Belum             |
| 3    | Developer Workspace                | Belum             |
| 4    | Project Intelligence               | Belum             |
| 5    | AI Developer Agent                 | Belum             |
| 6    | Data Analyst dan Document Analysis | Belum             |

## Detail Fase 1

Target:

1. Dashboard.
2. AI Chat.
3. Chat History.
4. Settings.
5. Project Panel.
6. IndexedDB.
7. Responsive UI.
8. Navigasi seluruh halaman.

Prioritas pengerjaan bukan langsung menghubungkan API AI.

Kita harus memastikan struktur dan penyimpanan lokal berjalan terlebih dahulu.

---

# 18. LINGKUNGAN PENGEMBANGAN

Tools yang direncanakan:

| Tool               | Kegunaan                       |
| ------------------ | ------------------------------ |
| GitHub             | Repository dan version control |
| GitHub Codespaces  | Editor browser                 |
| GitHub Pages       | Hosting frontend               |
| Google Apps Script | Backend awal                   |
| Google Drive       | Backup cloud                   |

Repository yang direncanakan bernama:

```
ai-workspace
```

Visibilitas: Private.

Nama repository dan status pembuatannya perlu dikonfirmasi berdasarkan repository aktual. Jangan mengasumsikan URL atau status repository apabila belum diberikan.

### Aturan mengelola kode

Setiap perubahan harus menyebutkan:

```
FITUR:
Nama fitur

FILE BARU:
- lokasi/file.js

FILE DIUBAH:
- lokasi/file.css
- index.html

FILE TIDAK DIUBAH:
- file lainnya

JENIS PERUBAHAN:
- Kode lengkap / patch

PENGUJIAN:
- Daftar fungsi yang harus diperiksa
```

Simpan versi sebelum perubahan besar melalui Git.

---

# 19. KONDISI KODE AKTUAL YANG SUDAH DIBERIKAN

Bagian ini sangat penting.

Berikut file frontend yang sudah dikirim dan dibaca dalam percakapan sebelumnya.

**Jangan menganggap semua fitur sudah selesai. File-file ini merupakan fondasi awal.**

## A. app.js

Lokasi yang dilaporkan:

```
app.js
```

File ini berada di frontend GitHub.

Fungsinya mencakup:

### DOM references

```
const sidebar = document.getElementById("sidebar");
const mobileMenu = document.getElementById("mobileMenu");
const pageTitle = document.getElementById("pageTitle");
const pageContent = document.getElementById("pageContent");
```

### Global state

```
let currentPage = "dashboard";
let currentConversationId = null;
let selectedModel = "Gemini";
let chatMessages = [];
```

### pageNames

Daftar halaman:

```
const pageNames = {
    dashboard: "Dashboard",
    chat: "AI Chat",
    projects: "Developer Workspace",
    analyst: "Data Analyst",
    documents: "Documents",
    history: "History",
    settings: "Settings"
};
```

### Fungsi yang sudah tersedia

| Fungsi                      | Kegunaan                |
| --------------------------- | ----------------------- |
| `createId()`                | Membuat ID percakapan   |
| `dashboardTemplate()`       | Template Dashboard      |
| `chatTemplate()`            | Template AI Chat        |
| `historyTemplate()`         | Template History        |
| `placeholderTemplate(page)` | Placeholder modul       |
| `openPage(page)`            | Navigasi halaman        |
| `setupChat()`               | Memasang event AI Chat  |
| `startNewChat()`            | Memulai chat baru       |
| `saveCurrentChat()`         | Menyimpan chat          |
| `renderMessages()`          | Menampilkan pesan       |
| `loadHistory()`             | Memuat daftar riwayat   |
| `openConversation(id)`      | Membuka percakapan lama |

### Kondisi AI Chat

Sudah tersedia:

- Tampilan pemilihan model.
- Gemini sebagai pilihan awal.
- DeepSeek.
- Claude.
- OpenRouter.
- New Chat.
- Input pesan.
- Tampilan bubble.
- Penyimpanan pesan user.
- Menyimpan percakapan ke IndexedDB.

Belum tersedia:

- API AI.
- Jawaban dari AI.
- Streaming response.
- AI Router.
- Token tracking.
- Fallback.
- Pengiriman file.
- Context management.

Saat ini submit pesan hanya menambahkan pesan pengguna ke `chatMessages` dan menyimpannya ke database.

Belum ada request ke model AI.

### Kondisi History

Sudah tersedia:

- Membaca daftar percakapan.
- Menampilkan judul.
- Menampilkan model.
- Menampilkan waktu pembaruan.
- Membuka percakapan.
- Menghapus percakapan.

### Kondisi navigasi

`openPage(page)` telah menangani:

- Dashboard.
- AI Chat.
- History.

Untuk Projects, Analyst, Documents, dan Settings masih menggunakan:

```
placeholderTemplate(page)
```

Artinya semua halaman selain tiga halaman di atas masih berupa placeholder.

### Catatan teknis app.js

- Event navigasi memakai event delegation melalui `document.addEventListener("click", ...)`.
- State percakapan masih menggunakan variabel global sederhana.
- Pemilihan model hanya mengubah `selectedModel`, belum menghubungkan provider.
- `startNewChat()` mengosongkan percakapan aktif, tetapi tidak menghapus percakapan lama yang sudah disimpan.
- `openConversation()` membaca data dari IndexedDB lalu membuka halaman Chat.
- Judul percakapan diambil dari 60 karakter pertama pesan pertama.

Jangan menghapus fungsi-fungsi tersebut ketika melakukan pengembangan berikutnya tanpa memeriksa dependensinya.

---

## B. index.html

File ini berfungsi sebagai kerangka HTML utama.

Struktur aktual:

```
<body>
│
└── app-container
    │
    ├── sidebar
    │   ├── brand
    │   ├── Dashboard
    │   ├── AI Chat
    │   ├── Projects
    │   ├── Data Analyst
    │   ├── Documents
    │   ├── History
    │   └── Settings
    │
    └── main-content
        │
        ├── topbar
        │   ├── mobileMenu
        │   ├── pageTitle
        │   └── profile
        │
        └── pageContent
```

Elemen penting yang harus dipertahankan ID-nya karena digunakan app.js:

```
id="sidebar"
id="mobileMenu"
id="pageTitle"
id="pageContent"
```

Menu menggunakan:

```
data-page="dashboard"
data-page="chat"
data-page="projects"
data-page="analyst"
data-page="documents"
data-page="history"
data-page="settings"
```

Pemanggilan file:

```
<link rel="stylesheet" href="style.css">
```

```
<script src="js/core/storage.js"></script>
<script src="app.js"></script>
```

Penting: urutan pemanggilan script harus dipertahankan agar `WorkspaceDB` tersedia sebelum `app.js` berjalan.

Dashboard awal masih ditulis langsung di index.html, tetapi app.js juga memiliki `dashboardTemplate()` yang akan menggantikan isi `pageContent` ketika aplikasi dijalankan.

---

## C. storage.js

Lokasi aktual:

```
js/core/storage.js
```

File ini menyediakan IndexedDB melalui objek:

```
const WorkspaceDB = (() => {
    // ...
})();
```

Konfigurasi database:

```
const DB_NAME = "AIWorkspaceDB";
const DB_VERSION = 1;
const STORE = "conversations";
```

Database:

- Nama: `AIWorkspaceDB`
- Versi: `1`
- Object Store: `conversations`
- Key: `id`

Fungsi yang telah tersedia:

| Fungsi               | Fungsi                         |
| -------------------- | ------------------------------ |
| `open()`             | Membuka IndexedDB              |
| `save(conversation)` | Menambah atau memperbarui data |
| `getAll()`           | Mengambil seluruh percakapan   |
| `get(id)`            | Mengambil satu percakapan      |
| `remove(id)`         | Menghapus percakapan           |

Struktur objek percakapan yang disimpan oleh app.js:

```
{
    id: "chat-...",
    title: "Judul percakapan",
    model: "Gemini",
    messages: [
        {
            role: "user",
            content: "Isi pesan",
            time: 123456789
        }
    ],
    updatedAt: 123456789
}
```

Saat ini IndexedDB baru digunakan untuk menyimpan percakapan.

Belum tersedia object store untuk:

- Projects.
- Files.
- Settings.
- Project Memory.
- Knowledge Memory.
- Sync Queue.
- Version History.

Jangan mengubah nama database atau object store tanpa mempertimbangkan migrasi data karena pengguna mungkin sudah memiliki riwayat chat di browser.

Objek `WorkspaceDB` saat ini hanya memiliki:

```
return {
    save,
    getAll,
    get,
    remove
};
```

---

## D. style.css

File ini merupakan stylesheet utama.

Lokasi aktual:

```
style.css
```

Bukan `css/main.css`.

Bagian yang sudah tersedia:

1. Global reset.
2. Dark theme.
3. App container.
4. Sidebar.
5. Menu navigation.
6. Sidebar status.
7. Topbar.
8. Breadcrumb.
9. Profile.
10. Dashboard welcome section.
11. Module grid.
12. Module cards.
13. Mobile menu.
14. Responsive layout.
15. Chat layout.
16. Chat toolbar.
17. Chat messages.
18. Chat bubbles.
19. Chat input.
20. Chat empty state.
21. Chat History.
22. History actions.

Tema warna utama:

```
body {
    background: #10131c;
    color: #f1f3f9;
}
```

Warna aksen:

```
#7166ed
#8b80ff
#958aff
```

### Responsive

Breakpoint utama:

```
@media (max-width: 700px)
```

Pada mobile:

- Sidebar berubah menjadi drawer.
- Tombol mobile menu muncul.
- Module grid menjadi satu kolom.
- Chat layout menyesuaikan tinggi layar.
- Chat toolbar dapat membungkus.
- History item berubah vertikal.

### Catatan

UI sekarang menggunakan:

- Sidebar kiri.
- Main content.

Panel ketiga di sebelah kanan belum dibuat.

Desain tiga panel merupakan target pengembangan berikutnya, tetapi harus dilakukan secara bertahap dengan mempertimbangkan layar HP.

---

# 20. STRUKTUR FILE AKTUAL VS RENCANA

Struktur yang sudah diketahui dari kode:

```
ai-workspace/
│
├── index.html
├── style.css
├── app.js
│
└── js/
    └── core/
        └── storage.js
```

Ini adalah struktur yang benar-benar sudah dikonfirmasi melalui file yang dikirim.

Rencana struktur modular masa depan:

```
ai-workspace/
│
├── index.html
├── manifest.json
├── service-worker.js
│
├── assets/
│   ├── icons/
│   └── images/
│
├── css/
│   ├── main.css
│   ├── layout.css
│   ├── chat.css
│   ├── editor.css
│   └── responsive.css
│
├── js/
│   ├── app.js
│   ├── router.js
│   ├── state.js
│   │
│   ├── core/
│   │   ├── storage.js
│   │   ├── sync.js
│   │   ├── api-client.js
│   │   └── settings.js
│   │
│   ├── ai/
│   │   ├── ai-router.js
│   │   ├── deepseek.js
│   │   ├── gemini.js
│   │   ├── claude.js
│   │   ├── openrouter.js
│   │   └── memory.js
│   │
│   ├── chat/
│   │   ├── chat-manager.js
│   │   ├── chat-history.js
│   │   └── chat-ui.js
│   │
│   ├── developer/
│   │   ├── project-manager.js
│   │   ├── file-manager.js
│   │   ├── code-editor.js
│   │   ├── code-indexer.js
│   │   ├── dependency-analyzer.js
│   │   ├── project-memory.js
│   │   └── ai-agent.js
│   │
│   ├── analyst/
│   │   └── data-analyzer.js
│   │
│   └── documents/
│       └── document-reader.js
│
├── backend/
│   └── apps-script/
│       ├── Code.gs
│       ├── Config.gs
│       ├── AI.gs
│       ├── Storage.gs
│       └── Auth.gs
│
└── docs/
    ├── PROJECT_MASTER.md
    ├── ARCHITECTURE.md
    ├── DATABASE_SCHEMA.md
    ├── API_DOCUMENTATION.md
    ├── CHANGELOG.md
    └── DEVELOPMENT_STATUS.md
```

Struktur ini adalah rancangan masa depan, bukan kondisi kode aktual.

**Jangan langsung memindahkan seluruh file sekarang.**

Pengembangan struktur modular harus dilakukan secara bertahap agar referensi script dan CSS tidak rusak.

---

# 21. HAL YANG SUDAH DIKERJAKAN DAN BELUM

## Sudah dibuat

| Item             | Kondisi             |
| ---------------- | ------------------- |
| index.html       | Sudah dibuat        |
| app.js           | Sudah dibuat        |
| style.css        | Sudah dibuat        |
| storage.js       | Sudah dibuat        |
| Sidebar          | Sudah ada           |
| Dashboard        | Sudah ada           |
| Navigasi dasar   | Sudah ada           |
| AI Chat UI       | Sudah ada           |
| Model selector   | Sudah ada secara UI |
| New Chat         | Sudah ada           |
| Render pesan     | Sudah ada           |
| IndexedDB        | Sudah ada           |
| Save chat        | Sudah ada           |
| History list     | Sudah ada           |
| Open chat        | Sudah ada           |
| Delete chat      | Sudah ada           |
| Responsive dasar | Sudah ada           |

## Belum dibuat atau belum diimplementasikan

| Item                    | Kondisi     |
| ----------------------- | ----------- |
| API AI                  | Belum       |
| AI Router               | Belum       |
| Settings                | Placeholder |
| Project Panel           | Placeholder |
| Project CRUD            | Belum       |
| File Manager            | Belum       |
| Code Editor             | Belum       |
| Project Context         | Belum       |
| AI Handoff              | Belum       |
| Project Indexing        | Belum       |
| Memory Center           | Belum       |
| Cloud Sync              | Belum       |
| Google Drive Backup     | Belum       |
| Apps Script Backend     | Belum       |
| PWA Manifest            | Belum       |
| Service Worker          | Belum       |
| Multi-provider fallback | Belum       |
| Data Analyst            | Placeholder |
| Document Analysis       | Placeholder |
| MCP Connector           | Belum       |

---

# 22. HAL YANG PERLU DIAUDIT PADA KODE SEKARANG

Sebelum menambahkan banyak fitur, periksa beberapa hal berikut.

### A. Navigasi

Pastikan semua menu dapat berpindah halaman dan tidak merusak state.

Periksa:

- Dashboard.
- Chat.
- Projects.
- Analyst.
- Documents.
- History.
- Settings.

History sudah memiliki implementasi, sedangkan modul lainnya masih menggunakan placeholder.

### B. Chat lifecycle

Periksa:

- New Chat.
- Memulai percakapan.
- Menyimpan pesan.
- Membuka percakapan lama.
- Mengganti model.
- Menghapus percakapan.

Satu percakapan yang disimpan perlu diuji apakah dapat dibuka kembali dengan benar.

### C. IndexedDB

Periksa:

- Database berhasil dibuka.
- Data berhasil disimpan.
- Data berhasil dibaca.
- Data dapat dihapus.
- Data tetap ada setelah browser direfresh.
- Tidak terjadi kerusakan data ketika aplikasi diperbarui.

### D. Responsive

Uji minimal:

- Android dengan layar kecil.
- Android dengan layar lebih besar.
- Laptop.
- Desktop.

Perhatikan:

- Sidebar.
- Chat input.
- History actions.
- Overflow horizontal.
- Tinggi chat area.
- Area sentuh tombol.

### E. Keamanan

Pastikan tidak ada API Key di frontend.

---

# 23. URUTAN PEKERJAAN SELANJUTNYA

Kita sedang berada pada tahap pembangunan fondasi.

Jangan langsung menghubungkan API AI.

Urutan yang direkomendasikan:

## Langkah 1 — Audit kode saat ini

Pelajari empat file:

- `index.html`
- `app.js`
- `style.css`
- `js/core/storage.js`

Keempat file tersebut sudah diberikan dalam percakapan sebelumnya.

Pastikan tidak ada perubahan yang dilakukan sebelum memahami struktur dan hubungan antarfile.

## Langkah 2 — Selesaikan navigasi

Target:

- Semua halaman bisa dibuka.
- Active menu benar.
- Mobile drawer bekerja.
- Tidak ada event listener ganda.
- State percakapan tidak hilang ketika berpindah halaman.

## Langkah 3 — Rancang UI/UX

Kembangkan konsep tiga area:

```
DESKTOP

+----------+----------------------+-----------------+
|          |                      |                 |
| SIDEBAR  |   MAIN WORKSPACE      | PROJECT PANEL   |
|          |                      |                 |
| Menu     | Chat / Editor        | Context         |
| Projects | Dashboard            | Files           |
| History  | Analyst              | Model           |
| Settings | Documents            | Memory          |
|          |                      |                 |
+----------+----------------------+-----------------+
```

Untuk mobile:

```
+------------------------+
| Topbar + Mobile Menu   |
+------------------------+
|                        |
|     MAIN WORKSPACE     |
|                        |
|     Chat / Editor      |
|                        |
|                        |
+------------------------+
| Project / Context      |
| dibuka saat diperlukan |
+------------------------+
```

Pastikan mobile-first menjadi pertimbangan utama.

## Langkah 4 — Penyempurnaan IndexedDB

Rancang database agar tidak hanya menyimpan percakapan.

Objek store berikut dapat dipertimbangkan:

```
AIWorkspaceDB
│
├── conversations
├── projects
├── files
├── settings
├── projectMemory
├── knowledgeMemory
├── syncQueue
└── versions
```

Jangan langsung menerapkan semua object store.

Buat schema dan migration plan terlebih dahulu agar data percakapan yang sudah ada tidak hilang.

## Langkah 5 — Project Panel

Mulai dengan fungsi dasar:

- Membuat project.
- Mengubah nama.
- Menghapus project.
- Membuka project.
- Menyimpan metadata project.

Berikutnya baru menambahkan folder dan file.

## Langkah 6 — Settings

Menyiapkan:

- Preferensi tampilan.
- Provider Manager.
- Model pilihan.
- Status provider.
- Konfigurasi backend.
- Pengaturan penyimpanan.

API Key tidak boleh disimpan secara terbuka di frontend.

## Langkah 7 — Pengujian fondasi

Pastikan navigasi, penyimpanan, dan UI stabil sebelum masuk ke integrasi AI.

---

# 24. DOKUMENTASI PROJECT

Dokumentasi utama yang nantinya disimpan dalam repository:

| File                  | Isi                      |
| --------------------- | ------------------------ |
| PROJECT_MASTER.md     | Visi dan gambaran proyek |
| ARCHITECTURE.md       | Arsitektur teknis        |
| DATABASE_SCHEMA.md    | Struktur database        |
| API_DOCUMENTATION.md  | Integrasi AI             |
| CHANGELOG.md          | Riwayat perubahan        |
| DEVELOPMENT_STATUS.md | Status pengembangan      |

Setiap perubahan fitur harus memperbarui dokumentasi yang relevan.

Dokumentasi ini juga menjadi dasar ketika pekerjaan dilanjutkan pada percakapan AI berbeda.

---

# 25. KRITERIA KEBERHASILAN FASE 1

Fase 1 dianggap selesai apabila:

1. Dashboard dapat dibuka.
2. Seluruh menu navigasi bekerja.
3. Tampilan nyaman pada HP dan laptop.
4. AI Chat dapat digunakan untuk membuat percakapan lokal.
5. Percakapan dapat disimpan.
6. Riwayat dapat dibuka.
7. Riwayat dapat dihapus.
8. Model dapat dipilih dan preferensinya tersimpan.
9. Settings memiliki tampilan dan struktur pengaturan.
10. Project Panel dapat membuat serta mengelola metadata project.
11. IndexedDB stabil.
12. Aplikasi dapat mengakses data lokal ketika offline.

Catatan: kriteria chat pada tahap ini hanya mencakup pengelolaan percakapan lokal. Integrasi AI cloud dapat dikerjakan setelah fondasi stabil.

---

# 26. KEPUTUSAN PROJECT YANG TIDAK BOLEH TERLUPAKAN

| Aspek                   | Keputusan                         |
| ----------------------- | --------------------------------- |
| Nama                    | AI Workspace                      |
| Konsep                  | All-in-One AI Developer Workspace |
| Penggunaan awal         | Personal                          |
| Pengembangan masa depan | Multi-user                        |
| Frontend                | HTML, CSS, JavaScript             |
| Database lokal          | IndexedDB                         |
| Backend awal            | Google Apps Script                |
| Cloud Storage           | Google Drive                      |
| Cloud Database awal     | Google Spreadsheet                |
| Hosting                 | GitHub Pages                      |
| Repository              | ai-workspace                      |
| Prioritas AI            | Gratis                            |
| Provider                | Multi-provider                    |
| External Chat           | Claude Web, DeepSeek Web          |
| AI Handoff              | Ya                                |
| Project Context         | Universal                         |
| Local AI                | Alternatif                        |
| PWA                     | Ya                                |
| Target perangkat        | HP dan laptop                     |
| UI                      | Mobile-first Developer Workspace  |
| Pengeditan kode AI      | Dengan persetujuan pengguna       |
| Backup                  | Versioning dan rollback           |

---

# 27. KONTEKS PENGEMBANGAN DAN CARA BEKERJA DENGAN PENGGUNA

Pengguna ingin membangun aplikasi ini secara bertahap.

Pengembangan kemungkinan sering dilakukan dari HP Android, sehingga instruksi harus praktis.

Perhatikan:

- Hindari meminta pengguna membuka banyak tab sekaligus.
- Hindari memindahkan banyak file tanpa kebutuhan.
- Jangan memberikan perubahan yang memerlukan penyalinan puluhan bagian kode secara manual jika bisa dibuat lebih sederhana.
- Berikan lokasi file yang tepat.
- Berikan kode lengkap jika memang lebih aman mengganti satu file.
- Jika hanya mengubah satu fungsi, tunjukkan lokasi awal dan akhir bagian yang diganti.
- Pertahankan fungsi lain yang tidak terkait.
- Jelaskan dampak perubahan sebelum menerapkannya.
- Jangan meminta kembali kode yang sudah diberikan dalam dokumen ini kecuali perlu melihat versi terbarunya.
- Jangan membuat asumsi bahwa deployment, repository, atau backend telah dikonfigurasi tanpa bukti.

Pengguna menginginkan proses pembangunan yang bisa dipahami, bukan sekadar menerima kumpulan kode tanpa mengetahui fungsinya.

---

# 28. TUGAS PERTAMA UNTUK AI BERIKUTNYA

Setelah membaca seluruh dokumen ini, lanjutkan dari posisi terakhir.

**Jangan membuat ulang AI Workspace. Jangan langsung menghubungkan API AI. Jangan langsung membuat seluruh modul.**

Mulai dengan:

1. Konfirmasi bahwa empat file frontend telah dipahami berdasarkan dokumentasi ini.
2. Lakukan audit struktur kode yang sudah ada.
3. Identifikasi masalah nyata yang perlu diperbaiki terlebih dahulu.
4. Bedakan masalah yang perlu segera diperbaiki dengan pengembangan fitur yang masih bisa ditunda.
5. Berikan urutan pekerjaan paling aman untuk menyelesaikan fondasi Tahap 1.
6. Pertahankan desain dan fungsi yang sudah dibuat selama tidak ada alasan teknis untuk mengubahnya.

Jika diperlukan, minta file tambahan yang memang belum tersedia. Jangan meminta pengguna mengirim ulang file yang sudah lengkap dan tercantum dalam dokumen ini.

## STATUS TERAKHIR

**Project: AI Workspace**

**Tahap: 1 — Fondasi Aplikasi**

**Status: Frontend awal telah dibuat dan kode utamanya telah dibaca.**

File yang sudah diberikan:

- `index.html`
- `app.js`
- `style.css`
- `js/core/storage.js`

AI Chat masih menggunakan penyimpanan lokal dan belum tersambung ke provider AI.

History sudah memiliki fungsi dasar.

Projects, Analyst, Documents, dan Settings masih berupa placeholder.

Belum ada integrasi backend Apps Script, cloud sync, API AI, atau sistem PWA lengkap.

**Titik lanjutan: Audit dan penyempurnaan fondasi frontend serta IndexedDB sebelum menambahkan fitur baru.**

---

**PESAN PENUTUP UNTUK AI:**

Perlakukan dokumen ini sebagai acuan utama project AI Workspace. Fokus pada pengembangan bertahap, modular, mobile-first, local-first, dan hemat biaya.

Jangan mengejar banyaknya fitur dengan mengorbankan kestabilan fondasi.

Setiap perubahan harus terukur, terdokumentasi, dan tidak merusak fungsi yang sudah berjalan.

Tujuan kita bukan sekadar membuat chatbot, melainkan membangun satu lingkungan kerja AI yang mampu mengelola percakapan, project, kode, data, dokumen, dan konteks lintas model AI dalam satu aplikasi.

**Lanjutkan dari kondisi kode aktual, bukan dari nol.**

**Saran saya:** Simpan dokumen ini dengan nama `AI_WORKSPACE_MASTER_HANDOFF.md` di folder `docs/` pada repository GitHub.

Dengan begitu, dokumen ini bukan hanya menjadi pegangan untuk AI chat baru, tetapi juga menjadi dokumentasi permanen project.

Satu hal yang sengaja saya pertahankan dalam dokumen: **kode aktual dan rancangan masa depan dipisahkan dengan jelas**, supaya AI berikutnya tidak mengira fitur yang masih direncanakan sudah benar-benar tersedia.

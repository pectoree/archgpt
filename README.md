# Archantum MCP Bridge

Gateway HTTP untuk menjalankan fork lokal `samp-mcp` melalui Supergateway.

## Konfigurasi hosting

Wajib atur environment variable berikut pada panel hosting:

- `MCP_API_KEY`: token acak minimal 32 karakter.
- `PORT` atau `SERVER_PORT`: port yang disediakan hosting (umumnya otomatis).
- `SAMP_SERVER_ROOT`: path absolut folder server SA-MP (opsional; dapat diatur melalui tool `set_server_root`).
- `CHROMIUM_PATH`: path Chromium/Chrome sistem jika hosting sudah menyediakan browser sendiri (opsional).
- `GIT_COMMIT_SHA`: commit SHA yang disuntikkan deployment platform (opsional; jika kosong, startup mencetak hash SHA-256 gabungan `index.js` dan `samp/src/rp-sftp.ts`).
- `RP_SFTP_HOST` (default `node.viancloud.my.id`), `RP_SFTP_PORT` (default `2022`), `RP_SFTP_USERNAME` (atau nama lama `RP_SFTP_USER`), dan `RP_SFTP_PASSWORD`: koneksi SFTP RP.
- `RP_SFTP_HOST_FINGERPRINT` atau `RP_SFTP_KNOWN_HOSTS`: pin host key wajib. Untuk `RP_SFTP_KNOWN_HOSTS`, gunakan baris format OpenSSH `known_hosts` yang cocok dengan host dan port. Jangan gunakan fingerprint yang belum diverifikasi.
- `RP_SFTP_REMOTE_ROOT`: root SFTP server RP (default `/`; pada akun RP yang diaudit, root berisi `server.cfg` dan `gamemodes/`).
- `RP_DEPLOY_ARTIFACT_DIR`: folder lokal untuk staging `arch.amx` (default `./artifacts`).

Token tidak boleh ditulis di `index.js`, README, file konfigurasi publik, atau commit Git. Jika token lama pernah tersimpan di repo, rotasi token tersebut di panel hosting.

## Instalasi

1. Gunakan Node.js v21.7.3 (versi hosting yang diuji CI).
2. Jalankan `npm install` pada root aplikasi.
3. Pastikan main file adalah `index.js`.
4. Atur `MCP_API_KEY` melalui environment variables panel atau file `.env` di folder aplikasi. Minimal 32 karakter; jangan commit file `.env` dan jangan cetak nilainya ke log.
5. Restart aplikasi.

Folder `samp/dist` di-commit bersama source. Startup panel menjalankan `node index.js` secara langsung, jadi aplikasi tidak bergantung pada `prestart`; startup memverifikasi bahwa `node_modules/.bin/samp-mcp` benar-benar mengarah ke `samp/dist/index.js` lokal dan mencetak versi serta SHA-256 entrypoint.

## Endpoint

- MCP: `/mcp`
- Health: `/health`

Autentikasi gateway menggunakan Bearer token atau header `X-API-Key`.

## TextDraw

Folder `samp` berisi source fork `samp-mcp` (MIT) yang digunakan sebagai package lokal. Tool CRUD, import/export, dan editor preview bawaan tetap dipertahankan. Tool tambahan `textdraw_screenshot` mengembalikan PNG 640x480 sebagai MCP image beserta daftar bounding box; `overlay=true` menambahkan label ID dan outline pada gambar.

Screenshot menggunakan headless Chromium. Paket Chromium menambah ukuran instalasi; jika hosting menyediakan browser sendiri, atur `CHROMIUM_PATH`.

## Deployment RP melalui SFTP

Bridge menyediakan tool MCP berikut:

- `rp_sftp_source_sync`: mirror read-only file `.pwn` dan `.inc` dari `gamemodes/`, `include/`, dan `pawno/include/` ke workspace Bot; mengabaikan AMX, konfigurasi, log, dan kredensial. Mengembalikan path lokal untuk dipasang melalui `set_server_root`.
- `rp_sftp_status`: koneksi read-only, daftar root, mode aktif, checksum AMX produksi, dan checksum artifact lokal.
- `rp_deploy_arch_amx`: backup AMX lama, upload ke file sementara, verifikasi SHA-256 + ukuran, lalu ganti file produksi. Tool wajib menerima SHA-256 artifact dan `confirm: true`.
- `rp_sftp_log_tail`: membaca bagian akhir `log.txt` atau `svlog.txt`.

Letakkan file hasil compile bernama `arch.amx` di `RP_DEPLOY_ARTIFACT_DIR`. Default-nya folder `artifacts/` di direktori kerja aplikasi Bot. Jalankan `rp_sftp_status`, cocokkan SHA-256, lalu panggil `rp_deploy_arch_amx` dengan hash yang sama. Backup disimpan di `/backups/` pada root SFTP RP. Tool tidak pernah menjalankan restart.

Sumber fingerprint tepercaya adalah informasi host key resmi dari penyedia hosting (panel/dokumentasi/support) atau konfirmasi langsung provider. `ssh-keyscan` hanya mengambil kunci yang disajikan jaringan saat itu; hasilnya bukan bukti identitas dan harus dibandingkan dengan sumber resmi. Untuk melihat kandidat dari Termux:

```bash
ssh-keyscan -p 2022 node.viancloud.my.id 2>/dev/null | ssh-keygen -lf - -E sha256
```

Masukkan nilai `SHA256:...` yang sudah diverifikasi ke `RP_SFTP_HOST_FINGERPRINT`. Jika kedua variabel pin (`RP_SFTP_HOST_FINGERPRINT` dan `RP_SFTP_KNOWN_HOSTS`) kosong, bootstrap aman akan mencetak `FINGERPRINT_REQUIRED` dan kandidat `SHA256:...` ke log, lalu menolak koneksi. Salin hanya setelah mencocokkan kandidat dengan penyedia hosting, set environment variable, lalu restart. Host key tidak pernah diterima otomatis. Simpan password SFTP sebagai environment secret di panel Bot; jangan masukkan ke GitHub, README, command argument, atau chat. Tool `rp_sftp_source_sync` menaruh hasil mirror di `${RP_DEPLOY_ARTIFACT_DIR || path.resolve(process.cwd(), 'artifacts')}/source` (path absolut aktual dikembalikan sebagai `localSourceRoot`). Setelah sync, panggil `set_server_root` dengan nilai `localSourceRoot` itu; `SAMP_SERVER_ROOT` hanya diperlukan jika ingin root tersebut diatur otomatis saat proses start. Entry point hasil mirror adalah `gamemodes/arch.pwn`. Jalankan sync ulang setelah source di hosting berubah.

Deployment hanya berjalan setelah file lokal dan remote berhasil diverifikasi. Jika upload atau verifikasi gagal, file produksi tidak diganti. Setelah deployment sukses, restart server secara manual dari panel RP, lalu periksa log melalui `rp_sftp_log_tail`.

## Akses server SA-MP

MCP process harus memiliki akses filesystem ke folder server SA-MP. Jika hosting bot JS dan hosting server RP berada di container terpisah, diperlukan mount bersama atau jembatan file/API. RCON saja tidak memberi akses filesystem.

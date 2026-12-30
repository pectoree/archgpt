# Archantum MCP Bridge

Gateway HTTP untuk menjalankan fork lokal `samp-mcp` melalui Supergateway.

## Konfigurasi hosting

Wajib atur environment variable berikut pada panel hosting:

- `MCP_API_KEY`: token acak minimal 32 karakter untuk endpoint legacy `/mcp` yang memakai Bearer.
- `MCP_PATH_SECRET`: secret acak minimal 32 karakter (huruf, angka, `_` atau `-`) untuk endpoint konektor `/mcp/<secret>`; jangan bagikan URL lengkapnya.
- `PORT` atau `SERVER_PORT`: port yang disediakan hosting (umumnya otomatis).
- `SAMP_SERVER_ROOT`: path absolut folder server SA-MP (opsional; dapat diatur melalui tool `set_server_root`).
- `CHROMIUM_PATH`: path Chromium/Chrome sistem jika hosting sudah menyediakan browser sendiri (opsional).
- `GIT_COMMIT_SHA`: commit SHA yang disuntikkan deployment platform (opsional; jika kosong, startup mencetak hash SHA-256 gabungan `index.js` dan `samp/src/rp-sftp.ts`).
- `RP_SFTP_HOST` (default `node.viancloud.my.id`), `RP_SFTP_PORT` (default `2022`), `RP_SFTP_USERNAME` (atau nama lama `RP_SFTP_USER`), dan `RP_SFTP_PASSWORD`: koneksi SFTP RP.
- `RP_SFTP_HOST_FINGERPRINT` atau `RP_SFTP_KNOWN_HOSTS`: pin host key wajib. Untuk `RP_SFTP_KNOWN_HOSTS`, gunakan baris format OpenSSH `known_hosts` yang cocok dengan host dan port. Jangan gunakan fingerprint yang belum diverifikasi.
- `RP_SFTP_REMOTE_ROOT`: root SFTP server RP (default `/`; pada akun RP yang diaudit, root berisi `server.cfg` dan `gamemodes/`).
- `RP_DEPLOY_ARTIFACT_DIR`: folder lokal untuk staging `arch.amx` (default `./artifacts`).

Token tidak boleh ditulis di `index.js`, README, file konfigurasi publik, atau commit Git. Jika token lama pernah tersimpan di repo, rotasi token tersebut di panel hosting.

## Tunnel dengan alamat tetap (ngrok Free)

Untuk alamat HTTPS yang tidak berubah setelah restart, Bot dapat memakai dev domain otomatis dari ngrok. Akun Free memperoleh satu dev domain tetap (akhiran `ngrok-free.app` atau `ngrok-free.dev`) dan tidak perlu memiliki domain sendiri. Kuota Free tetap berlaku, termasuk batas transfer data dan request bulanan.

Atur environment variable berikut di panel hosting Bot:

- `TUNNEL_PROVIDER=ngrok`
- `NGROK_AUTHTOKEN`: authtoken dari dashboard ngrok. Simpan hanya di environment/secrets hosting; jangan masukkan ke source, GitHub repository variables, atau commit.
- `GITHUB_TOKEN` dan `GITHUB_REPO` tetap dipakai jika ingin Bot menyinkronkan origin endpoint ke GitHub Actions variable `MCP_ENDPOINT`.

Saat startup, Bot mengunduh agent ngrok resmi untuk arsitektur Linux hosting, menjalankan tunnel ke gateway lokal, membaca URL HTTPS dari output agent, lalu menyinkronkan origin ke `MCP_ENDPOINT`. Ngrok memakai dev domain yang sudah terikat ke akun sehingga host tetap sama setelah restart. URL konektor ChatGPT tetap menggunakan path rahasia: `https://<dev-domain-ngrok>/mcp/<MCP_PATH_SECRET>`.

Jangan menaruh authtoken atau URL konektor lengkap di README, log publik, maupun commit. Setelah URL konektor disetel satu kali pada pengaturan MCP ChatGPT, restart Bot tidak perlu mengubah hostname lagi.

Untuk kembali ke Cloudflare, hapus `TUNNEL_PROVIDER` atau set `TUNNEL_PROVIDER=cloudflare`. Untuk menonaktifkan tunnel, set `TUNNEL_PROVIDER=off`. Jika provider tidak diatur, Bot memilih ngrok ketika `NGROK_AUTHTOKEN` tersedia; selain itu perilaku lama Cloudflare tetap dipakai.

## Instalasi

1. Gunakan Node.js v21.7.3 (versi hosting yang diuji CI).
2. Jalankan `npm install` pada root aplikasi.
3. Pastikan main file adalah `index.js`.
4. Atur `MCP_API_KEY` melalui environment variables panel atau file `.env` di folder aplikasi. Minimal 32 karakter; jangan commit file `.env` dan jangan cetak nilainya ke log.
5. Restart aplikasi.

Folder `samp/dist` di-commit bersama source sebagai fallback. Karena panel menjalankan `node index.js` secara langsung, `index.js` mengompilasi ulang `samp/src` ke `samp/dist` memakai TypeScript sebelum gateway dinyalakan; mekanisme ini tidak bergantung pada `prestart` atau perintah Console manual. Startup memverifikasi artefak `index.js`, `client.js`, dan `query-config.js`, memastikan executable `node_modules/.bin/samp-mcp` mengarah ke `samp/dist/index.js` lokal, lalu mencetak versi, SHA-256 entrypoint, dan hash build. Jika compiler tidak tersedia atau hasil compile tidak lolos verifikasi, gateway gagal start alih-alih menjalankan artefak lama.

## Endpoint

- MCP connector (ChatGPT `No Authentication`): `/mcp/<MCP_PATH_SECRET>`. Secret acak pada path menjadi kredensial endpoint; tidak membutuhkan header `Authorization`.
- MCP legacy: `/mcp`, tetap membutuhkan `Authorization: Bearer <MCP_API_KEY>`.
- Health: `/health`.

Jangan gunakan `/mcp` polos pada konektor ChatGPT. Simpan URL `/mcp/<MCP_PATH_SECRET>` secara privat dan rotasi `MCP_PATH_SECRET` jika URL pernah dibagikan. `MCP_API_KEY` tetap wajib untuk kompatibilitas endpoint legacy dan tidak boleh ditaruh di URL.

## TextDraw

Folder `samp` berisi source fork `samp-mcp` (MIT) yang digunakan sebagai package lokal. Tool CRUD, import/export, dan editor preview bawaan tetap dipertahankan. Tool tambahan `textdraw_screenshot` mengembalikan PNG 640x480 sebagai MCP image beserta daftar bounding box; `overlay=true` menambahkan label ID dan outline pada gambar.

Screenshot menggunakan headless Chromium. Paket Chromium menambah ukuran instalasi; jika hosting menyediakan browser sendiri, atur `CHROMIUM_PATH`.

## Audit dan akses RP melalui SFTP

Bot MCP hanya melakukan inspeksi:
- `rp_github_source_sync`: mengambil source `.pwn` dan `.inc` dari repository GitHub pada satu commit yang dipin, memverifikasi Git blob SHA-1 dan ukuran file, lalu menerbitkan mirror lokal secara atomik. Default: `pectoree/archantum@main`.
- `rp_sftp_status`: koneksi, daftar root, mode aktif, dan checksum AMX produksi.
- `rp_sftp_log_tail`: membaca bagian akhir log server.
- `rp_sftp_source_sync` lama hanya relevan jika hosting memang menyimpan source Pawn; tool tersebut tidak dipakai dalam relay karena server produksi saat ini hanya menyediakan AMX.
- Tool file/TextDraw/TXD/model hanya dapat mengakses source mirror yang dibatasi atau preview lokal.

**Deployment produksi menggunakan SINGLE path:** GitHub Actions pada repository game setelah compile sukses dari `main`. Bot MCP tidak memiliki tool deploy AMX, tidak menjalankan RCON, dan tidak merestart server produksi. Jangan menambahkan jalur deploy kedua.

Source repository dapat diatur melalui `GITHUB_SOURCE_REPO` dan `GITHUB_SOURCE_REF`; keduanya default ke `pectoree/archantum` dan `main`. Repository publik tidak memerlukan token tambahan. Jika repository dibuat privat, sediakan `GITHUB_SOURCE_TOKEN` sebagai environment secret read-only.

SFTP memakai host-key pinning wajib. Gunakan `RP_SFTP_HOST_FINGERPRINT` atau `RP_SFTP_KNOWN_HOSTS` yang sudah diverifikasi melalui penyedia hosting. Jangan menerima fingerprint hanya karena muncul dari `ssh-keyscan`. Password SFTP disimpan sebagai secret di panel hosting Bot, bukan di GitHub atau command relay.

## Akses server SA-MP

MCP process harus memiliki akses filesystem ke folder server SA-MP. Jika hosting bot JS dan hosting server RP berada di container terpisah, diperlukan mount bersama atau jembatan file/API. RCON saja tidak memberi akses filesystem.


## TextDraw editor

Saat gateway berjalan, bridge menyiapkan editor TextDraw otomatis dari source mirror (default project `hud`). Setelah tunnel terhubung, console mencetak baris **TextDraw editor URL**. Buka URL lengkap itu di Chrome Android atau browser PC; alamat domain tunnel saja bukan halaman editor. Perubahan Save hanya masuk ke project JSON di `.samp-mcp/textdraws/`, bukan langsung ke source Pawn atau AMX.

Project dapat diubah melalui `TEXTDRAW_PROJECT` dan port preview lokal melalui `TEXTDRAW_PREVIEW_PORT`. Cloudflare Tunnel menggunakan HTTP/2 agar tidak bergantung pada koneksi QUIC/UDP 7844.

## SA-MP query endpoint

The MCP source mirror does not include `server.cfg`, so configure the live query target with `SAMP_QUERY_HOST` and `SAMP_QUERY_PORT`. The defaults for this deployment are `node.viancloud.my.id:7801`; an explicit `address` passed to the query tools overrides these values. Hostnames are resolved to IPv4 before the SA-MP query packet is assembled.

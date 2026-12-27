# Archantum MCP Bridge

Gateway HTTP untuk menjalankan fork lokal `samp-mcp` melalui Supergateway.

## Konfigurasi hosting

Wajib atur environment variable berikut pada panel hosting:

- `MCP_API_KEY`: token acak minimal 32 karakter.
- `PORT` atau `SERVER_PORT`: port yang disediakan hosting (umumnya otomatis).
- `SAMP_SERVER_ROOT`: path absolut folder server SA-MP (opsional; dapat diatur melalui tool `set_server_root`).
- `CHROMIUM_PATH`: path Chromium/Chrome sistem jika hosting sudah menyediakan browser sendiri (opsional).

Token tidak boleh ditulis di `index.js`, README, file konfigurasi publik, atau commit Git. Jika token lama pernah tersimpan di repo, rotasi token tersebut di panel hosting.

## Instalasi

1. Gunakan Node.js versi 22.18.0 atau lebih baru.
2. Jalankan `npm install` pada root aplikasi.
3. Pastikan main file adalah `index.js`.
4. Atur `MCP_API_KEY` melalui environment variables di panel hosting.
5. Restart aplikasi.

Saat start, root package membangun source lokal di folder `samp`, lalu menjalankan MCP server melalui Supergateway.

## Endpoint

- MCP: `/mcp`
- Health: `/health`

Autentikasi gateway menggunakan Bearer token atau header `X-API-Key`.

## TextDraw

Folder `samp` berisi source fork `samp-mcp` (MIT) yang digunakan sebagai package lokal. Tool CRUD, import/export, dan editor preview bawaan tetap dipertahankan. Tool tambahan `textdraw_screenshot` mengembalikan PNG 640x480 sebagai MCP image beserta daftar bounding box; `overlay=true` menambahkan label ID dan outline pada gambar.

Screenshot menggunakan headless Chromium. Paket Chromium menambah ukuran instalasi; jika hosting menyediakan browser sendiri, atur `CHROMIUM_PATH`.

## Akses server SA-MP

MCP process harus memiliki akses filesystem ke folder server SA-MP. Jika hosting bot JS dan hosting server RP berada di container terpisah, diperlukan mount bersama atau jembatan file/API. RCON saja tidak memberi akses filesystem.

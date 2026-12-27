# Archantum MCP Bridge

Gateway HTTP untuk menjalankan `samp-mcp` melalui Supergateway.

## Konfigurasi hosting

Wajib atur environment variable berikut pada panel hosting:

- `MCP_API_KEY`: token acak minimal 32 karakter.
- `PORT` atau `SERVER_PORT`: port yang disediakan hosting (umumnya otomatis).

Token tidak boleh ditulis di `index.js`, README, file konfigurasi publik, atau commit Git.

## Instalasi

1. Jalankan `npm install` pada root aplikasi.
2. Pastikan main file adalah `index.js`.
3. Pastikan Node.js versi 20 atau lebih baru.
4. Atur `MCP_API_KEY` melalui environment variables di panel hosting.
5. Restart aplikasi.

## Endpoint

- MCP: `/mcp`
- Health: `/health`

Autentikasi gateway menggunakan Bearer token atau header `X-API-Key`.

## Akses server SA-MP

Gateway dan proses `samp-mcp` harus memiliki akses filesystem ke folder server SA-MP. Jika hosting bot JS dan hosting server RP berada di container terpisah, diperlukan mount bersama atau jembatan file/API. RCON saja tidak memberi akses filesystem.

## Catatan

Folder arsip hosting perlu diekstrak dan diaudit sebelum mengubah implementasi internal `samp-mcp` atau menambahkan fitur TextDraw. Jangan menebak format project/data.

# Archantum MCP Start

Paket awal yang bersih untuk menjalankan `samp-mcp` sebagai MCP server melalui HTTP menggunakan Supergateway. Dependensi dipasang di hosting dari `package.json`.

## Isi

- `index.js` — entry point hosting; API key berada langsung di file ini.
- `package.json` — dependensi dipatok: `samp-mcp 1.0.13`, `supergateway 4.5.0`, `typescript 5.8.3`.
- `tsconfig.json` — konfigurasi JavaScript/ESM agar entry point juga bisa dibaca oleh launcher `ts-node` yang dipakai sebagian panel hosting.

## Upload

1. Backup dulu folder hosting bot JS yang lama.
2. Ekstrak seluruh isi ZIP ke root folder hosting bot JS, sehingga `index.js` dan `package.json` berada langsung di root.
3. Pastikan dependensi Node dipasang oleh proses install hosting (`npm install`). Jika panel memiliki tombol **Reinstall/Install**, gunakan hanya pada server bot JS setelah backup; jangan jalankan pada server RP.
4. Set **Main File** ke `index.js` bila opsi itu tersedia. Start script di `package.json` adalah `node index.js`.
5. Restart bot JS dan periksa console. Log sukses harus menyebut gateway aktif dan endpoint `/mcp`.

## Endpoint

- MCP: `https://DOMAIN-HOSTING-KAMU/mcp`
- Health: `https://DOMAIN-HOSTING-KAMU/health`

Endpoint MCP memakai autentikasi Bearer. Token baru dibuat dan disimpan pada konstanta `MCP_API_KEY` di bagian atas `index.js`. Untuk klien yang mendukung API key, gunakan skema Bearer atau header `X-API-Key` dengan nilai yang sama.

**Jangan** mengunggah `index.js` ke repository GitHub publik karena file ini berisi token.

## Catatan server root

Setelah MCP berhasil tersambung, jalankan tool `set_server_root` dan isi path yang benar-benar ada pada mesin/container tempat `samp-mcp` berjalan. Container bot JS tidak otomatis dapat membaca folder pada container hosting RP yang terpisah. Jika filesystem keduanya terisolasi, dibutuhkan mount bersama atau jembatan file/API dari hosting RP.

## Keterbatasan penting

- Paket ini menyiapkan proses `samp-mcp` dan gateway HTTP. Paket ini tidak mengubah konfigurasi startup yang dikunci oleh provider.
- Jika console masih berhenti di error internal `/usr/local/bin/ts-node ... readConfig ... fileExists` sebelum log `[Archantum MCP]`, proses gagal sebelum `index.js` berjalan. Itu harus diperbaiki oleh provider pada startup launcher; isi ZIP tidak bisa mengganti startup command yang dikunci.
- `samp-mcp` memerlukan akses filesystem ke folder proyek SA-MP untuk file/Pawn/TextDraw tools. RCON saja tidak memberikan akses langsung ke folder server.

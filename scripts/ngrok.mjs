import { chmod, mkdir, rm, stat, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";

const DOWNLOAD_BASE = "https://bin.equinox.io/c/bNyj1mQVY4c";

export function ngrokDownloadUrl(platform = process.platform, arch = os.arch()) {
  if (platform !== "linux") {
    throw new Error(`Arsitektur OS tidak didukung untuk ngrok bundle: ${platform}/${arch}`);
  }
  const assets = {
    x64: "amd64",
    arm64: "arm64",
    arm: "arm",
    ia32: "386",
  };
  const asset = assets[arch];
  if (!asset) throw new Error(`Arsitektur container tidak didukung ngrok: ${arch}`);
  return `${DOWNLOAD_BASE}/ngrok-v3-stable-linux-${asset}.tgz`;
}

export function ngrokTunnelArgs(port) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Port ngrok tidak valid.");
  }
  return [
    "http",
    "--log=stdout",
    "--log-format=json",
    `127.0.0.1:${port}`,
  ];
}

export function ngrokOriginFromOutput(value) {
  const text = String(value ?? "");
  const matches = text.match(/https:\/\/[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.ngrok-free\.(?:app|dev)(?=[:/\s\x22\x27\\,}]|$)/gi) || [];
  for (const match of matches) {
    try {
      const parsed = new URL(match);
      if (
        parsed.protocol === "https:" &&
        /\.ngrok-free\.(?:app|dev)$/i.test(parsed.hostname)
      ) return parsed.origin;
    } catch {}
  }
  return "";
}

async function extractArchive(archive, destination, spawnImpl) {
  await new Promise((resolve, reject) => {
    const child = spawnImpl("tar", ["-xzf", archive, "-C", destination], {
      stdio: "ignore",
    });
    child.once("error", reject);
    child.once("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Ekstraksi paket ngrok gagal (exit ${code ?? "unknown"}).`));
    });
  });
}

export async function ensureNgrokBinary({
  appDir,
  platform = process.platform,
  arch = os.arch(),
  fetchImpl = fetch,
  spawnImpl = spawn,
} = {}) {
  if (!appDir) throw new Error("Direktori aplikasi ngrok tidak ditentukan.");
  const cacheDir = path.join(appDir, ".cache");
  const binaryPath = path.join(cacheDir, "ngrok");
  const archivePath = path.join(cacheDir, "ngrok.tgz");

  try {
    const cached = await stat(binaryPath);
    if (cached.isFile() && cached.size >= 1024 * 1024) {
      await chmod(binaryPath, 0o700);
      return binaryPath;
    }
  } catch {}

  await mkdir(cacheDir, { recursive: true });
  await rm(archivePath, { force: true });
  console.log("[Archantum MCP] Mengunduh ngrok agent resmi untuk arsitektur container...");
  try {
    const response = await fetchImpl(ngrokDownloadUrl(platform, arch), {
      redirect: "follow",
      signal: AbortSignal.timeout(90000),
    });
    if (!response.ok) throw new Error(`Unduhan ngrok gagal (HTTP ${response.status}).`);
    const archive = Buffer.from(await response.arrayBuffer());
    if (archive.length < 1024 * 1024 || archive.length > 100 * 1024 * 1024) {
      throw new Error("Ukuran paket ngrok hasil unduhan tidak valid.");
    }
    await writeFile(archivePath, archive, { mode: 0o600 });
    await extractArchive(archivePath, cacheDir, spawnImpl);
    const binary = await stat(binaryPath);
    if (!binary.isFile() || binary.size < 1024 * 1024) {
      throw new Error("Binary ngrok tidak ditemukan atau tidak valid setelah ekstraksi.");
    }
    await chmod(binaryPath, 0o700);
    await rm(archivePath, { force: true });
    console.log("[Archantum MCP] ngrok agent siap.");
    return binaryPath;
  } catch (error) {
    await rm(archivePath, { force: true }).catch(() => {});
    await rm(binaryPath, { force: true }).catch(() => {});
    throw error;
  }
}

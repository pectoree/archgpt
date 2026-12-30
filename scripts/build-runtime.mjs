import { spawn } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

async function firstAccessible(paths) {
  for (const candidate of paths) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // Continue to the next supported installation layout.
    }
  }
  return "";
}

function appendOutput(current, chunk) {
  return (current + chunk.toString()).slice(-16000);
}

async function runCompiler(spawnImpl, compilerPath, tsconfigPath, appDir, timeoutMs) {
  return new Promise((resolve, reject) => {
    let child;
    let stdout = "";
    let stderr = "";
    let settled = false;

    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(result);
    };

    const timer = setTimeout(() => {
      try {
        child?.kill("SIGTERM");
      } catch {
        // The child may already have exited.
      }
      finish(new Error(`TypeScript build timed out after ${timeoutMs} ms.`));
    }, timeoutMs);

    try {
      child = spawnImpl(
        process.execPath,
        [compilerPath, "-p", tsconfigPath, "--pretty", "false", "--noCheck"],
        {
          cwd: appDir,
          env: process.env,
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
    } catch (error) {
      finish(error);
      return;
    }

    child.stdout?.on("data", (chunk) => {
      stdout = appendOutput(stdout, chunk);
    });
    child.stderr?.on("data", (chunk) => {
      stderr = appendOutput(stderr, chunk);
    });
    child.once("error", (error) => {
      finish(new Error(`Unable to start TypeScript compiler: ${error.message}`));
    });
    child.once("close", (code, signal) => {
      if (code === 0) {
        finish(null, { stdout, stderr });
        return;
      }
      const details = [stdout.trim(), stderr.trim()].filter(Boolean).join("\n");
      finish(new Error(
        `TypeScript build failed (exit ${code ?? "unknown"}${signal ? `, signal ${signal}` : ""}).${details ? `\n${details}` : ""}`,
      ));
    });
  });
}

export async function buildSampRuntime({
  appDir,
  spawnImpl = spawn,
  timeoutMs = 120000,
} = {}) {
  if (typeof appDir !== "string" || !path.isAbsolute(appDir)) {
    throw new TypeError("buildSampRuntime requires an absolute appDir.");
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000) {
    throw new RangeError("timeoutMs must be an integer of at least 1000 ms.");
  }

  const tsconfigPath = path.join(appDir, "samp", "tsconfig.json");
  await access(tsconfigPath);

  const compilerPath = await firstAccessible([
    path.join(appDir, "node_modules", "typescript", "bin", "tsc"),
    path.join(appDir, "samp", "node_modules", "typescript", "bin", "tsc"),
  ]);
  if (!compilerPath) {
    throw new Error(
      "TypeScript compiler tidak ditemukan. Pastikan dependency root atau samp sudah ter-install.",
    );
  }

  await runCompiler(spawnImpl, compilerPath, tsconfigPath, appDir, timeoutMs);

  const distDir = path.join(appDir, "samp", "dist");
  const requiredFiles = [
    "index.js",
    "client.js",
    "query-config.js",
  ];
  const contents = await Promise.all(
    requiredFiles.map((file) => readFile(path.join(distDir, file), "utf8")),
  );
  const [indexSource, clientSource, queryConfigSource] = contents;

  if (!indexSource.includes("resolveSampEndpoint")) {
    throw new Error("Build verification failed: dist/index.js belum memuat endpoint resolver.");
  }
  if (!clientSource.includes("lookup") || !clientSource.includes("remote.address")) {
    throw new Error("Build verification failed: dist/client.js belum memuat validasi UDP IPv4.");
  }
  if (!queryConfigSource.includes("DEFAULT_SAMP_QUERY_HOST")) {
    throw new Error("Build verification failed: dist/query-config.js tidak sesuai source terbaru.");
  }

  return {
    compilerPath,
    files: requiredFiles.map((file) => path.join(distDir, file)),
    verified: true,
  };
}

const API_BASE = "https://api.github.com";

export function tunnelOrigin(value) {
  const parsed = new URL(value);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("URL tunnel harus HTTP(S).");
  }
  return parsed.origin;
}

export function createGitHubVariableUpdater({
  token,
  repository,
  fetchImpl = fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  logger = console,
  maxAttempts = 3,
} = {}) {
  const apiToken = String(token || "").trim();
  const repo = String(repository || "").trim();
  let lastSuccessfulOrigin = null;

  if (!apiToken || !repo) {
    logger.info("[Archantum MCP] GitHub MCP_ENDPOINT sync nonaktif (GITHUB_TOKEN/GITHUB_REPO kosong).");
    return async () => ({ status: "disabled" });
  }

  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    logger.info("[Archantum MCP] GitHub MCP_ENDPOINT sync nonaktif (GITHUB_REPO tidak valid).");
    return async () => ({ status: "disabled" });
  }

  const endpoint = `${API_BASE}/repos/${repo}/actions/variables/MCP_ENDPOINT`;
  const collection = `${API_BASE}/repos/${repo}/actions/variables`;
  const headers = {
    Authorization: `Bearer ${apiToken}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json",
  };

  return async (url) => {
    let origin;
    try {
      origin = tunnelOrigin(url);
    } catch {
      logger.error("[Archantum MCP] GitHub MCP_ENDPOINT sync gagal (URL tunnel tidak valid).");
      return { status: "error", reason: "invalid-url" };
    }

    if (origin === lastSuccessfulOrigin) return { status: "unchanged", origin };

    let lastStatus = "network";
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        const payload = JSON.stringify({ name: "MCP_ENDPOINT", value: origin });
        let response = await fetchImpl(endpoint, { method: "PATCH", headers, body: payload });
        if (response.status === 404) {
          response = await fetchImpl(collection, {
            method: "POST",
            headers,
            body: JSON.stringify({ name: "MCP_ENDPOINT", value: origin }),
          });
        }

        if (response.ok) {
          lastSuccessfulOrigin = origin;
          logger.info(`[Archantum MCP] GitHub MCP_ENDPOINT sync berhasil: ${origin}`);
          return { status: "success", origin };
        }
        lastStatus = String(response.status);
      } catch {
        // Never expose fetch exceptions: runtimes may include request headers or URLs.
        lastStatus = "network";
      }

      if (attempt + 1 < maxAttempts) await sleep(250 * (2 ** attempt));
    }

    logger.error(`[Archantum MCP] GitHub MCP_ENDPOINT sync gagal: ${origin} (status ${lastStatus}).`);
    return { status: "error", origin, reason: lastStatus };
  };
}

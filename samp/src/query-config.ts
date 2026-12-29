export interface SampEndpointOptions {
  address?: string;
  hostOverride?: string;
  portOverride?: number;
  detectedHost?: string;
  detectedPort?: number;
  envHost?: string;
  envPort?: string;
}

export interface SampEndpoint {
  host: string;
  port: number;
}

export const DEFAULT_SAMP_QUERY_HOST = "node.viancloud.my.id";
export const DEFAULT_SAMP_QUERY_PORT = 7801;

function validPort(value: number, source: string): number {
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error(`SAMP query port from ${source} must be an integer between 1 and 65535.`);
  }
  return value;
}

function parseAddress(address: string): { host: string; port?: number } {
  const value = address.trim();
  if (!value) throw new Error("SAMP query address cannot be empty.");

  if (value.startsWith("[")) {
    throw new Error("IPv6 query addresses are not supported by the current SA-MP UDP client.");
  }

  const colon = value.lastIndexOf(":");
  if (colon < 0) return { host: value };
  if (value.indexOf(":") !== colon) {
    throw new Error("Use an IPv4 address or hostname in host:port format.");
  }

  const host = value.slice(0, colon).trim();
  const rawPort = value.slice(colon + 1).trim();
  if (!host || !rawPort) throw new Error("SAMP query address must use host:port format.");
  const port = Number(rawPort);
  return { host, port: validPort(port, "address") };
}

export function resolveSampEndpoint(options: SampEndpointOptions = {}): SampEndpoint {
  const address = options.address ? parseAddress(options.address) : undefined;
  const envPort = options.envPort?.trim()
    ? validPort(Number(options.envPort), "SAMP_QUERY_PORT")
    : undefined;
  const portOverride = options.portOverride === undefined
    ? undefined
    : validPort(options.portOverride, "explicit override");
  const detectedPort = options.detectedPort === undefined
    ? undefined
    : validPort(options.detectedPort, "server.cfg");

  const host = address?.host
    || options.hostOverride?.trim()
    || options.envHost?.trim()
    || options.detectedHost?.trim()
    || DEFAULT_SAMP_QUERY_HOST;
  const port = address?.port
    || portOverride
    || envPort
    || detectedPort
    || DEFAULT_SAMP_QUERY_PORT;

  if (!host) throw new Error("SAMP query host cannot be empty.");
  return { host, port };
}

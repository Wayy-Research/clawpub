/**
 * Generic ClawHub-compatible registry publisher.
 *
 * For any registry that exposes /.well-known/clawhub.json, this publisher
 * discovers the API endpoint and uses the same publish protocol as ClawHub.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Hub, PublishResult, ReserveResult, StatusResult, HubConfig } from "./types.js";
import type { SkillMeta } from "../utils/skill.js";
import { log } from "../utils/logger.js";

export interface RegistryConfig extends HubConfig {
  url: string;
  authToken?: string;
  /** Environment variable name that holds the auth token */
  authTokenEnv?: string;
}

interface DiscoveryDoc {
  publishEndpoint?: string;
  statusEndpoint?: string;
  version?: string;
}

async function discover(registryUrl: string): Promise<DiscoveryDoc> {
  const wellKnownUrl = `${registryUrl.replace(/\/$/, "")}/.well-known/clawhub.json`;

  log.dim(`Discovering registry at ${wellKnownUrl}`);

  const res = await fetch(wellKnownUrl, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    throw new Error(
      `Registry discovery failed: ${res.status} ${res.statusText} at ${wellKnownUrl}`
    );
  }

  return (await res.json()) as DiscoveryDoc;
}

function getAuthToken(config: RegistryConfig): string | undefined {
  if (config.authToken) return config.authToken;
  if (config.authTokenEnv) return process.env[config.authTokenEnv];
  return undefined;
}

export class RegistryPublisher implements Hub {
  readonly name: string;
  private config: RegistryConfig;

  constructor(name: string, config: RegistryConfig) {
    this.name = name;
    this.config = config;
  }

  async publish(skillDir: string, meta: SkillMeta): Promise<PublishResult> {
    const doc = await discover(this.config.url);
    const token = getAuthToken(this.config);

    if (!token) {
      return {
        hub: this.name,
        success: false,
        message:
          "No auth token configured. Set authToken or authTokenEnv in config.",
      };
    }

    const publishUrl = doc.publishEndpoint
      ? `${this.config.url}${doc.publishEndpoint}`
      : `${this.config.url}/api/v1/skills/publish`;

    // Build multipart form with skill files
    const formData = new FormData();
    formData.append("slug", meta.slug);
    formData.append("version", meta.version);
    formData.append("name", meta.name);

    if (meta.description) {
      formData.append("description", meta.description);
    }

    // Read and attach skill files
    const { readdirSync } = await import("node:fs");
    const files = readdirSync(skillDir).filter(
      (f) => f.endsWith(".md") || f.endsWith(".json") || f.endsWith(".yaml")
    );

    for (const fileName of files) {
      const filePath = join(skillDir, fileName);
      const content = readFileSync(filePath);
      const blob = new Blob([content]);
      formData.append("files", blob, fileName);
    }

    log.step(`Publishing to ${publishUrl}`);

    const res = await fetch(publishUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
      signal: AbortSignal.timeout(30_000),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      if (body.includes("already exists") || body.includes("already published")) {
        return {
          hub: this.name,
          success: true,
          message: `v${meta.version} already published`,
          alreadyPublished: true,
        };
      }

      return {
        hub: this.name,
        success: false,
        message: `Publish failed: ${res.status} ${res.statusText} — ${body}`,
      };
    }

    const result = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return {
      hub: this.name,
      success: true,
      message: `Published v${meta.version}`,
      url: (result.url as string) ?? `${this.config.url}/skills/${meta.slug}`,
    };
  }

  async reserve(name: string): Promise<ReserveResult> {
    const token = getAuthToken(this.config);
    if (!token) {
      return {
        hub: this.name,
        name,
        success: false,
        message: "No auth token configured",
      };
    }

    const reserveUrl = `${this.config.url}/api/v1/skills/reserve`;

    try {
      const res = await fetch(reserveUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name }),
        signal: AbortSignal.timeout(10_000),
      });

      if (!res.ok) {
        const body = await res.text().catch(() => "");
        return {
          hub: this.name,
          name,
          success: false,
          message: `Reserve failed: ${res.status} — ${body}`,
        };
      }

      return {
        hub: this.name,
        name,
        success: true,
        message: "Reserved",
      };
    } catch (err: unknown) {
      return {
        hub: this.name,
        name,
        success: false,
        message: `Reserve failed: ${(err as Error).message}`,
      };
    }
  }

  async status(meta: SkillMeta): Promise<StatusResult> {
    try {
      const doc = await discover(this.config.url);
      const statusUrl = doc.statusEndpoint
        ? `${this.config.url}${doc.statusEndpoint}/${meta.slug}`
        : `${this.config.url}/api/v1/skills/${meta.slug}`;

      const res = await fetch(statusUrl, {
        signal: AbortSignal.timeout(10_000),
      });

      if (res.ok) {
        const data = (await res.json()) as Record<string, unknown>;
        return {
          hub: this.name,
          published: true,
          version: data.version as string | undefined,
          url: `${this.config.url}/skills/${meta.slug}`,
          message: "Published",
        };
      }

      return {
        hub: this.name,
        published: false,
        message: `Not published (${res.status})`,
      };
    } catch {
      return {
        hub: this.name,
        published: false,
        message: "Registry unreachable",
      };
    }
  }
}

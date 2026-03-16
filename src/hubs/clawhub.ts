/**
 * ClawHub publisher — wraps the `clawhub` CLI.
 *
 * Uses `clawhub publish` under the hood. Supports custom registry
 * via CLAWHUB_SITE env var or config.
 */

import { execSync, type ExecSyncOptionsWithStringEncoding } from "node:child_process";
import type { Hub, PublishResult, ReserveResult, StatusResult, HubConfig } from "./types.js";
import type { SkillMeta } from "../utils/skill.js";
import { log } from "../utils/logger.js";

export interface ClawHubConfig extends HubConfig {
  registry?: string;
  tags?: string[];
}

const EXEC_OPTS: ExecSyncOptionsWithStringEncoding = {
  encoding: "utf-8",
  timeout: 60_000,
  stdio: ["pipe", "pipe", "pipe"],
};

function exec(cmd: string): { stdout: string; success: boolean } {
  try {
    const stdout = execSync(cmd, EXEC_OPTS);
    return { stdout, success: true };
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string; message?: string };
    return {
      stdout: e.stdout ?? e.stderr ?? e.message ?? "Unknown error",
      success: false,
    };
  }
}

function ensureClawHubCli(): void {
  const { success } = exec("clawhub --version");
  if (!success) {
    throw new Error(
      "clawhub CLI not found. Install it: npm install -g clawhub"
    );
  }
}

export class ClawHubPublisher implements Hub {
  readonly name = "ClawHub";
  private config: ClawHubConfig;

  constructor(config: ClawHubConfig) {
    this.config = config;
  }

  async publish(skillDir: string, meta: SkillMeta): Promise<PublishResult> {
    ensureClawHubCli();

    // Check if already published
    const existing = await this.status(meta);
    if (existing.published && existing.version === meta.version) {
      return {
        hub: this.name,
        success: true,
        message: `v${meta.version} already published`,
        url: existing.url,
        alreadyPublished: true,
      };
    }

    // Build the publish command
    const parts = ["clawhub", "publish", `"${skillDir}"`];
    parts.push("--slug", meta.slug);
    parts.push("--version", meta.version);

    if (this.config.tags && this.config.tags.length > 0) {
      parts.push("--tags", this.config.tags.join(","));
    }

    parts.push("--no-input");

    // Set registry env if custom
    const env: Record<string, string> = {};
    if (this.config.registry) {
      env.CLAWHUB_SITE = this.config.registry;
    }

    const cmd = parts.join(" ");
    log.step(`Running: ${cmd}`);

    const envPrefix = Object.entries(env)
      .map(([k, v]) => `${k}="${v}"`)
      .join(" ");
    const fullCmd = envPrefix ? `${envPrefix} ${cmd}` : cmd;

    const { stdout, success } = exec(fullCmd);

    if (!success) {
      // Check for "already exists" style errors
      if (
        stdout.includes("already exists") ||
        stdout.includes("already published")
      ) {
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
        message: `Publish failed: ${stdout.trim()}`,
      };
    }

    const registry = this.config.registry ?? "https://clawhub.ai";
    return {
      hub: this.name,
      success: true,
      message: `Published v${meta.version}`,
      url: `${registry}/skills/${meta.slug}`,
    };
  }

  async reserve(name: string): Promise<ReserveResult> {
    ensureClawHubCli();

    // Create a minimal placeholder skill to reserve the name
    const { mkdtempSync, writeFileSync, rmSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");

    const tmpDir = mkdtempSync(join(tmpdir(), "clawpub-reserve-"));
    const skillMd = `---
name: ${name}
slug: ${name}
version: 0.0.1
description: Reserved by clawpub
---

# ${name}

This name has been reserved.
`;

    try {
      writeFileSync(join(tmpDir, "skill.md"), skillMd);

      const envPrefix = this.config.registry
        ? `CLAWHUB_SITE="${this.config.registry}" `
        : "";
      const cmd = `${envPrefix}clawhub publish "${tmpDir}" --slug ${name} --version 0.0.1 --no-input`;

      log.step(`Reserving: ${name}`);
      const { stdout, success } = exec(cmd);

      if (
        !success &&
        (stdout.includes("already exists") ||
          stdout.includes("already published") ||
          stdout.includes("already taken"))
      ) {
        return {
          hub: this.name,
          name,
          success: false,
          message: "Name already taken",
          alreadyOwned: false,
        };
      }

      return {
        hub: this.name,
        name,
        success,
        message: success ? "Reserved" : `Failed: ${stdout.trim()}`,
      };
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  async status(meta: SkillMeta): Promise<StatusResult> {
    // Try to check if the skill exists via clawhub CLI or HTTP
    const registry = this.config.registry ?? "https://clawhub.ai";
    const url = `${registry}/skills/${meta.slug}`;

    // Use clawhub info if available, otherwise try HTTP
    const { stdout, success } = exec(`clawhub info ${meta.slug} 2>/dev/null`);

    if (success && stdout.includes(meta.slug)) {
      // Try to parse version from output
      const versionMatch = stdout.match(/version[:\s]+(\S+)/i);
      return {
        hub: this.name,
        published: true,
        version: versionMatch?.[1],
        url,
        message: "Published",
      };
    }

    return {
      hub: this.name,
      published: false,
      url,
      message: "Not published",
    };
  }
}

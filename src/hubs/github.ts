/**
 * GitHub Releases publisher — wraps the `gh` CLI.
 *
 * Publishes skill files as release assets on a GitHub repository.
 */

import { execSync, type ExecSyncOptionsWithStringEncoding } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { Hub, PublishResult, ReserveResult, StatusResult, HubConfig } from "./types.js";
import type { SkillMeta } from "../utils/skill.js";
import { log } from "../utils/logger.js";

export interface GitHubConfig extends HubConfig {
  owner: string;
  repo: string;
  tagPrefix?: string;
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

function ensureGhCli(): void {
  const { success } = exec("gh --version");
  if (!success) {
    throw new Error("gh CLI not found. Install it: https://cli.github.com/");
  }
}

export class GitHubPublisher implements Hub {
  readonly name = "GitHub Releases";
  private config: GitHubConfig;

  constructor(config: GitHubConfig) {
    this.config = config;
  }

  private get repoSlug(): string {
    return `${this.config.owner}/${this.config.repo}`;
  }

  private tagFor(version: string): string {
    const prefix = this.config.tagPrefix ?? "skill-v";
    return `${prefix}${version}`;
  }

  async publish(skillDir: string, meta: SkillMeta): Promise<PublishResult> {
    ensureGhCli();

    const tag = this.tagFor(meta.version);
    const repoSlug = this.repoSlug;

    // Check if release already exists
    const existing = await this.status(meta);
    if (existing.published) {
      return {
        hub: this.name,
        success: true,
        message: `Release ${tag} already exists`,
        url: existing.url,
        alreadyPublished: true,
      };
    }

    // Collect files to upload
    const files = readdirSync(skillDir).filter(
      (f) =>
        f.endsWith(".md") ||
        f.endsWith(".json") ||
        f.endsWith(".yaml") ||
        f.endsWith(".yml")
    );

    if (files.length === 0) {
      return {
        hub: this.name,
        success: false,
        message: `No publishable files found in ${skillDir}`,
      };
    }

    const assetPaths = files.map((f) => `"${join(skillDir, f)}"`).join(" ");

    // Create release with assets
    const title = `${meta.name} v${meta.version}`;
    const notes = meta.description ?? `Skill release ${meta.version}`;

    const cmd =
      `gh release create "${tag}" ${assetPaths}` +
      ` --repo "${repoSlug}"` +
      ` --title "${title}"` +
      ` --notes "${notes}"`;

    log.step(`Running: gh release create ${tag}`);

    const { stdout, success } = exec(cmd);

    if (!success) {
      return {
        hub: this.name,
        success: false,
        message: `Release creation failed: ${stdout.trim()}`,
      };
    }

    const url = `https://github.com/${repoSlug}/releases/tag/${tag}`;
    return {
      hub: this.name,
      success: true,
      message: `Published ${tag} with ${files.length} asset(s)`,
      url,
    };
  }

  async reserve(_name: string): Promise<ReserveResult> {
    // GitHub releases don't support name reservation
    return {
      hub: this.name,
      name: _name,
      success: false,
      message: "GitHub Releases does not support name reservation",
    };
  }

  async status(meta: SkillMeta): Promise<StatusResult> {
    ensureGhCli();

    const tag = this.tagFor(meta.version);
    const repoSlug = this.repoSlug;
    const url = `https://github.com/${repoSlug}/releases/tag/${tag}`;

    const cmd = `gh release view "${tag}" --repo "${repoSlug}" 2>/dev/null`;
    const { success } = exec(cmd);

    if (success) {
      return {
        hub: this.name,
        published: true,
        version: meta.version,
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

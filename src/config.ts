/**
 * Load and validate clawpub.json configuration.
 */

import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import type { Hub } from "./hubs/types.js";
import { ClawHubPublisher, type ClawHubConfig } from "./hubs/clawhub.js";
import { GitHubPublisher, type GitHubConfig } from "./hubs/github.js";
import { RegistryPublisher, type RegistryConfig } from "./hubs/registry.js";

export interface VariantConfig {
  name: string;
  slug: string;
  configPath: string;
}

export interface ClawpubConfig {
  skill: {
    name: string;
    source: string;
    slug: string;
  };
  hubs: Record<string, Record<string, unknown>>;
  variants?: VariantConfig[];
  reserve?: {
    names: string[];
  };
}

const CONFIG_FILENAME = "clawpub.json";

/**
 * Find and load clawpub.json from the current directory or ancestors.
 */
export function loadConfig(configPath?: string): ClawpubConfig {
  const filePath = configPath ?? findConfig();

  if (!existsSync(filePath)) {
    throw new Error(
      `Config not found: ${filePath}\n` +
        `Create a clawpub.json in your project root. See: clawpub --help`
    );
  }

  const raw = JSON.parse(readFileSync(filePath, "utf-8")) as ClawpubConfig;
  validate(raw);

  // Resolve source path relative to config file location
  const configDir = resolve(filePath, "..");
  raw.skill.source = resolve(configDir, raw.skill.source);

  // Resolve variant config paths
  if (raw.variants) {
    for (const v of raw.variants) {
      v.configPath = resolve(configDir, v.configPath);
    }
  }

  return raw;
}

function findConfig(): string {
  let dir = process.cwd();
  while (true) {
    const candidate = resolve(dir, CONFIG_FILENAME);
    if (existsSync(candidate)) return candidate;

    const parent = resolve(dir, "..");
    if (parent === dir) break;
    dir = parent;
  }

  return resolve(process.cwd(), CONFIG_FILENAME);
}

function validate(config: ClawpubConfig): void {
  if (!config.skill) {
    throw new Error("clawpub.json: missing 'skill' section");
  }
  if (!config.skill.name) {
    throw new Error("clawpub.json: missing 'skill.name'");
  }
  if (!config.skill.source) {
    throw new Error("clawpub.json: missing 'skill.source'");
  }
  if (!config.skill.slug) {
    throw new Error("clawpub.json: missing 'skill.slug'");
  }
  if (!config.hubs || Object.keys(config.hubs).length === 0) {
    throw new Error("clawpub.json: at least one hub must be configured");
  }
}

/**
 * Build Hub instances from the config.
 * Only returns enabled hubs.
 */
export function buildHubs(config: ClawpubConfig): Hub[] {
  const hubs: Hub[] = [];

  for (const [key, hubConfig] of Object.entries(config.hubs)) {
    if (hubConfig.enabled === false) continue;

    switch (key) {
      case "clawhub":
        hubs.push(new ClawHubPublisher(hubConfig as unknown as ClawHubConfig));
        break;

      case "github":
        if (!hubConfig.owner || !hubConfig.repo) {
          throw new Error(
            "clawpub.json: github hub requires 'owner' and 'repo'"
          );
        }
        hubs.push(new GitHubPublisher(hubConfig as unknown as GitHubConfig));
        break;

      default:
        // Treat as generic ClawHub-compatible registry
        if (!hubConfig.url) {
          throw new Error(
            `clawpub.json: registry hub '${key}' requires 'url'`
          );
        }
        hubs.push(
          new RegistryPublisher(key, hubConfig as unknown as RegistryConfig)
        );
        break;
    }
  }

  return hubs;
}

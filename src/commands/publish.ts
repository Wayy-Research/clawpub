/**
 * Publish command — push a skill to one or all configured hubs.
 */

import { existsSync } from "node:fs";
import { loadConfig, buildHubs } from "../config.js";
import { loadSkillMeta } from "../utils/skill.js";
import { log } from "../utils/logger.js";
import type { Hub, PublishResult } from "../hubs/types.js";

interface PublishOptions {
  hub?: string;
  variants?: boolean;
  config?: string;
}

export async function publishCommand(options: PublishOptions): Promise<void> {
  const config = loadConfig(options.config);
  const allHubs = buildHubs(config);

  if (allHubs.length === 0) {
    log.error("No enabled hubs found in clawpub.json");
    process.exit(1);
  }

  // Filter to specific hub if requested
  const hubs = options.hub
    ? allHubs.filter(
        (h) => h.name.toLowerCase() === options.hub!.toLowerCase()
      )
    : allHubs;

  if (hubs.length === 0) {
    log.error(
      `Hub '${options.hub}' not found. Available: ${allHubs.map((h) => h.name).join(", ")}`
    );
    process.exit(1);
  }

  // Publish main skill
  log.header("Publishing main skill");

  if (!existsSync(config.skill.source)) {
    log.error(`Skill source not found: ${config.skill.source}`);
    process.exit(1);
  }

  const meta = loadSkillMeta(config.skill.source);
  // Override slug from config
  meta.slug = config.skill.slug;

  log.table([
    ["Name", meta.name],
    ["Slug", meta.slug],
    ["Version", meta.version],
    ["Source", config.skill.source],
  ]);
  console.log();

  const results = await publishToHubs(hubs, config.skill.source, meta);
  printResults(results);

  // Publish variants if requested
  if (options.variants && config.variants && config.variants.length > 0) {
    log.header("Publishing variants");

    for (const variant of config.variants) {
      log.step(`Variant: ${variant.name} (${variant.slug})`);

      // Build variant first
      const { buildVariant } = await import("./build.js");
      const variantDir = await buildVariant(config, variant);

      if (!variantDir) {
        log.error(`Failed to build variant: ${variant.name}`);
        continue;
      }

      const variantMeta = loadSkillMeta(variantDir);
      variantMeta.slug = variant.slug;

      const variantResults = await publishToHubs(hubs, variantDir, variantMeta);
      printResults(variantResults);
    }
  }

  // Exit with error if any publish failed
  const anyFailed = results.some((r) => !r.success);
  if (anyFailed) {
    process.exit(1);
  }
}

async function publishToHubs(
  hubs: Hub[],
  skillDir: string,
  meta: ReturnType<typeof loadSkillMeta>
): Promise<PublishResult[]> {
  const results: PublishResult[] = [];

  for (const hub of hubs) {
    log.step(`Publishing to ${hub.name}...`);
    try {
      const result = await hub.publish(skillDir, meta);
      results.push(result);
    } catch (err: unknown) {
      results.push({
        hub: hub.name,
        success: false,
        message: `Error: ${(err as Error).message}`,
      });
    }
  }

  return results;
}

function printResults(results: PublishResult[]): void {
  console.log();
  for (const r of results) {
    if (r.success) {
      if (r.alreadyPublished) {
        log.warn(`${r.hub}: ${r.message}`);
      } else {
        log.success(`${r.hub}: ${r.message}`);
      }
      if (r.url) {
        log.dim(r.url);
      }
    } else {
      log.error(`${r.hub}: ${r.message}`);
    }
  }
  console.log();
}

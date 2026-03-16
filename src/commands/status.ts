/**
 * Status command — check publish status across all configured hubs.
 */

import { loadConfig, buildHubs } from "../config.js";
import { loadSkillMeta } from "../utils/skill.js";
import { log } from "../utils/logger.js";

interface StatusOptions {
  config?: string;
}

export async function statusCommand(options: StatusOptions): Promise<void> {
  const config = loadConfig(options.config);
  const hubs = buildHubs(config);

  log.header(`Status: ${config.skill.name}`);

  let meta;
  try {
    meta = loadSkillMeta(config.skill.source);
    meta.slug = config.skill.slug;

    log.table([
      ["Name", meta.name],
      ["Slug", meta.slug],
      ["Version", meta.version],
    ]);
  } catch {
    log.warn("Could not load skill metadata from source directory");
    meta = {
      name: config.skill.name,
      slug: config.skill.slug,
      version: "unknown",
    };
  }

  console.log();

  for (const hub of hubs) {
    try {
      const result = await hub.status(meta);
      if (result.published) {
        log.success(
          `${hub.name}: published (v${result.version ?? "?"})`
        );
        if (result.url) {
          log.dim(result.url);
        }
      } else {
        log.warn(`${hub.name}: ${result.message}`);
      }
    } catch (err: unknown) {
      log.error(`${hub.name}: Error - ${(err as Error).message}`);
    }
  }

  // Show variant status
  if (config.variants && config.variants.length > 0) {
    console.log();
    log.header("Variants");

    for (const variant of config.variants) {
      const variantMeta = {
        name: variant.name,
        slug: variant.slug,
        version: meta.version,
      };

      const statuses: string[] = [];
      for (const hub of hubs) {
        try {
          const result = await hub.status(variantMeta);
          statuses.push(
            result.published
              ? `${hub.name}: published`
              : `${hub.name}: not published`
          );
        } catch {
          statuses.push(`${hub.name}: error`);
        }
      }

      log.step(`${variant.name} (${variant.slug})`);
      for (const s of statuses) {
        log.dim(s);
      }
    }
  }
}

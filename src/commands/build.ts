/**
 * Build command — build skill variants without publishing.
 *
 * Replicates the CreditClaw build-variants.ts pattern in a generic way:
 * 1. Read variant config
 * 2. Copy source files
 * 3. Apply overrides (frontmatter patches, URL rewrites, title replacement)
 * 4. Output to dist/<variant-name>/
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  copyFileSync,
  statSync,
  rmSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { loadConfig, type ClawpubConfig, type VariantConfig } from "../config.js";
import { log } from "../utils/logger.js";

interface BuildOptions {
  config?: string;
  clean?: boolean;
}

interface VariantOverrides {
  name?: string;
  slug?: string;
  title?: string;
  description?: string;
  frontmatter?: Record<string, string>;
  urlRewrites?: Array<{ from: string; to: string }>;
  fileOverrides?: Record<string, string>;
}

/**
 * Build all variants.
 */
export async function buildCommand(options: BuildOptions): Promise<void> {
  const config = loadConfig(options.config);

  if (!config.variants || config.variants.length === 0) {
    log.warn("No variants configured in clawpub.json");
    return;
  }

  const distDir = resolve(process.cwd(), "dist");

  if (options.clean && existsSync(distDir)) {
    log.step("Cleaning dist/");
    rmSync(distDir, { recursive: true, force: true });
  }

  mkdirSync(distDir, { recursive: true });

  log.header("Building variants");
  log.info(`Source: ${config.skill.source}`);
  log.info(`Variants: ${config.variants.length}`);
  console.log();

  let successCount = 0;

  for (const variant of config.variants) {
    const outDir = await buildVariant(config, variant, distDir);
    if (outDir) {
      log.success(`${variant.name} -> ${outDir}`);
      successCount++;
    } else {
      log.error(`${variant.name} failed to build`);
    }
  }

  console.log();
  log.info(`Built ${successCount}/${config.variants.length} variants`);
}

/**
 * Build a single variant. Returns the output directory path, or null on failure.
 */
export async function buildVariant(
  config: ClawpubConfig,
  variant: VariantConfig,
  distDir?: string
): Promise<string | null> {
  const outDir = distDir
    ? join(distDir, variant.name)
    : join(resolve(process.cwd(), "dist"), variant.name);

  try {
    // Load variant overrides
    let overrides: VariantOverrides = {};
    if (existsSync(variant.configPath)) {
      overrides = JSON.parse(
        readFileSync(variant.configPath, "utf-8")
      ) as VariantOverrides;
    } else {
      log.warn(`Variant config not found: ${variant.configPath}`);
    }

    // Create output directory
    mkdirSync(outDir, { recursive: true });

    // Copy all source files
    const sourceDir = config.skill.source;
    if (!existsSync(sourceDir)) {
      log.error(`Source directory not found: ${sourceDir}`);
      return null;
    }

    const files = readdirSync(sourceDir);
    for (const file of files) {
      const srcPath = join(sourceDir, file);

      // Skip directories (e.g. assets/)
      if (statSync(srcPath).isDirectory()) continue;

      const destPath = join(outDir, file);

      // Check if there's a file override for this file
      if (overrides.fileOverrides && overrides.fileOverrides[file]) {
        const overridePath = resolve(
          variant.configPath,
          "..",
          overrides.fileOverrides[file]
        );
        if (existsSync(overridePath)) {
          copyFileSync(overridePath, destPath);
          continue;
        }
      }

      copyFileSync(srcPath, destPath);
    }

    // Apply transformations to SKILL.md (or skill.md) if it exists
    const skillMdPath = existsSync(join(outDir, "SKILL.md"))
      ? join(outDir, "SKILL.md")
      : join(outDir, "skill.md");
    if (existsSync(skillMdPath)) {
      let content = readFileSync(skillMdPath, "utf-8");

      // Patch frontmatter
      content = patchFrontmatter(content, {
        name: overrides.name ?? variant.name,
        slug: overrides.slug ?? variant.slug,
        ...overrides.frontmatter,
      });

      // Replace title
      if (overrides.title) {
        content = content.replace(
          /^# .+$/m,
          `# ${overrides.title}`
        );
      }

      // Apply URL rewrites
      if (overrides.urlRewrites) {
        for (const rewrite of overrides.urlRewrites) {
          content = content.replaceAll(rewrite.from, rewrite.to);
        }
      }

      writeFileSync(skillMdPath, content);
    }

    // Apply transformations to skill.json if it exists
    const skillJsonPath = join(outDir, "skill.json");
    if (existsSync(skillJsonPath)) {
      const skillJson = JSON.parse(
        readFileSync(skillJsonPath, "utf-8")
      ) as Record<string, unknown>;

      skillJson.name = overrides.name ?? variant.name;
      skillJson.slug = overrides.slug ?? variant.slug;
      if (overrides.title) skillJson.title = overrides.title;
      if (overrides.description) skillJson.description = overrides.description;

      writeFileSync(skillJsonPath, JSON.stringify(skillJson, null, 2) + "\n");
    }

    return outDir;
  } catch (err: unknown) {
    log.error(`Failed to build variant ${variant.name}: ${(err as Error).message}`);
    return null;
  }
}

/**
 * Patch frontmatter fields in a Markdown file.
 * Adds fields if they don't exist, updates them if they do.
 */
function patchFrontmatter(
  content: string,
  patches: Record<string, string>
): string {
  const match = content.match(/^---\n([\s\S]*?)\n---/);
  if (!match) {
    // No frontmatter — create it
    const fm = Object.entries(patches)
      .map(([k, v]) => `${k}: ${v}`)
      .join("\n");
    return `---\n${fm}\n---\n\n${content}`;
  }

  let frontmatter = match[1];

  for (const [key, value] of Object.entries(patches)) {
    const regex = new RegExp(`^${key}:.*$`, "m");
    if (regex.test(frontmatter)) {
      frontmatter = frontmatter.replace(regex, `${key}: ${value}`);
    } else {
      frontmatter += `\n${key}: ${value}`;
    }
  }

  return content.replace(/^---\n[\s\S]*?\n---/, `---\n${frontmatter}\n---`);
}

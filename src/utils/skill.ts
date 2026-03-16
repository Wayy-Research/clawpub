/**
 * Parse skill.md frontmatter and skill.json metadata.
 */

import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

export interface SkillMeta {
  name: string;
  slug: string;
  version: string;
  description?: string;
  author?: string;
  tags?: string[];
}

/**
 * Parse YAML-like frontmatter from a skill.md file.
 * Handles the simple key: value format used by OpenClaw.
 */
function parseFrontmatter(content: string): Record<string, string> {
  const match = content.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return {};

  const result: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim();
    const value = line.slice(colonIdx + 1).trim();
    // Strip surrounding quotes
    result[key] = value.replace(/^["'](.*)["']$/, "$1");
  }
  return result;
}

/**
 * Load skill metadata from a skill directory.
 * Checks skill.json first, then falls back to skill.md frontmatter.
 */
export function loadSkillMeta(skillDir: string): SkillMeta {
  const jsonPath = join(skillDir, "skill.json");
  const mdPath = join(skillDir, "skill.md");

  // Try skill.json first
  if (existsSync(jsonPath)) {
    const raw = JSON.parse(readFileSync(jsonPath, "utf-8")) as Record<
      string,
      unknown
    >;
    return {
      name: (raw.name as string) ?? "unknown",
      slug: (raw.slug as string) ?? (raw.name as string) ?? "unknown",
      version: (raw.version as string) ?? "0.0.0",
      description: raw.description as string | undefined,
      author: raw.author as string | undefined,
      tags: raw.tags as string[] | undefined,
    };
  }

  // Fall back to skill.md frontmatter
  if (existsSync(mdPath)) {
    const content = readFileSync(mdPath, "utf-8");
    const fm = parseFrontmatter(content);
    return {
      name: fm.name ?? "unknown",
      slug: fm.slug ?? fm.name ?? "unknown",
      version: fm.version ?? "0.0.0",
      description: fm.description,
      author: fm.author,
      tags: fm.tags ? fm.tags.split(",").map((t) => t.trim()) : undefined,
    };
  }

  throw new Error(
    `No skill.json or skill.md found in ${skillDir}. ` +
      `Is this a valid skill directory?`
  );
}

/**
 * List all publishable files in a skill directory.
 */
export function listSkillFiles(skillDir: string): string[] {
  return readdirSync(skillDir).filter(
    (f) => f.endsWith(".md") || f.endsWith(".json") || f.endsWith(".yaml")
  );
}

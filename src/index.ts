#!/usr/bin/env node

/**
 * clawpub — Multi-hub deployment tool for OpenClaw skills.
 *
 * Packages and publishes OpenClaw skills to multiple competing
 * claw hubs simultaneously.
 */

import { Command } from "commander";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { publishCommand } from "./commands/publish.js";
import { reserveCommand } from "./commands/reserve.js";
import { statusCommand } from "./commands/status.js";
import { buildCommand } from "./commands/build.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Read version from package.json
const pkg = JSON.parse(
  readFileSync(join(__dirname, "..", "package.json"), "utf-8")
) as { version: string };

const program = new Command();

program
  .name("clawpub")
  .description("Multi-hub deployment tool for OpenClaw skills")
  .version(pkg.version);

program
  .command("publish")
  .description("Publish skill to one or all configured hubs")
  .option("--hub <name>", "Publish to a specific hub only")
  .option("--variants", "Also publish all configured variants")
  .option("--config <path>", "Path to clawpub.json")
  .action(async (options: { hub?: string; variants?: boolean; config?: string }) => {
    try {
      await publishCommand(options);
    } catch (err: unknown) {
      console.error(`Error: ${(err as Error).message}`);
      process.exit(1);
    }
  });

program
  .command("reserve")
  .description("Reserve skill names across all configured hubs")
  .option("--config <path>", "Path to clawpub.json")
  .action(async (options: { config?: string }) => {
    try {
      await reserveCommand(options);
    } catch (err: unknown) {
      console.error(`Error: ${(err as Error).message}`);
      process.exit(1);
    }
  });

program
  .command("status")
  .description("Check publish status across all configured hubs")
  .option("--config <path>", "Path to clawpub.json")
  .action(async (options: { config?: string }) => {
    try {
      await statusCommand(options);
    } catch (err: unknown) {
      console.error(`Error: ${(err as Error).message}`);
      process.exit(1);
    }
  });

program
  .command("build")
  .description("Build skill variants without publishing")
  .option("--config <path>", "Path to clawpub.json")
  .option("--clean", "Remove dist/ before building")
  .action(async (options: { config?: string; clean?: boolean }) => {
    try {
      await buildCommand(options);
    } catch (err: unknown) {
      console.error(`Error: ${(err as Error).message}`);
      process.exit(1);
    }
  });

program.parse();

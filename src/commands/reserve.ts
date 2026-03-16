/**
 * Reserve command — reserve skill names across all configured hubs.
 */

import { loadConfig, buildHubs } from "../config.js";
import { log } from "../utils/logger.js";

interface ReserveOptions {
  config?: string;
}

export async function reserveCommand(options: ReserveOptions): Promise<void> {
  const config = loadConfig(options.config);
  const hubs = buildHubs(config);

  if (!config.reserve || config.reserve.names.length === 0) {
    log.error("No names configured for reservation in clawpub.json");
    log.dim('Add a "reserve.names" array to your config.');
    process.exit(1);
  }

  const names = config.reserve.names;

  log.header("Reserving skill names");
  log.info(`Names to reserve: ${names.length}`);
  log.info(`Hubs: ${hubs.map((h) => h.name).join(", ")}`);
  console.log();

  let successCount = 0;
  let failCount = 0;
  let skipCount = 0;

  for (const name of names) {
    for (const hub of hubs) {
      try {
        const result = await hub.reserve(name);

        if (result.success) {
          log.success(`${hub.name}: ${name} - ${result.message}`);
          successCount++;
        } else if (result.alreadyOwned) {
          log.dim(`${hub.name}: ${name} - already owned`);
          skipCount++;
        } else {
          log.warn(`${hub.name}: ${name} - ${result.message}`);
          failCount++;
        }
      } catch (err: unknown) {
        log.error(
          `${hub.name}: ${name} - Error: ${(err as Error).message}`
        );
        failCount++;
      }
    }
  }

  console.log();
  log.header("Reservation summary");
  log.table([
    ["Reserved", String(successCount)],
    ["Skipped", String(skipCount)],
    ["Failed", String(failCount)],
  ]);
}

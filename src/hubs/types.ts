/**
 * Hub interface — all publishers implement this contract.
 */

import type { SkillMeta } from "../utils/skill.js";

export interface PublishResult {
  hub: string;
  success: boolean;
  message: string;
  url?: string;
  alreadyPublished?: boolean;
}

export interface ReserveResult {
  hub: string;
  name: string;
  success: boolean;
  message: string;
  alreadyOwned?: boolean;
}

export interface StatusResult {
  hub: string;
  published: boolean;
  version?: string;
  url?: string;
  message: string;
}

export interface HubConfig {
  enabled: boolean;
  [key: string]: unknown;
}

export interface Hub {
  /** Human-readable hub name */
  readonly name: string;

  /**
   * Publish a skill to this hub.
   * Must be idempotent — safe to call multiple times for the same version.
   */
  publish(skillDir: string, meta: SkillMeta): Promise<PublishResult>;

  /**
   * Reserve a name on this hub.
   * Not all hubs support reservation — return success: false with a message if unsupported.
   */
  reserve(name: string): Promise<ReserveResult>;

  /**
   * Check if a skill is published on this hub.
   */
  status(meta: SkillMeta): Promise<StatusResult>;
}

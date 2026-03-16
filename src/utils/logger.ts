/**
 * Colored console output for clawpub CLI.
 * No dependencies — just ANSI escape codes.
 */

const RESET = "\x1b[0m";
const BOLD = "\x1b[1m";
const DIM = "\x1b[2m";
const RED = "\x1b[31m";
const GREEN = "\x1b[32m";
const YELLOW = "\x1b[33m";
const BLUE = "\x1b[34m";
const CYAN = "\x1b[36m";

function colorize(color: string, text: string): string {
  return `${color}${text}${RESET}`;
}

export const log = {
  info(msg: string): void {
    console.log(colorize(BLUE, "info") + "  " + msg);
  },

  success(msg: string): void {
    console.log(colorize(GREEN, "ok") + "    " + msg);
  },

  warn(msg: string): void {
    console.log(colorize(YELLOW, "warn") + "  " + msg);
  },

  error(msg: string): void {
    console.error(colorize(RED, "err") + "   " + msg);
  },

  step(msg: string): void {
    console.log(colorize(CYAN, "=>") + "    " + msg);
  },

  header(msg: string): void {
    console.log();
    console.log(`${BOLD}${msg}${RESET}`);
    console.log(DIM + "-".repeat(msg.length) + RESET);
  },

  dim(msg: string): void {
    console.log(colorize(DIM, "      " + msg));
  },

  table(rows: Array<[string, string]>): void {
    const maxKey = Math.max(...rows.map(([k]) => k.length));
    for (const [key, value] of rows) {
      console.log(`  ${DIM}${key.padEnd(maxKey)}${RESET}  ${value}`);
    }
  },
};

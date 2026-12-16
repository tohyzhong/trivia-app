import fs from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Whether Node was started on the module at `moduleUrl`. Both sides are real paths: a symlink, a
 * junction or a drive-letter case change must not turn a script into a silent no-op.
 */
export const isMain = (moduleUrl, entry = process.argv[1]) =>
  entry !== undefined &&
  fs.realpathSync.native(entry) ===
    fs.realpathSync.native(fileURLToPath(moduleUrl));

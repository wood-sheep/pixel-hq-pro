import { createRequire as __herdrChatRequire } from 'node:module'; const require = __herdrChatRequire(import.meta.url);

// install/file.ts
import { lstatSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
function linkEnd(path) {
  for (let hops = 0; hops < 40; hops++) {
    let link;
    try {
      link = lstatSync(path).isSymbolicLink() ? readlinkSync(path) : "";
    } catch {
      return path;
    }
    if (!link) return path;
    path = resolve(realpathSync(dirname(path)), link);
  }
  throw new Error(`${path}: too many levels of symbolic links`);
}
var readOrNull = (f) => {
  try {
    return readFileSync(f, "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
};
function replaceFile(path, change) {
  const file = linkEnd(path);
  const tmp = resolve(dirname(file), `.${basename(file)}.herdr-chat.tmp`);
  const writing = (step) => {
    try {
      step();
    } catch (e) {
      throw new Error(`can't write ${file}${file === path ? "" : ` (${path} links to it)`}: ${e instanceof Error ? e.message : e}`);
    }
  };
  for (let i = 0; i < 5; i++) {
    const before = readOrNull(file);
    const after = change(before);
    if (after === null) return false;
    try {
      writing(() => writeFileSync(tmp, after));
      if (readOrNull(file) !== before) continue;
      writing(() => renameSync(tmp, file));
      return true;
    } finally {
      rmSync(tmp, { force: true });
    }
  }
  throw new Error(`${path} keeps changing; run the install again`);
}
export {
  replaceFile
};

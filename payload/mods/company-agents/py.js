// Local patch: run Python with whichever interpreter this platform has.
// Windows usually has `python` / `py` but no `python3`; macOS/Linux usually
// have `python3` only. The first interpreter that starts is remembered.
import { exec, window } from "herdr";

let cached = null;

export function pythonCandidates() {
  return window()?.platform === "windows" ? ["python", "python3", "py"] : ["python3", "python"];
}

// exec() rejects when the binary is missing, so a thrown or null result moves
// on to the next candidate; a started process (any exit code) is returned.
export async function runPython(args, options = {}) {
  const list = cached ? [cached] : pythonCandidates();
  let first = null;
  for (const bin of list) {
    let r = null;
    try { r = await exec(bin, args, options); } catch { r = null; }
    if (!r) continue;
    if (!first) first = r;
    if (r.code === 0) { cached = bin; return r; }
    if (cached) return r;
  }
  return first;
}

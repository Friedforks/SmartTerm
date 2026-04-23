/**
 * electron-builder `afterPack` hook.
 *
 * macOS codesign (particularly on macOS Tahoe / darwin 25+) rejects files
 * with "resource fork, Finder information, or similar detritus not allowed".
 * Plain `xattr -cr` only clears extended attributes, but the detritus can also
 * be an inline resource fork or AppleDouble data. `ditto --norsrc --noextattr
 * --noacl --noqtn --nopersistRootless` copies a tree and strips all of the
 * above, producing a clean bundle that codesign will accept.
 *
 * Run order: xattr -cr first (cheap, covers most cases), then ditto-copy the
 * whole app bundle over itself to scrub anything xattr can't reach.
 */

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, { stdio: "inherit", ...opts });
  return res.status === 0;
}

module.exports = async function afterPack(context) {
  if (process.platform !== "darwin") return;

  const { appOutDir, packager } = context;
  if (!appOutDir) return;

  // Step 1: cheap xattr clear across the whole output dir.
  if (!run("xattr", ["-cr", appOutDir])) {
    console.warn(`[strip-xattrs] xattr -cr failed on ${appOutDir} (continuing)`);
  }

  // Step 2: ditto-copy the .app bundle to strip resource forks / AppleDouble
  // / ACLs. This is what actually fixes codesign "detritus" errors on newer
  // macOS versions.
  const productFilename =
    packager?.appInfo?.productFilename || packager?.appInfo?.productName;
  if (!productFilename) {
    console.warn("[strip-xattrs] could not determine productFilename, skipping ditto step");
    return;
  }

  const appPath = path.join(appOutDir, `${productFilename}.app`);
  if (!fs.existsSync(appPath)) {
    console.warn(`[strip-xattrs] ${appPath} not found, skipping ditto step`);
    return;
  }

  const cleanPath = path.join(appOutDir, `${productFilename}.app.clean`);
  try { fs.rmSync(cleanPath, { recursive: true, force: true }); } catch { /* ignore */ }

  const dittoOk = run("ditto", [
    "--norsrc",
    "--noextattr",
    "--noqtn",
    "--noacl",
    "--nopersistRootless",
    "--noclone",
    appPath,
    cleanPath,
  ]);
  if (!dittoOk) {
    console.warn("[strip-xattrs] ditto failed; leaving original bundle in place");
    try { fs.rmSync(cleanPath, { recursive: true, force: true }); } catch { /* ignore */ }
    return;
  }

  try {
    fs.rmSync(appPath, { recursive: true, force: true });
    fs.renameSync(cleanPath, appPath);
    // One more xattr sweep on the replaced bundle for good measure.
    run("xattr", ["-cr", appPath]);
    console.log(`[strip-xattrs] scrubbed ${appPath} with ditto metadata-stripping options`);
  } catch (err) {
    console.warn(`[strip-xattrs] failed to swap cleaned bundle: ${err?.message || err}`);
  }
};

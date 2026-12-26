const fs = require("node:fs");
const path = require("node:path");
const { fileURLToPath } = require("node:url");

const realDirectories = new WeakMap();

// Frames from the module loader can be absolute filenames or encoded file URLs.
// A malformed frame must not interrupt the reporting of the original error.
function localFile(value) {
  if (typeof value !== "string") return;
  if (/^file:/i.test(value)) {
    try {
      value = fileURLToPath(value);
    } catch {
      return;
    }
  }
  if (path.isAbsolute(value)) return path.normalize(value);
}

function key(directory) {
  return process.platform === "win32" ? directory.toLowerCase() : directory;
}

function realDirectory(pack) {
  const cached = realDirectories.get(pack);
  if (cached?.path === pack.path) return cached.real;
  try {
    const real = fs.realpathSync.native(pack.path);
    realDirectories.set(pack, { path: pack.path, real });
    return real;
  } catch {
    // A package can disappear while processing an error. Reuse its recorded
    // path until a new package generation or a different location is loaded.
    realDirectories.set(pack, { path: pack.path, real: null });
  }
}

function packageLookup(packages) {
  const roots = new Map();
  for (const pack of packages) {
    if (pack.path) roots.set(key(path.resolve(pack.path)), pack.name);
  }

  function find(file) {
    let dir = path.dirname(path.resolve(file));
    while (true) {
      const name = roots.get(key(dir));
      if (name != null) return name;
      const parent = path.dirname(dir);
      if (parent === dir) return;
      dir = parent;
    }
  }

  let scanned = false;
  return (file) => {
    const direct = find(file);
    if (direct != null || scanned) return direct;
    scanned = true;
    // A package or any parent can be a link, including node_modules itself.
    // Keep both spellings and resolve each loaded generation only on a miss.
    for (const pack of packages) {
      if (!pack.path) continue;
      const real = realDirectory(pack);
      if (real && !roots.has(key(real))) roots.set(key(real), pack.name);
    }
    return find(file);
  };
}

module.exports = { localFile, packageLookup };

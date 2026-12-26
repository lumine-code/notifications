const { it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { localFile, packageLookup } = require("../../lib/notification-source");

it("resolves links lazily and keeps the cache within one package generation", (t) => {
  const name = "alias";
  const location = path.resolve("packages", name);
  const target = path.resolve("checkout", "original");
  const file = (directory) => path.join(directory, "lib", "helper.js");
  const resolve = t.mock.method(fs.realpathSync, "native", () => target);
  const pack = { name, path: location };

  assert.equal(packageLookup([pack])(file(location)), name);
  assert.equal(resolve.mock.callCount(), 0);
  assert.equal(packageLookup([pack])(file(target)), name);
  assert.equal(packageLookup([pack])(file(target)), name);
  assert.equal(resolve.mock.callCount(), 1);
  const next = path.resolve("checkout", "replacement");
  resolve.mock.mockImplementation(() => next);
  const replaced = packageLookup([{ name, path: location }]);
  assert.equal(replaced(file(target)), undefined);
  assert.equal(replaced(file(next)), name);
  assert.equal(resolve.mock.callCount(), 2);
});

it("still matches the recorded location after a resolution error", (t) => {
  const directory = path.resolve("folder");
  t.mock.method(fs.realpathSync, "native", () => {
    throw new Error("gone");
  });
  const owner = packageLookup([{ name: "local", path: directory }]);
  assert.equal(owner(path.join(directory + "-other", "file.js")), undefined);
  assert.equal(owner(path.join(directory, "file.js")), "local");
});

it("decodes file URLs, leaving untraceable and remote frames out of attribution", () => {
  const file = path.resolve("source #1", "żółć.js");
  assert.equal(localFile(pathToFileURL(file).href), file);
  assert.equal(localFile(file), file);
  for (const frame of [
    undefined,
    {},
    "anonymous",
    "file:///%xx",
    "https://example.invalid/code.js",
  ])
    assert.equal(localFile(frame), undefined);
});

const { it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

function issue(options) {
  const NotificationIssue = require("../../lib/notification-issue");
  return new NotificationIssue({ getOptions: () => options });
}

it("attributes both paths of a package installed through a linked parent", (t) => {
  const home = globalThis.createTempDirectory("notification-origin-");
  const actual = path.join(home, "real packages");
  const parent = path.join(home, "node_modules");
  const name = "error-source";
  const directory = "folder #1";
  fs.mkdirSync(path.join(actual, directory), { recursive: true });
  fs.symlinkSync(actual, parent, "junction");
  const installed = path.join(parent, directory);
  const target = fs.realpathSync.native(installed);
  t.mock.method(lumine.packages, "getLoadedPackages", () => [{ name, path: installed }]);
  t.mock.method(lumine.packages, "getPackageDirPaths", () => []);
  for (const root of [installed, target]) {
    const file = path.join(root, "lib", "helper.js");
    assert.equal(issue({ sourcePath: file }).getPackageName(), name);
    const stack = "Error: failure\n    at run (" + pathToFileURL(file).href + ":3:4)";
    assert.equal(issue({ stack }).getPackageName(), name);
    assert.equal(
      issue({ sourcePath: path.join(root + "-old", "helper.js") }).getPackageName(),
      undefined,
    );
  }
});

it("uses the nearest package and skips malformed file URLs", (t) => {
  const home = globalThis.createTempDirectory("notification-named-");
  const inner = path.join(home, "inner");
  const outerFile = path.join(home, "main.js");
  const innerFile = path.join(inner, "first.js");
  t.mock.method(lumine.packages, "getLoadedPackages", () => [
    { name: "outer", path: home },
    { name: "inner", path: inner },
  ]);
  const stack =
    "Error: failure\n    at caller (" + innerFile + ":2:3)\n    at outer (" + outerFile + ":1:1)";
  assert.equal(issue({ sourcePath: "file:///%zz", stack }).getPackageName(), "inner");
  assert.equal(issue({ sourcePath: outerFile, stack }).getPackageName(), "outer");
  assert.equal(
    issue({ packageName: "explicit", sourcePath: outerFile, stack }).getPackageName(),
    "explicit",
  );
});

it("retains issue ownership when the only frame has a file URL", async (t) => {
  const { generateFakeFetchResponses } = require("../../spec/helper");
  const pack = await lumine.packages.activatePackage("notifications");
  t.mock.method(lumine.window, "isDevMode", () => false);
  generateFakeFetchResponses(t.mock);
  lumine.notifications.clear();
  globalThis.attachToDOM(lumine.workspace.getElement());
  const file = path.join(pack.path, "lib", "main.js");
  const message = "Error: file-backed module";
  window.onerror.call(window, message, "", 0, 0, {
    message,
    stack: message + "\n    at run (" + pathToFileURL(file).href + ":4:2)",
  });
  const model = lumine.notifications.getNotifications().at(-1);
  assert.ok(model);
  const view = lumine.views.getView(model);
  await view.getRenderPromise();
  assert.equal(view.issue.getPackageName(), "notifications");
  assert.equal(new URL(view.issue.getIssueUrl()).pathname, "/lumine-code/notifications/issues/new");
});

it("accepts string and object repositories and ignores incomplete metadata", (t) => {
  const metadata = {};
  t.mock.method(lumine.packages, "getLoadedPackage", () => ({ metadata }));
  t.mock.method(lumine.packages, "resolvePackagePath", () => null);
  const report = issue({ packageName: "local" });
  for (const repository of [
    "https://example.invalid/repo.git",
    { url: "git+https://example.invalid/repo.git/" },
  ]) {
    metadata.repository = repository;
    assert.equal(report.getRepoUrl(), "https://example.invalid/repo");
  }
  for (const repository of [{}, { url: 1 }, "", "   ", null]) {
    metadata.repository = repository;
    assert.equal(report.getRepoUrl(), undefined);
  }
});

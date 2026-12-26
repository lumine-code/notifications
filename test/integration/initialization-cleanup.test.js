const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("Notifications recovery bootstrap", () => {
  let pack, log;

  beforeEach(async () => {
    if (lumine.packages.isPackageLoaded("notifications"))
      await lumine.packages.unloadPackage("notifications", { serialize: false });
    pack = lumine.packages.loadPackage("notifications");
    pack.requireMainModule();
    pack.initializeForExternalUse("workspace restoration");
  });

  afterEach(async () => {
    if (lumine.packages.isPackageLoaded("notifications"))
      await lumine.packages.unloadPackage("notifications", { serialize: false });
    log?.destroy();
    log = null;
  });

  it("unloads before its notification observers have activated", async () => {
    assert.equal(pack.mainActivated, false);
    await assert.doesNotReject(
      lumine.packages.unloadPackage("notifications", { serialize: false }),
    );
  });

  it("destroys a log restored before activation when the package unloads", async (t) => {
    log = pack.mainModule.createLog({ typesHidden: ["info"] });
    const destroy = t.mock.method(log, "destroy");
    await assert.doesNotReject(
      lumine.packages.unloadPackage("notifications", { serialize: false }),
    );
    assert.ok(destroy.mock.callCount() > 0);
  });

  it("retires every in-flight restoration and ignores toggles after unload", async () => {
    const main = pack.mainModule;
    log = main.createLog();
    const next = main.createLog();
    try {
      await lumine.packages.unloadPackage("notifications", { serialize: false });
      assert.equal(log.isDestroyed(), true);
      assert.equal(next.isDestroyed(), true);
      assert.equal(main.toggleLog(), undefined);
      assert.equal(main.notificationsLog, null);
    } finally {
      next.destroy();
    }
  });
});

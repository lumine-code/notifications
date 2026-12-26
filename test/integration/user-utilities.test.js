const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
const os = require("os");
const { BufferedProcess } = require("lumine");

describe("notification system information", () => {
  let utilities;

  beforeEach(async (t) => {
    await lumine.packages.activatePackage("notifications");
    utilities = require("../../lib/user-utilities");
    t.mock.method(os, "version", () => "Windows 11 Pro");
    t.mock.method(os, "release", () => "10.0.26100");
    // The legacy implementation must fail without launching a real host probe.
    t.mock.method(BufferedProcess.prototype, "start", function () {
      queueMicrotask(() => {
        this.stdout("OS Name: Legacy systeminfo label\r\n");
        this.exit(0);
      });
    });
  });

  it("returns the Windows edition and build through its Promise API without a child process", async () => {
    const result = utilities.winVersionText();

    assert.equal(result instanceof Promise, true);
    assert.equal(await result, "Windows 11 Pro 10.0.26100");
    assert.equal(os.version.mock.callCount(), 1);
    assert.equal(os.release.mock.callCount(), 1);
    assert.equal(BufferedProcess.prototype.start.mock.callCount(), 0);
  });

  it("routes Windows OS information through the same native edition and release values", async (t) => {
    t.mock.method(utilities, "getPlatform", () => "win32");
    t.mock.method(utilities, "winVersionText");
    os.version.mock.mockImplementation(() => "Windows Server 2025 Datacenter");

    assert.equal(await utilities.getOSVersion(), "Windows Server 2025 Datacenter 10.0.26100");
    assert.equal(utilities.winVersionText.mock.callCount(), 1);
    assert.equal(BufferedProcess.prototype.start.mock.callCount(), 0);
  });
});

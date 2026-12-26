const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const { Notification } = require("lumine");

describe("Notifications Log empty state", () => {
  let log;

  beforeEach(async () => {
    const main = (await lumine.packages.activatePackage("notifications")).mainModule;
    main.initializeIfNotInitialized();
    lumine.notifications.clear();
    const NotificationsLog = require("../../lib/notifications-log");
    const typesHidden = Object.fromEntries(
      ["fatal", "error", "warning", "info", "success", "hint"].map((type) => [type, false]),
    );
    log = new NotificationsLog(0, typesHidden);
    globalThis.attachToDOM(log.element);
  });

  afterEach(() => log.destroy());

  it("moves between empty, populated and filtered states without removing its controls or rows", () => {
    const header = log.element.querySelector("header");
    const clear = header.querySelector("button.notifications-clear-log");
    const infoFilter = header.querySelector("button.notification-type.info");
    assert.equal(clear.getAttribute("aria-label"), "Clear notifications");
    assert.equal(infoFilter.getAttribute("aria-label"), "Show info notifications");
    assert.equal(infoFilter.getAttribute("aria-pressed"), "true");
    assert.equal(log.empty.hidden, false);
    assert.equal(log.empty.textContent, "No notifications");
    assert.equal(log.list.hidden, true);
    const info = log.addNotification(new Notification("info", "Information"));
    assert.equal(log.empty.hidden, true);
    assert.equal(log.list.hidden, false);
    log.toggleType("info", false);
    assert.equal(infoFilter.getAttribute("aria-pressed"), "false");
    assert.equal(log.empty.hidden, false);
    assert.equal(log.empty.textContent, "No matching notifications");
    assert.equal(log.list.children.length, 1);
    const warning = log.addNotification(new Notification("warning", "Warning"));
    assert.equal(log.empty.hidden, true);
    log.toggleType("warning", false);
    assert.equal(log.empty.hidden, false);
    log.toggleType("info", true);
    assert.equal(infoFilter.getAttribute("aria-pressed"), "true");
    assert.equal(log.empty.hidden, true);
    assert.equal(log.list.contains(info), true);
    assert.equal(log.list.contains(warning), true);
    assert.equal(log.element.querySelector("header"), header);
    assert.equal(header.querySelector(".notifications-clear-log"), clear);
    lumine.notifications.clear();
    assert.equal(log.list.children.length, 0);
    assert.equal(log.empty.hidden, false);
    assert.equal(log.empty.textContent, "No notifications");
  });

  it("disposes populated state and ignores notification or filter updates after destruction", () => {
    log.addNotification(new Notification("info", "Information"));
    const element = log.element;
    log.destroy();
    assert.equal(element.isConnected, false);
    assert.equal(log.list.children.length, 0);
    assert.deepEqual(log.logItems, []);
    assert.equal(log.addNotification(new Notification("warning", "Late warning")), undefined);
    assert.equal(log.toggleType("info", false), undefined);
    lumine.notifications.clear();
    assert.deepEqual(log.logItems, []);
  });
});

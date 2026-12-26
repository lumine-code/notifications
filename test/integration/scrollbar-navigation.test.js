const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const { Notification } = require("lumine");

describe("notification log scrollbar navigation", () => {
  let log, bind;

  beforeEach(async (t) => {
    const main = (await lumine.packages.activatePackage("notifications")).mainModule;
    main.initializeIfNotInitialized();
    lumine.notifications.clear();
    bind = t.mock.method(lumine.scrollbars, "bindNavigation");
    const NotificationsLog = require("../../lib/notifications-log");
    log = new NotificationsLog(0);
    globalThis.attachToDOM(log.element);
  });

  afterEach(() => log.destroy());

  it("focuses and navigates the visible list without taking over filter buttons", (t) => {
    assert.deepEqual(
      bind.mock.calls.map((call) => call.arguments),
      [[log.list, { wheel: true }]],
    );
    assert.equal(log.list.tabIndex, -1);
    const focus = t.mock.method(log.list, "focus", () => {});
    log.element.dispatchEvent(new FocusEvent("focus"));
    assert.equal(focus.mock.callCount(), 0);
    log.addNotification(new Notification("info", "An existing log entry"));
    log.element.dispatchEvent(new FocusEvent("focus"));
    assert.deepEqual(
      focus.mock.calls.map((call) => call.arguments),
      [[{ preventScroll: true }]],
    );
    const reveal = t.mock.method(lumine.scrollbars, "reveal", () => {});
    lumine.commands.dispatch(log.list, "core:page-down");
    assert.deepEqual(
      reveal.mock.calls.map((call) => call.arguments),
      [[log.list]],
    );
    reveal.mock.resetCalls();
    lumine.commands.dispatch(log.element.querySelector("button"), "core:page-down");
    log.addNotification(new Notification("warning", "A newly arriving log entry"));
    assert.equal(reveal.mock.callCount(), 0);
  });

  it("releases the list navigation owner when the log closes", () => {
    const binding = bind.mock.calls.at(-1).result;
    log.destroy();
    assert.equal(binding.disposed, true);
    assert.equal(log.list.hasAttribute("data-lumine-scroll-navigation"), false);
  });
});

const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");

const { Notification, Icon } = require("lumine");
const {
  generateFakeFetchResponses,
  generateException,
  finishNotificationClock,
} = require("../../spec/helper");
const NotificationElement = require("../../lib/notification-element");
const NotificationIssue = require("../../lib/notification-issue");
const NotificationsLog = require("../../lib/notifications-log");

describe("Notifications Log", function () {
  var workspaceElement;
  workspaceElement = null;
  beforeEach(async () => {
    workspaceElement = lumine.views.getView(lumine.workspace);
    lumine.notifications.clear();
    globalThis.attachToDOM(workspaceElement);
    await lumine.packages.activatePackage("notifications");
    await lumine.workspace.open(NotificationsLog.prototype.getURI());
  });
  it("keeps the log in the bottom dock", function () {
    assert.equal(NotificationsLog.prototype.getDefaultLocation(), "bottom");
    assert.deepEqual(NotificationsLog.prototype.getAllowedLocations(), ["bottom"]);
  });
  describe("when the package is activated", function () {
    return it("attaches an lumine-notifications element to the dom", function () {
      return assert.notEqual(workspaceElement.querySelector(".notifications-log-items"), undefined);
    });
  });
  describe("when there are notifications before activation", function () {
    beforeEach(async () => {
      await lumine.packages.deactivatePackage("notifications");
    });
    return it("displays all non displayed notifications", async () => {
      var error, warning;
      warning = new Notification("warning", "Un-displayed warning");
      error = new Notification("error", "Displayed error");
      error.setDisplayed(true);
      lumine.notifications.addNotification(error);
      lumine.notifications.addNotification(warning);
      await lumine.packages.activatePackage("notifications");
      await lumine.workspace.open(NotificationsLog.prototype.getURI());
      var notification, notificationsLogContainer;
      notificationsLogContainer = workspaceElement.querySelector(".notifications-log-items");
      notification = notificationsLogContainer.querySelector(
        ".notifications-log-notification.warning",
      );
      assert.ok(notification instanceof HTMLElement);
      notification = notificationsLogContainer.querySelector(
        ".notifications-log-notification.error",
      );
      return assert.ok(notification instanceof HTMLElement);
    });
  });
  describe("when notifications are added to lumine.notifications", function () {
    let clock, testMocks;
    afterEach(() => finishNotificationClock(clock));
    var notificationsLogContainer;
    notificationsLogContainer = null;
    beforeEach(function (t) {
      testMocks = t.mock;
      clock = t.mock.timers;
      clock.enable({ apis: ["setTimeout"] });
      var enableInitNotification;
      enableInitNotification = lumine.notifications.addSuccess(
        "A message to trigger initialization",
        {
          persistent: true,
        },
      );
      enableInitNotification.dismiss();
      clock.tick(NotificationElement.prototype.visibilityDuration);
      clock.tick(NotificationElement.prototype.animationDuration);
      notificationsLogContainer = workspaceElement.querySelector(".notifications-log-items");
      globalThis.attachToDOM(workspaceElement);
      return generateFakeFetchResponses(testMocks);
    });
    it("retains identical steps and reopens them independently after expiry", () => {
      const sequence = Symbol();
      const first = lumine.notifications.addInfo("Step", { sequence, persistent: true });
      const second = lumine.notifications.addInfo("Step", { sequence, persistent: true });
      const parallel = lumine.notifications.addInfo("Step", {
        sequence: Symbol(),
        persistent: true,
      });
      const end = lumine.notifications.addSuccess("Finished", { sequence });
      const rows = notificationsLogContainer.querySelectorAll(".notifications-log-item.info");
      assert.equal(rows.length, 3);
      assert.equal(first.isDismissed(), false);
      assert.equal(second.isDismissed(), false);
      clock.tick(NotificationElement.prototype.visibilityDuration);
      assert.equal(first.isDismissed(), true);
      assert.equal(second.isDismissed(), true);
      assert.equal(end.isDismissed(), true);
      assert.equal(parallel.isDismissed(), false);
      assert.equal(
        notificationsLogContainer.querySelectorAll(".notifications-log-item.info").length,
        3,
      );
      for (const row of rows) row.click();
      assert.equal(first.isDismissed(), false);
      lumine.views.getView(second).element.querySelector(".close").click();
      assert.equal(second.isDismissed(), true);
      assert.equal(first.isDismissed(), false);
    });

    it("adds an .notifications-log-item element to the container with a class corresponding to the type", function () {
      var notification;
      lumine.notifications.addSuccess("A message");
      notification = notificationsLogContainer.querySelector(".notifications-log-item.success");
      assert.equal(notificationsLogContainer.childNodes.length, 2);
      assert.equal(notification.querySelector(".message").textContent.trim(), "A message");
      assert.equal(notification.querySelector(".btn-toolbar").innerHTML, "");
      lumine.notifications.addInfo("A message");
      assert.equal(notificationsLogContainer.childNodes.length, 3);
      assert.notEqual(
        notificationsLogContainer.querySelector(".notifications-log-item.info"),
        undefined,
      );
      lumine.notifications.addWarning("A message");
      assert.equal(notificationsLogContainer.childNodes.length, 4);
      assert.notEqual(
        notificationsLogContainer.querySelector(".notifications-log-item.warning"),
        undefined,
      );
      lumine.notifications.addError("A message");
      assert.equal(notificationsLogContainer.childNodes.length, 5);
      assert.notEqual(
        notificationsLogContainer.querySelector(".notifications-log-item.error"),
        undefined,
      );
      lumine.notifications.addFatalError("A message");
      notification = notificationsLogContainer.querySelector(".notifications-log-item.fatal");
      assert.equal(notificationsLogContainer.childNodes.length, 6);
      assert.notEqual(notification, undefined);
      return assert.notEqual(notification.querySelector(".btn-toolbar").innerHTML, "");
    });
    it("shows literal context below a Markdown heading and restores the full diagnostic", function () {
      const detail = [
        String.raw`Source: C:\Projects\[demo]\_draft`,
        String.raw`Destination: \\server\share\[copy] <draft>`,
        "",
        "ENOSPC: no space left on device",
      ].join("\n");
      const model = lumine.notifications.addWarning("Failed to **copy**", {
        detail,
        persistent: true,
      });
      const item = notificationsLogContainer.querySelector(".notifications-log-item.warning");
      const heading = item.querySelector(".message");
      assert.equal(heading.querySelector("strong").textContent, "copy");
      const preview = item.querySelector(".detail-preview");
      assert.equal(preview.textContent, detail);
      assert.equal(preview.children.length, 0);
      const previewBounds = preview.getBoundingClientRect();
      assert.ok(previewBounds.height > 0);
      assert.ok(previewBounds.top >= heading.getBoundingClientRect().bottom);
      assert.ok(previewBounds.bottom <= item.getBoundingClientRect().bottom);
      model.dismiss();
      clock.tick(NotificationElement.prototype.animationDuration);
      item.click();
      const view = lumine.views.getView(model);
      assert.ok(!view.element.classList.contains("remove"));
      assert.equal(
        [...view.element.querySelectorAll(".detail-content .line")]
          .map((line) => line.textContent)
          .join("\n"),
        detail,
      );
    });
    it("reopens collapsed details from the log on demand", function () {
      const detail = String.raw`C:\Results\[case]\result.cdb`;
      const model = lumine.notifications.addWarning("Could not delete one file.", {
        detail,
        detailCollapsed: true,
        persistent: true,
      });
      const item = notificationsLogContainer.querySelector(".notifications-log-item.warning");
      const { element } = lumine.views.getView(model);
      const toggle = element.querySelector("button.detail-toggle");
      const detailPanel = element.querySelector(".detail");

      assert.equal(item.querySelector(".detail-preview"), null);
      assert.equal(item.querySelector(".btn-toolbar").innerHTML, "");

      model.dismiss();
      clock.tick(NotificationElement.prototype.animationDuration);
      item.click();

      assert.ok(!element.classList.contains("remove"));
      assert.equal(isVisible(detailPanel), false);

      toggle.click();

      assert.equal(isVisible(detailPanel), true);
      assert.equal(element.querySelector(".detail-content").textContent, detail);
      assert.ok(!item.textContent.includes(detail));

      model.dismiss();
      clock.tick(NotificationElement.prototype.animationDuration);
      item.click();

      assert.equal(isVisible(detailPanel), true);
      assert.equal(toggle.getAttribute("aria-expanded"), "true");

      toggle.click();

      assert.equal(isVisible(detailPanel), false);
      assert.equal(toggle.getAttribute("aria-expanded"), "false");
    });
    it("routes notification icons through the shared name registry", function () {
      lumine.notifications.addHint("A message");
      const notification = notificationsLogContainer.querySelector(
        ".notifications-log-notification.hint",
      );
      assert.ok(notification.classList.contains("icon-light-bulb"));
      const iconProvider = lumine.icons.addProvider(
        {
          id: "notifications-log-spec",
          handles: ["name"],
          usesContext: true,
          iconFor(target) {
            return target.context === "notifications-log" && target.name === "light-bulb"
              ? Icon.classes(["icon-flame"])
              : null;
          },
        },
        { priority: 100 },
      );
      assert.ok(notification.classList.contains("icon-flame"));
      iconProvider.dispose();
    });
    describe("when the `buttons` options is used", function () {
      return it("displays the buttons in the .btn-toolbar element", function () {
        var btnOne, btnTwo, clicked, notification;
        clicked = [];
        lumine.notifications.addSuccess("A message", {
          buttons: [
            {
              text: "Button One",
              className: "btn-one",
              onDidClick: function () {
                return clicked.push("one");
              },
            },
            {
              text: "Button Two",
              className: "btn-two",
              onDidClick: function () {
                return clicked.push("two");
              },
            },
          ],
        });
        notification = notificationsLogContainer.querySelector(".notifications-log-item.success");
        assert.notEqual(notification.querySelector(".btn-toolbar").innerHTML, "");
        btnOne = notification.querySelector(".btn-one");
        btnTwo = notification.querySelector(".btn-two");
        assert.ok(btnOne.classList.contains("btn-success"));
        assert.equal(btnOne.textContent, "Button One");
        assert.ok(btnTwo.classList.contains("btn-success"));
        assert.equal(btnTwo.textContent, "Button Two");
        btnTwo.click();
        btnOne.click();
        return assert.deepEqual(clicked, ["two", "one"]);
      });
    });
    describe("when an exception is thrown", function () {
      var fatalError;
      fatalError = null;
      describe("when the there is an error searching for the issue", function () {
        beforeEach(async (t) => {
          t.mock.method(lumine.window, "isDevMode", () => false);
          generateFakeFetchResponses(testMocks, {
            issuesErrorResponse: "403",
          });
          generateException();
          fatalError = notificationsLogContainer.querySelector(".notifications-log-item.fatal");
          await fatalError.getRenderPromise();
        });
        it("asks the user to open an issue", function () {
          var button, copyReport;
          button = fatalError.querySelector(".btn");
          copyReport = fatalError.querySelector(".btn-copy-report");
          assert.notEqual(button, undefined);
          assert.ok(button.textContent.includes("Open issue"));
          return assert.notEqual(copyReport, undefined);
        });
        it("copies the report from the log action", async (t) => {
          t.mock.method(lumine.clipboard, "write", globalThis.mockResult.value(Promise.resolve()));
          t.mock.method(lumine.notifications, "addSuccess", () => {});

          const copy = fatalError.querySelector("button.btn-copy-report");
          assert.equal(copy.getAttribute("aria-label"), "Copy error report to clipboard");
          copy.click();
          await conditionPromise(() => lumine.notifications.addSuccess.mock.callCount() > 0);

          assert.ok(lumine.clipboard.write.mock.callCount() > 0);
          globalThis.assertCalledWith(
            lumine.notifications.addSuccess,
            "Error report copied to the clipboard.",
          );
        });
        it("opens the issue URL once from the log action", async (t) => {
          t.mock.method(lumine.shell, "openExternal", async () => {});

          fatalError.querySelector(".btn-issue").click();
          await conditionPromise(() => lumine.shell.openExternal.mock.callCount() > 0);

          assert.equal(lumine.shell.openExternal.mock.callCount(), 1);
          assert.ok(
            lumine.shell.openExternal.mock.calls
              .at(-1)
              .arguments[0].includes("https://github.com/lumine-code/notifications/issues/new"),
          );
        });
      });
      describe("when a locally installed core package is out of date", function () {
        beforeEach(async (t) => {
          var UserUtilities, installedVersion, versionShippedWithLumine;
          installedVersion = "0.9.0";
          versionShippedWithLumine = "0.10.0";
          UserUtilities = require("../../lib/user-utilities");
          t.mock.method(UserUtilities, "getPackageVersion", function () {
            return installedVersion;
          });
          t.mock.method(UserUtilities, "getPackageVersionShippedWithLumine", function () {
            return versionShippedWithLumine;
          });
          t.mock.method(lumine.window, "isDevMode", () => false);
          generateFakeFetchResponses(testMocks);
          t.mock.method(NotificationIssue.prototype, "getPackageName", function () {
            return "somepackage";
          });
          t.mock.method(NotificationIssue.prototype, "getRepoUrl", function () {
            return "https://github.com/someguy/somepackage";
          });
          generateException();
          fatalError = notificationsLogContainer.querySelector(".notifications-log-item.fatal");
          await fatalError.getRenderPromise();
        });
        return it("removes the Open Issue button", function () {
          return assert.ok(!(fatalError.querySelector(".btn-issue") instanceof HTMLElement));
        });
      });
      return describe("when the error has been reported", function () {
        beforeEach(async (t) => {
          t.mock.method(lumine.window, "isDevMode", () => false);
          generateFakeFetchResponses(testMocks, {
            issuesResponse: {
              items: [
                {
                  title: "ReferenceError: a is not defined in $LUMINE_HOME/somewhere",
                  html_url: "http://url.com/ok",
                  state: "open",
                },
              ],
            },
          });
          t.mock.method(NotificationIssue.prototype, "getPackageName", function () {
            return "somepackage";
          });
          t.mock.method(NotificationIssue.prototype, "getRepoUrl", function () {
            return "https://github.com/someguy/somepackage";
          });
          generateException();
          fatalError = notificationsLogContainer.querySelector(".notifications-log-item.fatal");
          await fatalError.getRenderPromise();
        });
        return it("shows the user a view issue button", function () {
          var button;
          button = fatalError.querySelector(".btn");
          assert.ok(button.textContent.includes("View Issue"));
          return assert.equal(button.getAttribute("href"), "http://url.com/ok");
        });
      });
    });
    return describe("when a log item is clicked", function () {
      var logItem, notification, notificationView, ref1;
      ((ref1 = []), (notification = ref1[0]), (notificationView = ref1[1]), (logItem = ref1[2]));
      describe("when the notification is not dismissed", function () {
        return describe("when the notification is not persistent", function () {
          beforeEach(function () {
            notification = lumine.notifications.addInfo("A message");
            notificationView = lumine.views.getView(notification);
            return (logItem = notificationsLogContainer.querySelector(
              ".notifications-log-item.info",
            ));
          });
          it("reopens an expired notification without restarting its timer", () => {
            clock.tick(NotificationElement.prototype.visibilityDuration);
            assert.equal(notification.isDismissed(), true);
            logItem.click();
            clock.tick(NotificationElement.prototype.visibilityDuration);
            assert.equal(notification.isPersistent(), true);
            assert.equal(notification.isDismissed(), false);
            assert.equal(isVisible(notificationView.element), true);
          });
          return it("makes the notification persistent", function () {
            logItem.click();
            assert.equal(notificationView.element.classList.contains("persistent"), true);
            assert.equal(notification.isPersistent(), true);
            clock.tick(NotificationElement.prototype.visibilityDuration);
            clock.tick(NotificationElement.prototype.animationDuration);
            return assert.equal(isVisible(notificationView.element), true);
          });
        });
      });
      return describe("when the notification is dismissed", function () {
        beforeEach(function () {
          notification = lumine.notifications.addInfo("A message", {
            persistent: true,
          });
          notificationView = lumine.views.getView(notification);
          logItem = notificationsLogContainer.querySelector(".notifications-log-item.info");
          notification.dismiss();
          return clock.tick(NotificationElement.prototype.animationDuration);
        });
        it("displays the notification", function () {
          var didDisplay;
          didDisplay = false;
          notification.onDidDisplay(function () {
            return (didDisplay = true);
          });
          const icon = notificationView.element.querySelector(".notification-icon");
          assert.ok(!icon.classList.contains("icon-info"));
          logItem.click();
          assert.equal(didDisplay, true);
          assert.equal(notification.isDismissed(), false);
          assert.ok(icon.classList.contains("icon-info"));
          return assert.equal(isVisible(notificationView.element), true);
        });
        return describe("when the notification is dismissed again", function () {
          return it("emits did-dismiss", function () {
            var didDismiss;
            didDismiss = false;
            notification.onDidDismiss(function () {
              return (didDismiss = true);
            });
            logItem.click();
            notification.dismiss();
            clock.tick(NotificationElement.prototype.animationDuration);
            assert.equal(didDismiss, true);
            assert.equal(notification.isDismissed(), true);
            return assert.equal(isVisible(notificationView.element), false);
          });
        });
      });
    });
  });
  describe("when notifications are cleared", function () {
    let clock;
    afterEach(() => finishNotificationClock(clock));
    beforeEach(function (t) {
      clock = t.mock.timers;
      clock.enable({ apis: ["setTimeout"] });
      var clearButton;
      clearButton = workspaceElement.querySelector(".notifications-log .notifications-clear-log");
      lumine.notifications.addInfo("A message", {
        persistent: true,
      });
      lumine.notifications.addInfo("temporary");
      return clearButton.click();
    });
    return it("clears the notifications", function () {
      var logItems, notifications;
      assert.equal(lumine.notifications.getNotifications().length, 0);
      notifications = workspaceElement.querySelector("lumine-notifications");
      clock.tick(NotificationElement.prototype.animationDuration);
      assert.equal(notifications.children.length, 0);
      logItems = workspaceElement.querySelector(".notifications-log-items");
      return assert.equal(logItems.children.length, 0);
    });
  });
  return describe("the dock pane", function () {
    var notificationsLogPane;
    notificationsLogPane = null;
    beforeEach(function () {
      return (notificationsLogPane = lumine.workspace.paneForURI(
        NotificationsLog.prototype.getURI(),
      ));
    });
    return describe("when notifications:toggle-log is dispatched", function () {
      it("reveals the existing log immediately without moving focus", async function () {
        const dock = lumine.workspace.getBottomDock();
        const log = notificationsLogPane.itemForURI(NotificationsLog.prototype.getURI());
        dock.hide();
        const editor = await lumine.workspace.open();
        editor.getElement().focus();
        const focused = document.activeElement;
        lumine.commands.dispatch(workspaceElement, "notifications:toggle-log");
        assert.equal(dock.isVisible(), true);
        assert.equal(dock.getActivePaneItem(), log);
        assert.equal(document.activeElement, focused);
      });
      describe("when the pane is destroyed", function () {
        beforeEach(function () {
          return notificationsLogPane.destroyItems();
        });
        it("opens the pane", async () => {
          var notificationsLog;
          const paneItem = await lumine.workspace.toggle(NotificationsLog.prototype.getURI());
          notificationsLog = paneItem;

          return assert.notEqual(notificationsLog, undefined);
        });
        return describe("when notifications are displayed", function () {
          beforeEach(function () {
            return lumine.notifications.addSuccess("success");
          });
          return it("lists all notifications", async () => {
            await lumine.workspace.toggle(NotificationsLog.prototype.getURI());
            var notificationsLogContainer;
            notificationsLogContainer = workspaceElement.querySelector(".notifications-log-items");
            return assert.equal(notificationsLogContainer.childNodes.length, 1);
          });
        });
      });
      describe("when the pane is hidden", function () {
        beforeEach(function () {
          return lumine.workspace.hide(NotificationsLog.prototype.getURI());
        });
        return it("opens the pane", async () => {
          var notificationsLog;
          const paneItem = await lumine.workspace.toggle(NotificationsLog.prototype.getURI());
          notificationsLog = paneItem;

          return assert.notEqual(notificationsLog, undefined);
        });
      });
      return describe("when the pane is open", function () {
        beforeEach(async () => {
          await lumine.workspace.open(NotificationsLog.prototype.getURI());
        });
        return it("closes the pane", async () => {
          var notificationsLog;
          const paneItem = await lumine.workspace.toggle(NotificationsLog.prototype.getURI());
          notificationsLog = paneItem;

          return assert.equal(notificationsLog, undefined);
        });
      });
    });
  });
});

function isVisible(element) {
  return !!element && (element.offsetWidth !== 0 || element.offsetHeight !== 0);
}

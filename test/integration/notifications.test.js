const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");

const { Notification, Icon } = require("lumine");
const {
  generateFakeFetchResponses,
  generateException,
  finishNotificationClock,
} = require("../../spec/helper");
const fs = require("node:fs");
const path = require("node:path");
let NotificationElement, NotificationIssue, UserUtils;

describe("Notifications", function () {
  let activationPromise, workspaceElement;
  beforeEach(async (testContext) => {
    workspaceElement = lumine.views.getView(lumine.workspace);
    lumine.notifications.clear();
    activationPromise = lumine.packages.activatePackage("notifications");
    await activationPromise;
    NotificationElement = require("../../lib/notification-element");
    NotificationIssue = require("../../lib/notification-issue");
    UserUtils = require("../../lib/user-utilities");
    // Issue presentation must not depend on host tools such as systeminfo.
    testContext.mock.method(UserUtils, "getOSVersion", async () => "Microsoft Windows 11 Pro");
  });
  describe("when the package is activated", function () {
    return it("attaches an lumine-notifications element to the dom", function () {
      return assert.notEqual(workspaceElement.querySelector("lumine-notifications"), undefined);
    });
  });
  describe("when there are notifications before activation", function () {
    beforeEach(async () => {
      await Promise.resolve(lumine.packages.deactivatePackage("notifications"));
    });
    it("does not revive a message dismissed before the view was ready", async () => {
      const model = lumine.notifications.addInfo("Already closed");
      model.dismiss();
      await lumine.packages.activatePackage("notifications");
      assert.equal(model.isDismissed(), true);
      assert.equal(workspaceElement.querySelector("lumine-notification.info"), null);
    });
    return it("displays all non displayed notifications", async () => {
      var error, warning;
      warning = new Notification("warning", "Un-displayed warning");
      error = new Notification("error", "Displayed error");
      error.setDisplayed(true);
      lumine.notifications.addNotification(error);
      lumine.notifications.addNotification(warning);
      activationPromise = lumine.packages.activatePackage("notifications");
      await activationPromise;
      var notification, notificationContainer;
      notificationContainer = workspaceElement.querySelector("lumine-notifications");
      notification = notificationContainer.querySelector("lumine-notification.warning");
      assert.ok(notification instanceof HTMLElement);
      notification = notificationContainer.querySelector("lumine-notification.error");
      return assert.ok(!(notification instanceof HTMLElement));
    });
  });
  return describe("when notifications are added to lumine.notifications", function () {
    let testMocks, clock;
    function startNotificationClock() {
      clock = testMocks.timers;
      clock.enable({ apis: ["setTimeout"] });
    }
    afterEach(() => finishNotificationClock(clock));
    var notificationContainer;
    notificationContainer = null;
    beforeEach(async function (t) {
      testMocks = t.mock;
      clock = null;
      (await activationPromise).mainModule.initializeIfNotInitialized();
      notificationContainer = workspaceElement.querySelector("lumine-notifications");
      globalThis.attachToDOM(workspaceElement);
      return generateFakeFetchResponses(testMocks);
    });
    it("adds an lumine-notification element to the container with a class corresponding to the type", function () {
      var notification;
      assert.equal(notificationContainer.childNodes.length, 0);
      lumine.notifications.addSuccess("A message");
      notification = notificationContainer.querySelector("lumine-notification.success");
      assert.equal(notificationContainer.childNodes.length, 1);
      assert.ok(notification.classList.contains("success"));
      assert.equal(notification.querySelector(".message").textContent.trim(), "A message");
      assert.equal(isVisible(notification.querySelector(".meta")), false);
      lumine.notifications.addInfo("A message");
      assert.equal(notificationContainer.childNodes.length, 2);
      assert.notEqual(notificationContainer.querySelector("lumine-notification.info"), undefined);
      lumine.notifications.addWarning("A message");
      assert.equal(notificationContainer.childNodes.length, 3);
      assert.notEqual(
        notificationContainer.querySelector("lumine-notification.warning"),
        undefined,
      );
      lumine.notifications.addError("A message");
      assert.equal(notificationContainer.childNodes.length, 4);
      assert.notEqual(notificationContainer.querySelector("lumine-notification.error"), undefined);
      lumine.notifications.addFatalError("A message");
      assert.equal(notificationContainer.childNodes.length, 5);
      assert.notEqual(notificationContainer.querySelector("lumine-notification.fatal"), undefined);
      lumine.notifications.addHint("A message");
      assert.equal(notificationContainer.childNodes.length, 6);
      const hint = notificationContainer.querySelector("lumine-notification.hint");
      const icon = hint.querySelector(".notification-icon");
      assert.ok(icon.classList.contains("icon-light-bulb"));
      const iconProvider = lumine.icons.addProvider(
        {
          id: "notifications-spec",
          handles: ["name"],
          usesContext: true,
          iconFor(target) {
            return target.context === "notifications" && target.name === "light-bulb"
              ? Icon.classes(["icon-flame"])
              : null;
          },
        },
        { priority: 100 },
      );
      assert.ok(icon.classList.contains("icon-flame"));
      iconProvider.dispose();
      // Hints close automatically by default.
      return assert.ok(!hint.classList.contains("persistent"));
    });
    it("displays notification with a detail when a detail is specified", function () {
      var notification;
      lumine.notifications.addInfo("A message", {
        detail: "Some detail",
      });
      notification = notificationContainer.childNodes[0];
      assert.ok(notification.querySelector(".detail").textContent.includes("Some detail"));
      lumine.notifications.addInfo("A message", {
        detail: null,
      });
      notification = notificationContainer.childNodes[1];
      assert.equal(isVisible(notification.querySelector(".detail")), false);
      lumine.notifications.addInfo("A message", {
        detail: 1,
      });
      notification = notificationContainer.childNodes[2];
      assert.ok(notification.querySelector(".detail").textContent.includes("1"));
      lumine.notifications.addInfo("A message", {
        detail: {
          something: "ok",
        },
      });
      notification = notificationContainer.childNodes[3];
      assert.ok(notification.querySelector(".detail").textContent.includes("Object"));
      lumine.notifications.addInfo("A message", {
        detail: ["cats", "ok"],
      });
      notification = notificationContainer.childNodes[4];
      return assert.ok(notification.querySelector(".detail").textContent.includes("cats,ok"));
    });
    it("does not add the has-stack class if a stack is provided without any detail", function () {
      var notificationElement;
      lumine.notifications.addInfo("A message", {
        stack: "Some stack",
      });
      notificationElement = notificationContainer.querySelector("lumine-notification.info");
      return assert.ok(!notificationElement.classList.contains("has-stack"));
    });
    it("renders the message as sanitized markdown", function () {
      var notification;
      lumine.notifications.addInfo("test <b>html</b> <iframe>but sanitized</iframe>");
      notification = notificationContainer.childNodes[0];
      return assert.ok(
        notification.querySelector(".message").innerHTML.includes("test <b>html</b> "),
      );
    });
    it("keeps Markdown headings and literal diagnostic paths in separate fields", function () {
      const detail = [
        String.raw`Source: C:\Projects\[demo]\_draft`,
        String.raw`Destination: \\server\share\[copy]`,
        "",
        "ENOSPC: <unknown> &amp; `data` **unchanged**",
      ].join("\n");
      const model = lumine.notifications.addWarning("Failed to **copy**", { detail });
      const element = lumine.views.getView(model).element;
      assert.equal(element.querySelector(".message strong").textContent, "copy");
      const lines = [...element.querySelectorAll(".detail-content .line")];
      assert.equal(lines.map((line) => line.textContent).join("\n"), detail);
      assert.equal(
        lines.every((line) => line.children.length === 0),
        true,
      );
      assert.ok(lines[2].getBoundingClientRect().height > 0);
    });
    it("highlights literal details once on first expansion and leaves the stack plain", async (testContext) => {
      await lumine.packages.activatePackage("language-diff");
      const highlight = testContext.mock.method(lumine.tools, "highlightText");
      const detail = "+ <new> & **file**\n! changed\n- old/";
      const model = lumine.notifications.addInfo("Changes", {
        detail,
        detailCollapsed: true,
        detailGrammar: "source.diff",
        stack: "stack",
        persistent: true,
      });
      const view = lumine.views.getView(model);
      const toggle = view.element.querySelector(".detail-toggle");
      const content = view.element.querySelector(".detail-content");
      assert.equal(highlight.mock.callCount(), 0);
      toggle.click();
      assert.equal(content.querySelector(".line").textContent, "+ <new> & **file**");
      toggle.click();
      toggle.click();
      await view.getRenderPromise();
      assert.equal(highlight.mock.callCount(), 1);
      assert.notEqual(content.querySelector(".syntax--inserted"), null);
      assert.notEqual(content.querySelector(".syntax--changed"), null);
      assert.notEqual(content.querySelector(".syntax--deleted"), null);
      assert.equal(content.querySelector("new"), null);
      const area = view.element.querySelector(".detail");
      assert.equal(area.scrollWidth, area.clientWidth);
      assert.equal(area.scrollHeight, area.clientHeight);
      assert.equal(Array.from(content.children, (line) => line.textContent).join("\n"), detail);
      assert.equal(view.element.querySelector(".stack-container .line").children.length, 0);
    });

    it("highlights initially visible details and falls back to plain text for missing grammars", async () => {
      await lumine.packages.activatePackage("language-json");
      for (const grammar of ["source.json", "source.missing"]) {
        const model = lumine.notifications.addInfo(grammar, {
          detail: '{"key":"<b>value</b>"}',
          detailGrammar: grammar,
        });
        const view = lumine.views.getView(model);
        await view.getRenderPromise();
        const content = view.element.querySelector(".detail-content");
        assert.equal(content.textContent, model.getDetail());
        assert.equal(content.querySelector("b"), null);
        assert.equal(content.classList.contains("editor-colors"), grammar === "source.json");
      }
    });

    it("cancels pending detail highlighting when the notification is removed", (testContext) => {
      startNotificationClock();
      const pendingResult = new Promise(() => {});
      const highlight = testContext.mock.method(lumine.tools, "highlightText", () => pendingResult);
      const model = lumine.notifications.addSuccess("Changes", {
        detail: "+ new",
        detailGrammar: "source.diff",
        persistent: true,
      });
      const { signal } = highlight.mock.calls.at(-1).arguments[2];
      model.dismiss();
      clock.tick(NotificationElement.prototype.animationDuration);
      assert.equal(signal.aborted, true);
    });

    it("opens ordinary details by default and lets the user collapse them", function () {
      const model = lumine.notifications.addWarning("Cannot open the project.", {
        detail: "The directory is unavailable.",
        persistent: true,
      });
      const { element } = lumine.views.getView(model);
      const detail = element.querySelector(".detail");
      const toggle = element.querySelector("button.detail-toggle");

      assert.equal(isVisible(toggle), true);
      assert.ok(toggle.classList.contains("icon-button"));
      assert.ok(!toggle.classList.contains("btn"));
      assert.ok(toggle.querySelector(".notification-icon").classList.contains("icon-alert"));
      assert.equal(toggle.textContent.trim(), "");
      assert.equal(toggle.getAttribute("aria-label"), "Hide details");
      assert.equal(toggle.title, "Hide details");
      assert.equal(toggle.getAttribute("aria-expanded"), "true");
      assert.equal(isVisible(detail), true);

      toggle.click();

      assert.equal(toggle.getAttribute("aria-label"), "Show details");
      assert.equal(toggle.title, "Show details");
      assert.equal(toggle.getAttribute("aria-expanded"), "false");
      assert.equal(isVisible(detail), false);
    });
    it("has no visible detail control without detail to show", function () {
      const options = [{}, { detail: null }, { detail: "", detailCollapsed: true }];

      for (const [index, option] of options.entries()) {
        const model = lumine.notifications.addInfo(`No details ${index + 1}.`, option);
        const { element } = lumine.views.getView(model);
        assert.equal(isVisible(element.querySelector("button.detail-toggle")), false);
        assert.equal(isVisible(element.querySelector(".detail")), false);
      }
    });
    it("keeps a collapsed notification the same height as its summary alone", function () {
      startNotificationClock();
      const summary = "Could not delete a file.";
      const plain = lumine.notifications.addWarning(summary, { persistent: true });
      const summaryHeight = lumine.views.getView(plain).element.offsetHeight;
      plain.dismiss();
      clock.tick(NotificationElement.prototype.animationDuration);

      const model = lumine.notifications.addWarning(summary, {
        detail: "The file is in use.",
        detailCollapsed: true,
        persistent: true,
      });
      const { element } = lumine.views.getView(model);

      assert.equal(isVisible(element.querySelector("button.detail-toggle")), true);
      assert.equal(element.offsetHeight, summaryHeight);
    });
    it("reveals literal details in a scrollable area on demand", function () {
      const directory = String.raw`C:\Results\[case]`;
      const longName = "a".repeat(200);
      const lines = Array.from(
        { length: 60 },
        (_, index) => `${directory}\\${longName}-${index}.cdb`,
      );
      const model = lumine.notifications.addWarning("Could not delete 60 files.", {
        detail: lines.join("\n"),
        detailCollapsed: true,
        persistent: true,
      });
      const element = lumine.views.getView(model).element;
      const detail = element.querySelector(".detail");
      const toggle = element.querySelector("button.detail-toggle");
      const width = element.offsetWidth;

      assert.equal(isVisible(toggle), true);
      assert.equal(toggle.getAttribute("aria-label"), "Show details");
      assert.equal(toggle.getAttribute("aria-expanded"), "false");
      assert.equal(toggle.getAttribute("aria-controls"), detail.id);
      assert.equal(isVisible(detail), false);

      toggle.focus();
      toggle.click();

      assert.equal(isVisible(toggle), true);
      assert.equal(toggle.ownerDocument.activeElement, toggle);
      assert.equal(toggle.getAttribute("aria-label"), "Hide details");
      assert.equal(toggle.getAttribute("aria-expanded"), "true");
      assert.equal(isVisible(detail), true);
      assert.equal(element.offsetWidth, width);
      assert.ok(detail.scrollHeight > detail.clientHeight);
      assert.equal(detail.scrollWidth, detail.clientWidth);
      assert.deepEqual(
        [...detail.querySelectorAll(".line")].map((line) => line.textContent),
        lines,
      );

      toggle.click();

      assert.equal(toggle.ownerDocument.activeElement, toggle);
      assert.equal(toggle.getAttribute("aria-expanded"), "false");
      assert.equal(isVisible(detail), false);
    });
    describe("when a persistent notification is added", function () {
      it("is removed when Notification::dismiss() is called", function () {
        startNotificationClock();
        var notification, notificationElement;
        notification = lumine.notifications.addSuccess("A message", {
          persistent: true,
        });
        notificationElement = notificationContainer.querySelector("lumine-notification.success");
        assert.equal(notificationContainer.childNodes.length, 1);
        notification.dismiss();
        clock.tick(NotificationElement.prototype.visibilityDuration);
        assert.ok(notificationElement.classList.contains("remove"));
        clock.tick(NotificationElement.prototype.animationDuration);
        return assert.equal(notificationContainer.childNodes.length, 0);
      });
      it("is removed when the close icon is clicked", async () => {
        globalThis.attachToDOM(workspaceElement);
        await lumine.workspace.open();
        startNotificationClock();
        var notificationElement;
        lumine.notifications.addSuccess("A message", {
          persistent: true,
        });
        notificationElement = notificationContainer.querySelector("lumine-notification.success");
        assert.equal(notificationContainer.childNodes.length, 1);
        notificationElement.focus();
        notificationElement.querySelector(".close.icon").click();
        clock.tick(NotificationElement.prototype.visibilityDuration);
        assert.ok(notificationElement.classList.contains("remove"));
        clock.tick(NotificationElement.prototype.animationDuration);
        return assert.equal(notificationContainer.childNodes.length, 0);
      });
      it("returns focus to the editor when its native close button is activated", async () => {
        globalThis.attachToDOM(workspaceElement);
        const editor = await lumine.workspace.open();
        const model = lumine.notifications.addSuccess("Keyboard dismissal", {
          persistent: true,
        });
        const element = notificationContainer.querySelector("lumine-notification.success");
        const close = element.querySelector(".close");
        assert.equal(close.tagName, "BUTTON");
        assert.ok(!close.classList.contains("icon-button"));
        assert.equal(close.getAttribute("aria-label"), "Dismiss notification");
        close.focus();
        assert.equal(close.contains(document.activeElement), true);
        close.click();
        assert.equal(model.isDismissed(), true);
        assert.equal(editor.getElement().contains(document.activeElement), true);
      });
      it("keeps an automatic notification open when an action receives keyboard focus", () => {
        startNotificationClock();
        globalThis.attachToDOM(workspaceElement);
        const model = lumine.notifications.addSuccess("Read [details](https://example.com)");
        const element = notificationContainer.querySelector("lumine-notification.success");
        element.querySelector(".message a").focus();
        assert.equal(model.isPersistent(), true);
        clock.tick(NotificationElement.prototype.visibilityDuration);
        assert.ok(!element.classList.contains("remove"));
      });
      it("is removed when core:cancel is triggered", function () {
        startNotificationClock();
        var notificationElement;
        lumine.notifications.addSuccess("A message", {
          persistent: true,
        });
        notificationElement = notificationContainer.querySelector("lumine-notification.success");
        assert.equal(notificationContainer.childNodes.length, 1);
        lumine.commands.dispatch(workspaceElement, "core:cancel");
        clock.tick(NotificationElement.prototype.visibilityDuration * 3);
        assert.ok(notificationElement.classList.contains("remove"));
        clock.tick(NotificationElement.prototype.animationDuration * 3);
        return assert.equal(notificationContainer.childNodes.length, 0);
      });
      return it("focuses the active pane only if the dismissed notification has focus", async () => {
        globalThis.attachToDOM(workspaceElement);
        await lumine.workspace.open();
        startNotificationClock();
        var notification1, notificationElement2;
        notification1 = lumine.notifications.addSuccess("First message", {
          persistent: true,
        });
        lumine.notifications.addError("Second message", {
          persistent: true,
        });
        notificationElement2 = notificationContainer.querySelector("lumine-notification.error");
        assert.equal(notificationContainer.childNodes.length, 2);
        notificationElement2.focus();
        notification1.dismiss();
        clock.tick(NotificationElement.prototype.visibilityDuration);
        clock.tick(NotificationElement.prototype.animationDuration);
        assert.equal(notificationContainer.childNodes.length, 1);
        assert.equal(notificationElement2.contains(document.activeElement), true);
        notificationElement2.querySelector(".close.icon").click();
        clock.tick(NotificationElement.prototype.visibilityDuration);
        clock.tick(NotificationElement.prototype.animationDuration);
        assert.equal(notificationContainer.childNodes.length, 0);
        return assert.equal(
          lumine.views
            .getView(lumine.workspace.getActiveTextEditor())
            .contains(document.activeElement),
          true,
        );
      });
    });
    describe("when an autoclose notification is added", function () {
      let model, notification, now;
      beforeEach(function (t) {
        now = 0;
        t.mock.method(performance, "now", () => now);
        startNotificationClock();
        model = lumine.notifications.addSuccess("A message");
        notification = notificationContainer.querySelector("lumine-notification.success");
      });
      it("retires a suppressed duplicate and shows the message again after clearing", () => {
        const duplicate = new Notification("success", model.getMessage());
        duplicate.timestamp = model.getTimestamp();
        lumine.notifications.addNotification(duplicate);
        assert.equal(duplicate.isDismissed(), true);
        assert.equal(model.isDismissed(), false);
        assert.equal(notificationContainer.children.length, 1);
        lumine.notifications.clear();
        clock.tick(NotificationElement.prototype.animationDuration);
        const next = new Notification("success", model.getMessage());
        next.timestamp = model.getTimestamp();
        lumine.notifications.addNotification(next);
        assert.equal(next.isDismissed(), false);
        assert.equal(notificationContainer.firstElementChild, lumine.views.getView(next).element);
      });
      it("pauses on hover and resumes only the time left across repeated visits", (t) => {
        const dismissed = t.mock.fn();
        model.onDidDismiss(dismissed);
        const advance = (ms) => {
          now += ms;
          clock.tick(ms);
        };
        for (const elapsed of [1500, 1000]) {
          advance(elapsed);
          notification.dispatchEvent(new MouseEvent("mouseenter"));
          advance(6000);
          assert.equal(model.isPersistent(), false);
          assert.equal(model.isDismissed(), false);
          notification.dispatchEvent(new MouseEvent("mouseleave"));
        }
        advance(2499);
        assert.equal(model.isDismissed(), false);
        advance(1);
        assert.equal(model.isDismissed(), true);
        assert.equal(dismissed.mock.callCount(), 1);
        assert.ok(notification.classList.contains("remove"));
      });
      it("closes on the first click without pinning or starting a second timeout", (t) => {
        const dismissed = t.mock.fn();
        model.onDidDismiss(dismissed);
        notification.dispatchEvent(new MouseEvent("mouseenter"));
        const close = notification.querySelector(".close");
        close.focus();
        assert.equal(getComputedStyle(close).opacity, "1");
        close.click();
        assert.equal(model.isDismissed(), true);
        assert.equal(model.isPersistent(), false);
        notification.dispatchEvent(new MouseEvent("mouseleave"));
        clock.tick(6000);
        assert.equal(notification.parentElement, null);
        assert.equal(dismissed.mock.callCount(), 1);
      });
      it("waits for both keyboard focus and the pointer to leave", () => {
        const close = notification.querySelector(".close");
        notification.dispatchEvent(new MouseEvent("mouseenter"));
        close.focus();
        notification.dispatchEvent(new MouseEvent("mouseleave"));
        clock.tick(6000);
        assert.equal(model.isDismissed(), false);
        close.blur();
        clock.tick(5000);
        assert.equal(model.isDismissed(), true);
      });
      it("shows a persistent copy alongside a temporary message and closes both", () => {
        const other = lumine.notifications.addSuccess("A message", { persistent: true });
        const view = lumine.views.getView(other).element;
        assert.equal(view.parentElement, notificationContainer);
        assert.equal(getComputedStyle(view.querySelector(".close")).opacity, "1");
        notification.querySelector(".close-all").click();
        assert.equal(model.isDismissed(), true);
        assert.equal(other.isDismissed(), true);
      });
      it("closes and removes the message after a given amount of time", function () {
        assert.ok(!notification.classList.contains("remove"));
        clock.tick(NotificationElement.prototype.visibilityDuration);
        assert.ok(notification.classList.contains("remove"));
        assert.equal(notificationContainer.childNodes.length, 1);
        clock.tick(NotificationElement.prototype.animationDuration);
        return assert.equal(notificationContainer.childNodes.length, 0);
      });
      return describe("when the notification is clicked", function () {
        beforeEach(function () {
          notification.dispatchEvent(new MouseEvent("mouseenter"));
          notification.querySelector(".message").click();
          notification.dispatchEvent(new MouseEvent("mouseleave"));
        });
        it("makes the notification persistent", function () {
          assert.ok(notification.classList.contains("persistent"));
          clock.tick(NotificationElement.prototype.visibilityDuration);
          return assert.ok(!notification.classList.contains("remove"));
        });
        return it("removes the notification when dismissed", function () {
          model.dismiss();
          return assert.ok(notification.classList.contains("remove"));
        });
      });
    });
    describe("when the default timeout setting is changed", function () {
      var notification;
      notification = [][0];
      beforeEach(function () {
        startNotificationClock();
        lumine.config.set("notifications.defaultTimeout", 1000);
        lumine.notifications.addSuccess("A message");
        return (notification = notificationContainer.querySelector("lumine-notification.success"));
      });
      return it("uses the setting value for the autoclose timeout", function () {
        assert.ok(!notification.classList.contains("remove"));
        clock.tick(1000);
        return assert.ok(notification.classList.contains("remove"));
      });
    });
    describe("when the `description` option is used", function () {
      return it("displays the description text in the .description element", function () {
        var notification;
        lumine.notifications.addSuccess("A message", {
          description: "This is [a link](https://example.com)",
        });
        notification = notificationContainer.querySelector("lumine-notification.success");
        assert.ok(notification.classList.contains("has-description"));
        assert.equal(isVisible(notification.querySelector(".meta")), true);
        assert.equal(
          notification.querySelector(".description").textContent.trim(),
          "This is a link",
        );
        return assert.equal(
          notification.querySelector(".description a").href,
          "https://example.com/",
        );
      });
    });
    describe("when the `buttons` options is used", function () {
      it("allows an action to dismiss its transient notification before click bubbling", function () {
        startNotificationClock();
        const notification = lumine.notifications.addInfo("Completed action", {
          buttons: [
            {
              text: "Open result",
              onDidClick(event) {
                event.stopPropagation();
                assert.equal(notification.isPersistent(), true);
                notification.dismiss();
                assert.equal(notification.isDismissed(), true);
              },
            },
          ],
        });
        const element = lumine.views.getView(notification).element;
        const untouched = lumine.notifications.addInfo("Another completed action", {
          buttons: [{ text: "Open another result" }],
        });
        const untouchedElement = lumine.views.getView(untouched).element;
        assert.equal(notification.isPersistent(), false);
        assert.equal(untouched.isPersistent(), false);
        element.querySelector(".btn-toolbar .btn").click();
        assert.equal(notification.isDismissed(), true);
        assert.ok(element.classList.contains("remove"));
        assert.ok(!untouchedElement.classList.contains("remove"));
        assert.equal(untouched.isPersistent(), false);
        clock.tick(NotificationElement.prototype.animationDuration);
        assert.equal(element.parentElement, null);
        assert.equal(untouchedElement.parentElement, notificationContainer);
        clock.tick(NotificationElement.prototype.visibilityDuration);
        assert.ok(untouchedElement.classList.contains("remove"));
        clock.tick(NotificationElement.prototype.animationDuration);
        assert.equal(untouchedElement.parentElement, null);
      });
      it("displays the buttons in the .description element", function () {
        var btnOne, btnTwo, clicked, notification;
        clicked = [];
        lumine.notifications.addSuccess("A message", {
          buttons: [
            {
              text: "Button One",
              title: "Explain the first action.",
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
        notification = notificationContainer.querySelector("lumine-notification.success");
        assert.ok(notification.classList.contains("has-buttons"));
        assert.equal(isVisible(notification.querySelector(".meta")), true);
        btnOne = notification.querySelector(".btn-one");
        btnTwo = notification.querySelector(".btn-two");
        assert.ok(btnOne.classList.contains("btn-success"));
        assert.equal(btnOne.textContent, "Button One");
        assert.equal(btnOne.title, "Explain the first action.");
        assert.ok(btnTwo.classList.contains("btn-success"));
        assert.equal(btnTwo.textContent, "Button Two");
        assert.equal(btnTwo.hasAttribute("title"), false);
        btnTwo.click();
        btnOne.click();
        return assert.deepEqual(clicked, ["two", "one"]);
      });
      return it("lets a button name its own variant instead of the notification's", function () {
        var accented, plain, notification;
        lumine.notifications.addInfo("A message", {
          buttons: [{ text: "Yes", className: "btn-primary" }, { text: "No" }],
        });
        notification = notificationContainer.querySelector("lumine-notification.info");
        accented = notification.querySelector(".btn-primary");
        plain = notification.querySelectorAll(".btn-toolbar .btn")[1];
        assert.equal(accented.textContent, "Yes");
        assert.ok(!accented.classList.contains("btn-info"));
        assert.equal(plain.textContent, "No");
        return assert.ok(plain.classList.contains("btn-info"));
      });
    });
    return describe("when an exception is thrown", function () {
      var fatalError, issueBody, issueTitle, ref2;
      ((ref2 = []),
        (notificationContainer = ref2[0]),
        (fatalError = ref2[1]),
        (issueTitle = ref2[2]),
        (issueBody = ref2[3]));
      describe("when the editor is in dev mode", function () {
        beforeEach(function (testContext) {
          testContext.mock.method(lumine.window, "isDevMode", () => true);
          generateException();
          notificationContainer = workspaceElement.querySelector("lumine-notifications");
          return (fatalError = notificationContainer.querySelector("lumine-notification.fatal"));
        });
        return it("does not display a notification", function () {
          assert.equal(notificationContainer.childNodes.length, 0);
          return assert.equal(fatalError, null);
        });
      });
      describe("when the exception has no core or package paths in the stack trace", function () {
        return it("does not display a notification", (testContext) => {
          lumine.notifications.clear();
          testContext.mock.method(lumine.window, "isDevMode", () => false);
          const handler = testContext.mock.fn();
          const subscription = lumine.runtime.onWillThrowError(handler);
          testContext.after(() => subscription.dispose());
          const error = new Error("foo is not bar");
          error.stack =
            "FakeError: foo is not bar\n    at blah.fakeFunc (directory/fakefile.js:1:25)";
          window.onerror.call(window, "Uncaught Error", "directory/fakefile.js", 1, 25, error);
          assert.equal(handler.mock.callCount(), 1);
          assert.equal(lumine.notifications.getNotifications().length, 0);
        });
      });
      it("keeps the exception identity and literal details after shortening its heading", async (testContext) => {
        testContext.mock.method(lumine.window, "isDevMode", () => false);
        const message =
          String.raw`Error: Cannot open C:\Projects\[demo]\_draft <unknown>` + " ````";
        const error = new Error(message);
        window.onerror.call(window, message, "/dev/null", 2, 3, error);
        const model = lumine.notifications.getNotifications().at(-1);
        const view = lumine.views.getView(model);
        await view.getRenderPromise();
        assert.equal(model.getMessage(), "Unexpected error");
        assert.equal(model.getOptions().reportTitle, message);
        const detail = `${message}\n\nLocation: /dev/null:2`;
        const lines = [...view.element.querySelectorAll(".detail-content .line")];
        assert.equal(lines.map((line) => line.textContent).join("\n"), detail);
        assert.equal(isVisible(view.element.querySelector(".detail")), true);
        assert.equal(isVisible(view.element.querySelector(".stack-container")), false);
        const issueTitle = view.issue.getIssueTitle();
        assert.ok(issueTitle.includes("Cannot open"));
        assert.notEqual(issueTitle, "Unexpected error");
        assert.equal(new URL(view.issue.getIssueUrl()).searchParams.get("title"), issueTitle);
        const search = new URL(fetch.mock.calls.at(-1).arguments[0]);
        assert.ok(search.searchParams.get("q").includes(issueTitle));
        const template = document.createElement("template");
        template.innerHTML = lumine.tools.markdown.render(await view.issue.getIssueBody());
        const diagnostic = [...template.content.querySelectorAll("pre > code")].find((code) =>
          code.textContent.startsWith(message),
        );
        assert.notEqual(diagnostic, undefined);
        assert.ok(diagnostic.textContent.includes(detail));
      });
      it("reports an exception without a source URL or stack", async (testContext) => {
        testContext.mock.method(lumine.window, "isDevMode", () => false);
        const message = String.raw`Error: Unable to open C:\Projects\[demo]`;
        window.onerror.call(window, message, "", 0, 0, { message });
        const model = lumine.notifications.getNotifications().at(-1);
        const view = lumine.views.getView(model);
        await view.getRenderPromise();
        assert.equal(model.getMessage(), "Unexpected error");
        assert.equal(model.getDetail(), message);
        assert.equal(view.issue.getPackageName(), undefined);
        assert.ok((await view.issue.getIssueBody()).includes(message));
        assert.ok(
          view.element
            .querySelector(".btn-issue")
            .href.includes("https://github.com/lumine-code/lumine/issues/new"),
        );
      });
      describe("when the message contains a newline", function () {
        return it("removes the newline when generating the issue title", async () => {
          var message;
          message =
            "Uncaught Error: Cannot read property 'object' of undefined\nTypeError: Cannot read property 'object' of undefined";
          lumine.notifications.addFatalError(message);
          notificationContainer = workspaceElement.querySelector("lumine-notifications");
          fatalError = notificationContainer.querySelector("lumine-notification.fatal");
          await fatalError.getRenderPromise();
          issueTitle = fatalError.issue.getIssueTitle();

          assert.ok(!issueTitle.includes("\n"));
          return assert.equal(
            issueTitle,
            "Uncaught Error: Cannot read property 'object' of undefinedTypeError: Cannot read property 'objec...",
          );
        });
      });
      describe("when the message contains continguous newlines", function () {
        return it("removes the newlines when generating the issue title", async () => {
          var message;
          message = "Uncaught Error: Cannot do the thing\n\nSuper sorry about this";
          lumine.notifications.addFatalError(message);
          notificationContainer = workspaceElement.querySelector("lumine-notifications");
          fatalError = notificationContainer.querySelector("lumine-notification.fatal");
          await fatalError.getRenderPromise();
          issueTitle = fatalError.issue.getIssueTitle();

          return assert.equal(
            issueTitle,
            "Uncaught Error: Cannot do the thingSuper sorry about this",
          );
        });
      });
      describe("when there are multiple packages in the stack trace", function () {
        beforeEach(function (testContext) {
          var detail, stack;
          stack =
            "TypeError: undefined is not a function\n  at Object.module.exports.Pane.promptToSaveItem [as defaultSavePrompt] (/Applications/Lumine.app/Contents/Resources/app/src/pane.js:490:23)\n  at Pane.promptToSaveItem (/Users/someguy/.lumine/packages/save-session/lib/save-prompt.coffee:21:15)\n  at Pane.module.exports.Pane.destroyItem (/Applications/Lumine.app/Contents/Resources/app/src/pane.js:442:18)\n  at HTMLDivElement.<anonymous> (/Applications/Lumine.app/Contents/Resources/app/node_modules/tabs/lib/tab-bar-view.js:174:22)\n  at space-pen-ul.jQuery.event.dispatch (/Applications/Lumine.app/Contents/Resources/app/node_modules/archive-view/node_modules/legacy-views/node_modules/space-pen/vendor/jquery.js:4676:9)\n  at space-pen-ul.elemData.handle (/Applications/Lumine.app/Contents/Resources/app/node_modules/archive-view/node_modules/legacy-views/node_modules/space-pen/vendor/jquery.js:4360:46)";
          detail = "ok";
          lumine.notifications.addFatalError("TypeError: undefined", {
            detail: detail,
            stack: stack,
          });
          notificationContainer = workspaceElement.querySelector("lumine-notifications");
          fatalError = notificationContainer.querySelector("lumine-notification.fatal");
          testContext.mock.method(lumine.packages, "getLoadedPackages", () => [
            { name: "save-session", path: "/Users/someguy/.lumine/packages/save-session" },
            {
              name: "tabs",
              path: "/Applications/Lumine.app/Contents/Resources/app/node_modules/tabs",
            },
          ]);
        });
        return it("chooses the first package in the trace", function () {
          return assert.equal(fatalError.issue.getPackageName(), "save-session");
        });
      });
      describe("when an exception is thrown from a package", function () {
        beforeEach(function (testContext) {
          issueTitle = null;
          issueBody = null;
          testContext.mock.method(lumine.window, "isDevMode", () => false);
          generateFakeFetchResponses(testMocks);
          testContext.mock.method(UserUtils, "getPackageVersionShippedWithLumine", function () {
            return "0.0.0";
          });
          generateException();
          notificationContainer = workspaceElement.querySelector("lumine-notifications");
          return (fatalError = notificationContainer.querySelector("lumine-notification.fatal"));
        });
        it("displays a fatal error with the package name in the error", async () => {
          await fatalError.getRenderPromise();
          issueTitle = fatalError.issue.getIssueTitle();
          await fatalError.issue.getIssueBody().then(function (result) {
            return (issueBody = result);
          });

          var button;
          assert.equal(notificationContainer.childNodes.length, 1);
          assert.ok(fatalError.classList.contains("persistent"));
          assert.ok(fatalError.innerHTML.includes("ReferenceError: a is not defined"));
          assert.ok(
            fatalError.innerHTML.includes(
              '<a href="https://github.com/lumine-code/notifications">notifications package</a>',
            ),
          );
          assert.equal(fatalError.issue.getPackageName(), "notifications");
          button = fatalError.querySelector(".btn");
          assert.ok(button.textContent.includes("Open issue on the notifications package"));
          assert.ok(issueTitle.includes("$LUMINE_HOME"));
          assert.ok(!issueTitle.includes(process.env.LUMINE_HOME));
          assert.match(issueBody, /Lumine\*\*: [0-9].[0-9]+.[0-9]+/gi);
          assert.doesNotMatch(issueBody, /Unknown/gi);
          assert.ok(issueBody.includes("ReferenceError: a is not defined"));
          assert.ok(
            issueBody.includes(
              "Thrown From**: [notifications](https://github.com/lumine-code/notifications) package ",
            ),
          );
          return assert.ok(issueBody.includes("### Non-Core Packages"));
        });
        it("keeps the issue URL short and the full report out of it", async () => {
          await fatalError.getRenderPromise();
          const button = fatalError.querySelector(".btn-issue");
          const issueUrl = new URL(button.getAttribute("href"));

          assert.equal(
            issueUrl.origin + issueUrl.pathname,
            "https://github.com/lumine-code/notifications/issues/new",
          );
          assert.ok(issueUrl.searchParams.get("title").includes("ReferenceError"));
          assert.ok(issueUrl.searchParams.get("body").includes("paste it here"));
          assert.ok(issueUrl.href.length < 500);
          assert.ok(!issueUrl.href.includes("Non-Core+Packages"));
          assert.equal(window.fetch.mock.callCount(), 1);
        });
        it("copies the full error report independently", async (testContext) => {
          await fatalError.getRenderPromise();
          const issueBody = await fatalError.issue.getIssueBody();
          testContext.mock.method(
            lumine.clipboard,
            "write",
            globalThis.mockResult.value(Promise.resolve()),
          );
          testContext.mock.method(lumine.notifications, "addSuccess", () => {});

          fatalError.querySelector(".btn-copy-report").click();
          await conditionPromise(() => lumine.notifications.addSuccess.mock.callCount() > 0);

          globalThis.assertCalledWith(lumine.clipboard.write, issueBody);
          globalThis.assertCalledWith(
            lumine.notifications.addSuccess,
            "Error report copied to the clipboard.",
          );
        });
        it("warns when the error report cannot be copied", async (testContext) => {
          await fatalError.getRenderPromise();
          const error = new Error("clipboard unavailable");
          testContext.mock.method(lumine.clipboard, "write", () => Promise.reject(error));
          testContext.mock.method(lumine.notifications, "addWarning", () => {});

          const unhandledRejections = [];
          const onUnhandledRejection = (event) => unhandledRejections.push(event.reason);
          window.addEventListener("unhandledrejection", onUnhandledRejection);
          try {
            fatalError.querySelector(".btn-copy-report").click();
            await conditionPromise(() => lumine.notifications.addWarning.mock.callCount() > 0);
            // Let Chromium report any late rejection independently of the mocked notification clock.
            await globalThis.timeoutPromise(100);

            assert.deepEqual(unhandledRejections, []);
            globalThis.assertCalledWith(
              lumine.notifications.addWarning,
              "Unable to copy the error report.",
              { detail: error.message, persistent: true },
            );
          } finally {
            window.removeEventListener("unhandledrejection", onUnhandledRejection);
          }
        });
        return it("standardizes platform separators on #win32", async () => {
          await fatalError.getRenderPromise();
          issueTitle = fatalError.issue.getIssueTitle();

          assert.ok(issueTitle.includes(path.posix.sep));
          return assert.ok(!issueTitle.includes(path.win32.sep));
        });
      });
      describe("when an exception contains the user's home directory", function () {
        beforeEach(function (testContext) {
          var e, errMsg, home;
          issueTitle = null;
          testContext.mock.method(lumine.window, "isDevMode", () => false);
          generateFakeFetchResponses(testMocks);
          try {
            // eslint-disable-next-line no-undef -- intentional ReferenceError for the test
            a + 1;
          } catch (error1) {
            e = error1;
            home = process.platform === "win32" ? process.env.USERPROFILE : process.env.HOME;
            errMsg = e.toString() + " in " + home + path.sep + "somewhere";
            window.onerror.call(window, errMsg, "/dev/null", 2, 3, e);
          }
          notificationContainer = workspaceElement.querySelector("lumine-notifications");
          return (fatalError = notificationContainer.querySelector("lumine-notification.fatal"));
        });
        return it("replaces the directory with a ~", async () => {
          await fatalError.getRenderPromise();
          issueTitle = fatalError.issue.getIssueTitle();

          assert.ok(issueTitle.includes("~"));
          if (process.platform === "win32") {
            return assert.ok(!issueTitle.includes(process.env.USERPROFILE));
          } else {
            return assert.ok(!issueTitle.includes(process.env.HOME));
          }
        });
      });
      describe("when an exception is thrown from a linked package", function () {
        beforeEach(function (testContext) {
          var detail, message, packageDir, packagesDir, stack;
          testContext.mock.method(lumine.window, "isDevMode", () => false);
          generateFakeFetchResponses(testMocks);
          // Resolve the temp directory to its real path: on macOS the temp
          // root is itself a symlink (/var -> /private/var), which would make
          // the package-name lookup miss the realpathed stack frames.
          packagesDir = path.join(
            fs.realpathSync(globalThis.createTempDirectory("lumine-packages-")),
            ".lumine",
            "packages",
          );
          lumine.packages.packageDirPaths.push(packagesDir);
          packageDir = path.join(packagesDir, "..", "..", "github", "linked-package");
          fs.mkdirSync(packagesDir, { recursive: true });
          fs.symlinkSync(packageDir, path.join(packagesDir, "linked-package"), "junction");
          fs.mkdirSync(packageDir, { recursive: true });
          fs.writeFileSync(
            path.join(packageDir, "package.json"),
            '{\n  "name": "linked-package",\n  "version": "1.0.0",\n  "repository": "https://github.com/lumine-code/lumine"\n}',
          );
          lumine.packages.enablePackage("linked-package");
          // Build the fake stack from the loaded package's own path — that is
          // the canonical form real crash stacks contain, and the only form
          // guaranteed to match the resolver (on macOS the temp dir has both
          // /var and /private/var spellings).
          var loadedPackagePath = lumine.packages.getLoadedPackage("linked-package").path;
          stack =
            "ReferenceError: path is not defined\n  at Object.module.exports.LinkedPackage.wow (" +
            path.join(loadedPackagePath, "linked-package.coffee") +
            ":29:15)\n  at lumine-workspace.subscriptions.add.lumine.commands.add.linked-package:wow (" +
            path.join(loadedPackagePath, "linked-package.coffee") +
            ":18:102)\n  at CommandRegistry.module.exports.CommandRegistry.handleCommandEvent (/Applications/Lumine.app/Contents/Resources/app/src/command-registry.js:238:29)\n  at /Applications/Lumine.app/Contents/Resources/app/src/command-registry.js:3:61\n  at CommandPaletteView.module.exports.CommandPaletteView.confirmed (/Applications/Lumine.app/Contents/Resources/app/node_modules/command-palette/lib/command-palette-view.js:159:32)";
          detail = "At " + path.join(loadedPackagePath, "linked-package.coffee") + ":41";
          message = "Uncaught ReferenceError: path is not defined";
          lumine.notifications.addFatalError(message, {
            stack: stack,
            detail: detail,
            persistent: true,
          });
          notificationContainer = workspaceElement.querySelector("lumine-notifications");
          return (fatalError = notificationContainer.querySelector("lumine-notification.fatal"));
        });
        return it("displays a fatal error with the package name in the error", async () => {
          await fatalError.getRenderPromise();
          assert.equal(notificationContainer.childNodes.length, 1);
          assert.ok(fatalError.classList.contains("persistent"));
          assert.ok(fatalError.innerHTML.includes("Uncaught ReferenceError: path is not defined"));
          assert.ok(
            fatalError.innerHTML.includes(
              '<a href="https://github.com/lumine-code/lumine">linked-package package</a>',
            ),
          );
          return assert.equal(fatalError.issue.getPackageName(), "linked-package");
        });
      });
      describe("when an exception is thrown from an unloaded package", function () {
        beforeEach(function (testContext) {
          var detail, message, packageDir, packagesDir, stack;
          testContext.mock.method(lumine.window, "isDevMode", () => false);
          generateFakeFetchResponses(testMocks);
          packagesDir = globalThis.createTempDirectory("lumine-packages-");
          lumine.packages.packageDirPaths.push(path.join(packagesDir, ".lumine", "packages"));
          packageDir = path.join(packagesDir, ".lumine", "packages", "unloaded");
          fs.mkdirSync(packageDir, { recursive: true });
          fs.writeFileSync(
            path.join(packageDir, "package.json"),
            '{\n  "name": "unloaded",\n  "version": "1.0.0",\n  "repository": "https://github.com/lumine-code/lumine"\n}',
          );
          stack = "Error\n  at " + path.join(packageDir, "index.js") + ":1:1";
          detail = "ReferenceError: unloaded error";
          message = "Error";
          lumine.notifications.addFatalError(message, {
            stack: stack,
            detail: detail,
            persistent: true,
          });
          notificationContainer = workspaceElement.querySelector("lumine-notifications");
          return (fatalError = notificationContainer.querySelector("lumine-notification.fatal"));
        });
        return it("displays a fatal error with the package name in the error", async () => {
          await fatalError.getRenderPromise();
          assert.equal(notificationContainer.childNodes.length, 1);
          assert.ok(fatalError.classList.contains("persistent"));
          assert.ok(fatalError.innerHTML.includes("ReferenceError: unloaded error"));
          assert.ok(
            fatalError.innerHTML.includes(
              '<a href="https://github.com/lumine-code/lumine">unloaded package</a>',
            ),
          );
          return assert.equal(fatalError.issue.getPackageName(), "unloaded");
        });
      });
      describe("when an exception is thrown from a package trying to load", function () {
        beforeEach(function (testContext) {
          var detail, message, packageDir, packagesDir, stack;
          testContext.mock.method(lumine.window, "isDevMode", () => false);
          generateFakeFetchResponses(testMocks);
          packagesDir = globalThis.createTempDirectory("lumine-packages-");
          lumine.packages.packageDirPaths.push(path.join(packagesDir, ".lumine", "packages"));
          packageDir = path.join(packagesDir, ".lumine", "packages", "broken-load");
          fs.mkdirSync(packageDir, { recursive: true });
          fs.writeFileSync(
            path.join(packageDir, "package.json"),
            '{\n  "name": "broken-load",\n  "version": "1.0.0",\n  "repository": "https://github.com/lumine-code/lumine"\n}',
          );
          stack =
            "TypeError: Cannot read property 'prototype' of undefined\n  at __extends (<anonymous>:1:1)\n  at Object.defineProperty.value [as .coffee] (/Applications/Lumine.app/Contents/Resources/app.asar/src/compile-cache.js:169:21)";
          detail = "TypeError: Cannot read property 'prototype' of undefined";
          message = "Failed to load the broken-load package";
          lumine.notifications.addFatalError(message, {
            stack: stack,
            detail: detail,
            packageName: "broken-load",
            persistent: true,
          });
          notificationContainer = workspaceElement.querySelector("lumine-notifications");
          return (fatalError = notificationContainer.querySelector("lumine-notification.fatal"));
        });
        return it("displays a fatal error with the package name in the error", async () => {
          await fatalError.getRenderPromise();
          assert.equal(notificationContainer.childNodes.length, 1);
          assert.ok(fatalError.classList.contains("persistent"));
          assert.ok(
            fatalError.innerHTML.includes(
              "TypeError: Cannot read property 'prototype' of undefined",
            ),
          );
          assert.ok(
            fatalError.innerHTML.includes(
              '<a href="https://github.com/lumine-code/lumine">broken-load package</a>',
            ),
          );
          return assert.equal(fatalError.issue.getPackageName(), "broken-load");
        });
      });
      describe("when an exception is thrown from a package trying to load a grammar", function () {
        beforeEach(function (testContext) {
          var detail, message, packageDir, packagesDir, stack;
          testContext.mock.method(lumine.window, "isDevMode", () => false);
          generateFakeFetchResponses(testMocks);
          packagesDir = globalThis.createTempDirectory("lumine-packages-");
          lumine.packages.packageDirPaths.push(path.join(packagesDir, ".lumine", "packages"));
          packageDir = path.join(packagesDir, ".lumine", "packages", "language-broken-grammar");
          fs.mkdirSync(packageDir, { recursive: true });
          fs.writeFileSync(
            path.join(packageDir, "package.json"),
            '{\n  "name": "language-broken-grammar",\n  "version": "1.0.0",\n  "repository": "https://github.com/lumine-code/lumine"\n}',
          );
          stack =
            "Unexpected string\n  at nodeTransforms.Literal (/usr/share/lumine/resources/app/node_modules/season/node_modules/cson-parser/lib/parse.js:100:15)\n  at " +
            path.join("packageDir", "grammars", "broken-grammar.cson") +
            ":1:1";
          detail =
            'At Syntax error on line 241, column 18: evalmachine.<anonymous>:1\n"#\\{" "end": "\\}"\n       ^^^^^\nUnexpected string in ' +
            path.join("packageDir", "grammars", "broken-grammar.cson") +
            '\n\nSyntaxError: Syntax error on line 241, column 18: evalmachine.<anonymous>:1\n"#\\{" "end": "\\}"\n       ^^^^^';
          message = "Failed to load a language-broken-grammar package grammar";
          lumine.notifications.addFatalError(message, {
            stack: stack,
            detail: detail,
            packageName: "language-broken-grammar",
            persistent: true,
          });
          notificationContainer = workspaceElement.querySelector("lumine-notifications");
          return (fatalError = notificationContainer.querySelector("lumine-notification.fatal"));
        });
        return it("displays a fatal error with the package name in the error", async () => {
          await fatalError.getRenderPromise();
          assert.equal(notificationContainer.childNodes.length, 1);
          assert.ok(fatalError.classList.contains("persistent"));
          assert.ok(
            fatalError.innerHTML.includes(
              "Failed to load a language-broken-grammar package grammar",
            ),
          );
          assert.ok(
            fatalError.innerHTML.includes(
              '<a href="https://github.com/lumine-code/lumine">language-broken-grammar package</a>',
            ),
          );
          return assert.equal(fatalError.issue.getPackageName(), "language-broken-grammar");
        });
      });
      describe("when an exception is thrown from a package trying to activate", function () {
        beforeEach(function (testContext) {
          var detail, message, packageDir, packagesDir, stack;
          testContext.mock.method(lumine.window, "isDevMode", () => false);
          generateFakeFetchResponses(testMocks);
          packagesDir = globalThis.createTempDirectory("lumine-packages-");
          lumine.packages.packageDirPaths.push(path.join(packagesDir, ".lumine", "packages"));
          packageDir = path.join(packagesDir, ".lumine", "packages", "broken-activation");
          fs.mkdirSync(packageDir, { recursive: true });
          fs.writeFileSync(
            path.join(packageDir, "package.json"),
            '{\n  "name": "broken-activation",\n  "version": "1.0.0",\n  "repository": "https://github.com/lumine-code/lumine"\n}',
          );
          stack =
            "TypeError: Cannot read property 'command' of undefined\n  at Object.module.exports.activate (<anonymous>:7:23)\n  at Package.module.exports.Package.activateNow (/Applications/Lumine.app/Contents/Resources/app.asar/src/package.js:232:19)";
          detail = "TypeError: Cannot read property 'command' of undefined";
          message = "Failed to activate the broken-activation package";
          lumine.notifications.addFatalError(message, {
            stack: stack,
            detail: detail,
            packageName: "broken-activation",
            persistent: true,
          });
          notificationContainer = workspaceElement.querySelector("lumine-notifications");
          return (fatalError = notificationContainer.querySelector("lumine-notification.fatal"));
        });
        return it("displays a fatal error with the package name in the error", async () => {
          await fatalError.getRenderPromise();
          assert.equal(notificationContainer.childNodes.length, 1);
          assert.ok(fatalError.classList.contains("persistent"));
          assert.ok(
            fatalError.innerHTML.includes("TypeError: Cannot read property 'command' of undefined"),
          );
          assert.ok(
            fatalError.innerHTML.includes(
              '<a href="https://github.com/lumine-code/lumine">broken-activation package</a>',
            ),
          );
          return assert.equal(fatalError.issue.getPackageName(), "broken-activation");
        });
      });
      describe("when an exception is thrown from a package without a trace, but with a URL", function () {
        // The original spec threw a real ReferenceError and fed its own stack
        // frame in, which only resolved to a package name when this checkout
        // happened to sit under a registered package directory. Registering a
        // package explicitly tests the detection instead of the environment.
        beforeEach(async (testContext) => {
          issueBody = null;
          testContext.mock.method(lumine.window, "isDevMode", () => false);
          generateFakeFetchResponses(testMocks);

          const packagesDir = globalThis.createTempDirectory("lumine-packages-");
          lumine.packages.packageDirPaths.push(path.join(packagesDir, ".lumine", "packages"));
          const packageDir = path.join(packagesDir, ".lumine", "packages", "url-only");
          fs.mkdirSync(packageDir, { recursive: true });
          fs.writeFileSync(
            path.join(packageDir, "package.json"),
            JSON.stringify({
              name: "url-only",
              version: "1.0.0",
              repository: "https://github.com/lumine-code/lumine",
            }),
          );
          lumine.packages.loadPackage(packageDir);

          const url = path.join(packageDir, "lib", "url-only.js");
          window.onerror.call(window, "ReferenceError: a is not defined", url, 2, 3, {
            message: "ReferenceError: a is not defined",
            stack: void 0,
          });

          notificationContainer = workspaceElement.querySelector("lumine-notifications");
          fatalError = notificationContainer.querySelector("lumine-notification.fatal");
        });

        it("detects the package name from the URL", async () => {
          await fatalError.getRenderPromise();
          assert.ok(fatalError.innerHTML.includes("ReferenceError: a is not defined"));
          assert.ok(
            fatalError.innerHTML.includes(
              '<a href="https://github.com/lumine-code/lumine">url-only package</a>',
            ),
          );
          assert.equal(fatalError.issue.getPackageName(), "url-only");
        });
      });
      describe("when an exception is thrown from core", function () {
        beforeEach(async (testContext) => {
          var e;
          lumine.commands.dispatch(workspaceElement, "some-package:a-command");
          lumine.commands.dispatch(workspaceElement, "some-package:a-command");
          lumine.commands.dispatch(workspaceElement, "some-package:a-command");
          testContext.mock.method(lumine.window, "isDevMode", () => false);
          generateFakeFetchResponses(testMocks);
          try {
            // eslint-disable-next-line no-undef -- intentional ReferenceError for the test
            a + 1;
          } catch (error1) {
            e = error1;
            e.stack = e.stack
              .replace(new RegExp(__filename, "g"), "<embedded>")
              .replace(/notifications/g, "core");
            window.onerror.call(window, e.toString(), "/dev/null", 2, 3, e);
          }
          notificationContainer = workspaceElement.querySelector("lumine-notifications");
          fatalError = notificationContainer.querySelector("lumine-notification.fatal");
          await fatalError.getRenderPromise();
          return fatalError.issue.getIssueBody().then(function (result) {
            return (issueBody = result);
          });
        });
        it("displays a fatal error with the package name in the error", function () {
          var button;
          assert.equal(notificationContainer.childNodes.length, 1);
          assert.notEqual(fatalError, undefined);
          assert.ok(fatalError.classList.contains("persistent"));
          assert.ok(fatalError.innerHTML.includes("ReferenceError: a is not defined"));
          assert.ok(fatalError.innerHTML.includes("bug in Lumine"));
          assert.equal(fatalError.issue.getPackageName(), undefined);
          button = fatalError.querySelector(".btn");
          assert.ok(button.textContent.includes("Open issue on lumine-code/lumine"));
          assert.ok(issueBody.includes("ReferenceError: a is not defined"));
          assert.ok(issueBody.includes("**OS**: Microsoft Windows 11 Pro"));
          return assert.ok(issueBody.includes("**Thrown From**: Lumine Core"));
        });
        it("contains the commands that the user run in the issue body", function () {
          return assert.ok(issueBody.includes("some-package:a-command"));
        });
        return it("allows the user to toggle the stack trace within the details", function () {
          const detail = fatalError.querySelector(".detail");
          const detailToggle = fatalError.querySelector("button.detail-toggle");
          const stackToggle = detail.querySelector(".stack-toggle");
          const stackContainer = detail.querySelector(".stack-container");

          assert.ok(fatalError.querySelector(".btn-copy-report.icon-clippy"));
          assert.ok(fatalError.querySelector(".close.icon-x"));
          assert.equal(isVisible(stackToggle), true);
          assert.equal(isVisible(stackContainer), false);
          assert.ok(stackToggle.querySelector('.icon-plus[aria-hidden="true"]'));
          stackToggle.click();
          assert.equal(isVisible(stackContainer), true);
          assert.ok(stackToggle.querySelector('.icon-dash[aria-hidden="true"]'));

          detailToggle.click();
          assert.equal(isVisible(stackToggle), false);
          assert.equal(isVisible(stackContainer), false);

          detailToggle.click();
          assert.equal(isVisible(stackToggle), true);
          assert.equal(isVisible(stackContainer), true);
          stackToggle.click();
          assert.equal(isVisible(stackContainer), false);
          assert.ok(stackToggle.querySelector('.icon-plus[aria-hidden="true"]'));
        });
      });
      describe("when the there is an error searching for the issue", function () {
        beforeEach(async (testContext) => {
          testContext.mock.method(lumine.window, "isDevMode", () => false);
          generateFakeFetchResponses(testMocks, {
            issuesErrorResponse: "403",
          });
          generateException();
          fatalError = notificationContainer.querySelector("lumine-notification.fatal");
          await fatalError.getRenderPromise();
          return (issueBody = fatalError.issue.issueBody);
        });
        return it("asks the user to open an issue", function () {
          var button, fatalNotification;
          button = fatalError.querySelector(".btn");
          fatalNotification = fatalError.querySelector(".fatal-notification");
          assert.ok(button.textContent.includes("Open issue"));
          return assert.ok(
            fatalNotification.textContent.includes(
              "The error was thrown from the notifications package.",
            ),
          );
        });
      });
      describe("when the error has not been reported", function () {
        beforeEach(function (testContext) {
          return testContext.mock.method(lumine.window, "isDevMode", () => false);
        });
        return describe("when the message is longer than 100 characters", function () {
          var expectedIssueTitle, message;
          message =
            "Uncaught Error: Cannot find module 'dialog'Error: Cannot find module 'dialog' at Function.Module._resolveFilename (module.js:351:15) at Function.Module._load (module.js:293:25) at Module.require (module.js:380:17) at EventEmitter.<anonymous> (/Applications/Lumine.app/Contents/Resources/lumine/browser/lib/rpc-server.js:128:79) at EventEmitter.emit (events.js:119:17) at EventEmitter.<anonymous> (/Applications/Lumine.app/Contents/Resources/lumine/browser/api/lib/web-contents.js:99:23) at EventEmitter.emit (events.js:119:17)";
          expectedIssueTitle =
            "Uncaught Error: Cannot find module 'dialog'Error: Cannot find module 'dialog' at Function.Module....";
          beforeEach(function () {
            var e;
            generateFakeFetchResponses(testMocks);
            try {
              // eslint-disable-next-line no-undef -- intentional ReferenceError for the test
              return a + 1;
            } catch (error1) {
              e = error1;
              e.code = "Error";
              e.message = message;
              return window.onerror.call(window, e.message, "abc", 2, 3, e);
            }
          });
          return it("truncates the issue title to 100 characters", async () => {
            fatalError = notificationContainer.querySelector("lumine-notification.fatal");
            await fatalError.getRenderPromise();
            var button;
            button = fatalError.querySelector(".btn");
            assert.ok(button.textContent.includes("Open issue"));
            return assert.equal(fatalError.issue.getIssueTitle(), expectedIssueTitle);
          });
        });
      });
      describe("when the package is out of date", function () {
        beforeEach(function (testContext) {
          var UserUtilities, installedVersion;
          installedVersion = "0.9.0";
          UserUtilities = require("../../lib/user-utilities");
          testContext.mock.method(UserUtilities, "getPackageVersion", function () {
            return installedVersion;
          });
          return testContext.mock.method(lumine.window, "isDevMode", () => false);
        });
        // A community package installs from its own Git origin, so nothing here
        // can say whether it is out of date — only a bundled package shadowed by
        // an older local copy reports itself out of date.
        return describe("when the package is a core package", function () {
          describe("when the locally installed version is lower than Lumine's version", function () {
            beforeEach(async (testContext) => {
              var UserUtilities, versionShippedWithLumine;
              versionShippedWithLumine = "0.10.0";
              UserUtilities = require("../../lib/user-utilities");
              testContext.mock.method(
                UserUtilities,
                "getPackageVersionShippedWithLumine",
                function () {
                  return versionShippedWithLumine;
                },
              );
              generateException();
              fatalError = notificationContainer.querySelector("lumine-notification.fatal");
              await fatalError.getRenderPromise();
              return (issueBody = fatalError.issue.issueBody);
            });
            it("doesn't show the Open Issue button", function () {
              var button;
              button = fatalError.querySelector(".btn-issue");
              return assert.ok(!(button instanceof HTMLElement));
            });
            return it("tells the user that the package is a locally installed core package and out of date", function () {
              var fatalNotification;
              fatalNotification = fatalError.querySelector(".fatal-notification");
              assert.ok(
                fatalNotification.textContent.includes("Locally installed core Lumine package"),
              );
              return assert.ok(fatalNotification.textContent.includes("is out of date"));
            });
          });
          return describe("when the locally installed version matches Lumine's version", function () {
            beforeEach(async (testContext) => {
              var UserUtilities, versionShippedWithLumine;
              versionShippedWithLumine = "0.9.0";
              UserUtilities = require("../../lib/user-utilities");
              testContext.mock.method(
                UserUtilities,
                "getPackageVersionShippedWithLumine",
                function () {
                  return versionShippedWithLumine;
                },
              );
              generateException();
              fatalError = notificationContainer.querySelector("lumine-notification.fatal");
              await fatalError.getRenderPromise();
              return (issueBody = fatalError.issue.issueBody);
            });
            return it("ignores the out of date package because they cant upgrade it without upgrading Lumine", function () {
              var button;
              fatalError = notificationContainer.querySelector("lumine-notification.fatal");
              button = fatalError.querySelector(".btn");
              return assert.ok(button.textContent.includes("Open issue"));
            });
          });
        });
      });
      describe("when the error has been reported", function () {
        beforeEach(function (testContext) {
          return testContext.mock.method(lumine.window, "isDevMode", () => false);
        });
        describe("when the issue is open", function () {
          beforeEach(async (testContext) => {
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
            testContext.mock.method(NotificationIssue.prototype, "getPackageName", function () {
              return "somepackage";
            });
            testContext.mock.method(NotificationIssue.prototype, "getRepoUrl", function () {
              return "https://github.com/someguy/somepackage";
            });
            generateException();
            fatalError = notificationContainer.querySelector("lumine-notification.fatal");
            await fatalError.getRenderPromise();
            return (issueBody = fatalError.issue.issueBody);
          });
          return it("shows the user a view issue button", function () {
            var button, fatalNotification;
            fatalNotification = fatalError.querySelector(".fatal-notification");
            button = fatalError.querySelector(".btn");
            assert.ok(button.textContent.includes("View Issue"));
            assert.equal(button.getAttribute("href"), "http://url.com/ok");
            assert.ok(fatalNotification.textContent.includes("already been reported"));
            return assert.ok(
              fetch.mock.calls[0].arguments[0].includes(encodeURIComponent("someguy/somepackage")),
            );
          });
        });
        return describe("when the issue is closed", function () {
          beforeEach(async (testContext) => {
            generateFakeFetchResponses(testMocks, {
              issuesResponse: {
                items: [
                  {
                    title: "ReferenceError: a is not defined in $LUMINE_HOME/somewhere",
                    html_url: "http://url.com/closed",
                    state: "closed",
                  },
                ],
              },
            });
            testContext.mock.method(NotificationIssue.prototype, "getPackageName", function () {
              return "somepackage";
            });
            testContext.mock.method(NotificationIssue.prototype, "getRepoUrl", function () {
              return "https://github.com/someguy/somepackage";
            });
            generateException();
            fatalError = notificationContainer.querySelector("lumine-notification.fatal");
            await fatalError.getRenderPromise();
            return (issueBody = fatalError.issue.issueBody);
          });
          return it("shows the user a view issue button", function () {
            var button;
            button = fatalError.querySelector(".btn");
            assert.ok(button.textContent.includes("View Issue"));
            return assert.equal(button.getAttribute("href"), "http://url.com/closed");
          });
        });
      });
      describe("when a BufferedProcessError is thrown", function () {
        return it("adds an error to the notifications", function () {
          var error;
          assert.ok(
            !(
              notificationContainer.querySelector("lumine-notification.error") instanceof
              HTMLElement
            ),
          );
          window.onerror(
            "Uncaught BufferedProcessError: Failed to spawn command `bad-command`",
            "abc",
            2,
            3,
            {
              name: "BufferedProcessError",
            },
          );
          error = notificationContainer.querySelector("lumine-notification.error");
          assert.ok(error instanceof HTMLElement);
          assert.equal(
            error.querySelector(".message").textContent.trim(),
            "Failed to start process",
          );
          assert.ok(
            error
              .querySelector(".detail-content")
              .textContent.includes("Failed to spawn command `bad-command`"),
          );
          assert.equal(isVisible(error.querySelector(".detail")), true);
          return assert.ok(!error.innerHTML.includes("BufferedProcessError"));
        });
      });
      return describe("when a spawn ENOENT error is thrown", function () {
        beforeEach(function (testContext) {
          return testContext.mock.method(lumine.window, "isDevMode", () => false);
        });
        describe("when the binary has no path", function () {
          beforeEach(function () {
            var error;
            error = new Error("Error: spawn some_binary ENOENT");
            error.code = "ENOENT";
            return window.onerror.call(window, error.message, "abc", 2, 3, error);
          });
          return it("displays a persistent error without the stack trace", function () {
            var error;
            notificationContainer = workspaceElement.querySelector("lumine-notifications");
            error = notificationContainer.querySelector("lumine-notification.error");
            assert.equal(
              error.querySelector(".message").textContent.trim(),
              "Failed to start process",
            );
            assert.ok(
              error.querySelector(".detail-content").textContent.includes("Command: some_binary"),
            );
            assert.equal(isVisible(error.querySelector(".detail")), true);
            return assert.ok(
              error
                .querySelector(".detail-content")
                .textContent.includes("spawn some_binary ENOENT"),
            );
          });
        });
      });
    });
  });
});

function isVisible(element) {
  return !!element && (element.offsetWidth !== 0 || element.offsetHeight !== 0);
}

const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

describe("notifications in editor windows", () => {
  let main, logs;

  beforeEach(async () => {
    await lumine.packages.deactivatePackage("notifications");
    lumine.notifications.clear();
    globalThis.attachToDOM(lumine.workspace.getElement());
    main = (await lumine.packages.activatePackage(path.join(__dirname, "../.."))).mainModule;
    logs = [];
  });

  afterEach(async () => {
    for (const log of logs) log.destroy();
    await lumine.packages.deactivatePackage("notifications");
    lumine.notifications.clear();
    await lumine.workspace.discardEditorWindows();
  });

  it("places an explicit warning and its buttons in the owning window", async (t) => {
    const workspace = lumine.workspace;
    const extra = await workspace.openEditorWindow({ show: false });
    const save = t.mock.fn();
    const cancel = t.mock.fn();
    const notification = lumine.notifications.addWarning("Save the example before running it.", {
      window: extra,
      dismissable: true,
      buttons: [
        { text: "Save", onDidClick: save },
        { text: "Cancel", onDidClick: cancel },
      ],
    });
    const view = lumine.views.getView(notification);

    assert.equal(view.element.ownerDocument, extra.getDocument());
    assert.equal(
      extra.getElement().querySelector("lumine-notifications").contains(view.element),
      true,
    );
    assert.equal(workspace.getElement().contains(view.element), false);
    assert.equal(lumine.views.getView(notification), view);
    view.element.querySelectorAll(".btn-toolbar .btn")[1].click();
    assert.equal(cancel.mock.callCount(), 1);
    assert.equal(save.mock.callCount(), 0);
  });

  it("keeps default notifications in main even when another window holds focus", async (t) => {
    const workspace = lumine.workspace;
    const extra = await workspace.openEditorWindow({ show: false });
    t.mock.method(
      workspace,
      "getFocusedWindow",
      ((value) => () => {
        return value;
      })(extra),
    );
    const notification = lumine.notifications.addInfo("Default notification.", {
      dismissable: true,
    });
    const element = lumine.views.getView(notification).element;

    assert.equal(element.ownerDocument, workspace.getMainWindow().getDocument());
    assert.equal(main.notificationsElement.contains(element), true);
    assert.equal(extra.getElement().querySelector("lumine-notifications"), null);
  });

  it("shows the same informational message independently in different windows", async () => {
    const workspace = lumine.workspace;
    const extra = await workspace.openEditorWindow({ show: false });
    const Notification = require("lumine").Notification;
    const local = new Notification("warning", "The file cannot be saved.", {
      dismissable: true,
    });
    const remote = new Notification("warning", "The file cannot be saved.", {
      window: extra,
      dismissable: true,
    });
    local.timestamp = remote.timestamp = new Date(0);

    lumine.notifications.addNotification(local);
    lumine.notifications.addNotification(remote);

    assert.equal(main.notificationsElement.contains(lumine.views.getView(local).element), true);
    assert.equal(extra.getElement().contains(lumine.views.getView(remote).element), true);
    const log = main.createLog();
    logs.push(log);
    assert.deepEqual(
      log.logItems.map((item) => item.notification),
      [local, remote],
    );
  });

  it("keeps an immediately repeated decision reachable after the previous one is cancelled", (t) => {
    const Notification = require("lumine").Notification;
    const options = {
      dismissable: true,
      buttons: [{ text: "Save", onDidClick: t.mock.fn() }],
    };
    const first = new Notification("warning", "Save the file before running it.", options);
    const second = new Notification("warning", "Save the file before running it.", options);
    first.timestamp = second.timestamp = new Date(0);
    lumine.notifications.addNotification(first);
    first.dismiss();

    lumine.notifications.addNotification(second);

    const view = lumine.views.getView(second);
    assert.equal(main.notificationsElement.contains(view.element), true);
    assert.equal(view.element.classList.contains("remove"), false);
    view.element.querySelector(".btn-toolbar .btn").click();
    assert.equal(options.buttons[0].onDidClick.mock.callCount(), 1);
    const log = main.createLog();
    logs.push(log);
    assert.deepEqual(
      log.logItems.map((item) => item.notification),
      [first, second],
    );
  });

  it("restores the same view locally and falls back to main after its window closes", async () => {
    const workspace = lumine.workspace;
    const extra = await workspace.openEditorWindow({ show: false });
    const log = main.createLog();
    logs.push(log);
    const notification = lumine.notifications.addWarning("Window-owned notification.", {
      window: extra,
      dismissable: true,
    });
    const view = lumine.views.getView(notification);
    const root = view.element.parentElement;
    notification.dismiss();
    log.logItems[0].getElement().click();
    assert.equal(view.element.parentElement, root);
    assert.equal(view.element.classList.contains("remove"), false);

    await workspace.attachWindow(extra);

    assert.equal(main.windowRoots.has(extra), false);
    assert.equal(root.parentElement, null);
    assert.equal(notification.isDismissed(), true);
    log.logItems[0].getElement().click();
    assert.equal(lumine.views.getView(notification), view);
    assert.equal(view.element.ownerDocument, workspace.getMainWindow().getDocument());
    assert.equal(view.element.parentElement, main.notificationsElement);
    assert.equal(notification.isDismissed(), false);
    assert.equal(main.windowRoots.has(extra), false);
  });

  it("removes every window root when the package deactivates", async (t) => {
    const workspace = lumine.workspace;
    const extra = await workspace.openEditorWindow({ show: false });
    const local = lumine.notifications.addInfo("Main window notification.", { dismissable: true });
    const remote = lumine.notifications.addInfo("Other window notification.", {
      window: extra,
      dismissable: true,
    });
    const dismissed = t.mock.fn();
    local.onDidDismiss(dismissed);
    remote.onDidDismiss(dismissed);
    const roots = [...main.windowRoots.values()].map((record) => record.element);

    await lumine.packages.deactivatePackage("notifications");

    assert.equal(
      roots.every((element) => element.parentElement == null),
      true,
    );
    assert.equal(local.isDismissed(), true);
    assert.equal(remote.isDismissed(), true);
    assert.equal(dismissed.mock.callCount(), 2);
    assert.equal(main.windowRoots, null);
    await workspace.attachWindow(extra);
    assert.equal(main.windowRoots, null);
  });
});

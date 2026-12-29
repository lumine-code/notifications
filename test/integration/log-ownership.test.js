const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const { Notification } = require("lumine");

describe("notification log instance ownership", () => {
  let main, logs;

  beforeEach(async () => {
    main = (await lumine.packages.activatePackage("notifications")).mainModule;
    lumine.notifications.clear();
    globalThis.attachToDOM(lumine.views.getView(lumine.workspace));
    lumine.notifications.addInfo("owned log row");
    logs = [];
  });

  afterEach(async () => {
    for (const log of logs) {
      const pane = lumine.workspace.paneForItem(log);
      if (pane) await pane.destroyItem(log, true);
      else log.destroy();
    }
  });

  function createLog(state) {
    const log = main.createLog(state);
    logs.push(log);
    return log;
  }

  it("uses the indexed log and keeps its rows live when a competing opener is retired", async (t) => {
    const workspace = lumine.workspace;
    const log = createLog();
    await workspace.open(log, { activatePane: false });
    const contender = createLog();
    const scan = t.mock.method(workspace, "getPaneItems");
    const lookup = t.mock.method(workspace, "paneForURI");
    workspace.getBottomDock().hide();
    assert.equal(main.toggleLog(), log);
    assert.equal(scan.mock.callCount(), 0);
    assert.equal(lookup.mock.callCount(), 0);
    const first = lumine.notifications.addInfo("the visible log still receives notifications");
    contender.destroy();
    const second = lumine.notifications.addInfo("the visible log still owns its rows");
    assert.deepEqual(
      log.logItems.slice(-2).map((item) => item.notification),
      [first, second],
    );
    assert.equal(main.notificationsLog, log);
    assert.deepEqual(contender.logItems, []);
  });

  it("releases a log and its subscriptions when its reveal fails", (t) => {
    const before = main.subscriptions.disposables.size;
    const create = t.mock.method(main, "createLog");
    t.mock.method(lumine.workspace, "toggleDockItem", () => {
      throw new Error("reveal failed");
    });
    assert.throws(
      () => main.toggleLog(),
      (error) => error instanceof Error && error.message === "reveal failed",
    );
    assert.equal(create.mock.calls.at(-1).result.isDestroyed(), true);
    assert.equal(main.notificationsLog, null);
    assert.equal(main.subscriptions.disposables.size, before);
  });

  it("keeps live filters independent of other logs and serialized snapshots", () => {
    const first = createLog();
    const second = createLog();
    first.toggleType("info", false);
    assert.notEqual(second.serialize().typesHidden.info, true);
    const snapshot = first.serialize();
    const restored = createLog(snapshot);
    restored.toggleType("info", true);
    assert.equal(snapshot.typesHidden.info, true);
    assert.equal(first.serialize().typesHidden.info, true);
    first.toggleType("info", true);
    assert.equal(snapshot.typesHidden.info, true);
  });

  it("uses one minute timer per populated log and never scans hidden rows on append", (t) => {
    const interval = t.mock.method(globalThis, "setInterval");
    const clear = t.mock.method(globalThis, "clearInterval");
    const log = createLog({ typesHidden: { info: true } });
    const oldest = log.logItems[0];
    const readType = t.mock.method(oldest.notification, "getType");
    for (let n = 0; n < 8; n++) {
      log.addNotification(new Notification("info", "hidden " + n));
    }
    assert.equal(readType.mock.callCount(), 0);
    assert.equal(log.list.hidden, true);
    const timers = interval.mock.calls.filter((call) => call.arguments[1] === 60_000);
    assert.equal(timers.length, 1);
    const tick = t.mock.method(oldest, "updateTimestamp", () => {});
    timers[0].arguments[0]();
    assert.equal(tick.mock.callCount(), 1);
    log.clearLogItems();
    globalThis.assertCalledWith(clear, timers[0].result);
    assert.deepEqual(log.logItems, []);
  });

  it("pauses hidden timestamps and catches up on the next reveal without reviving cleared rows", async (t) => {
    const log = createLog();
    await lumine.workspace.open(log, { activatePane: false });
    const dock = lumine.workspace.paneContainerForItem(log);
    dock.show();
    const oldest = log.logItems[0];
    const update = t.mock.method(oldest, "updateTimestamp");
    const now = Date.now();
    t.mock.method(Date, "now", () => now + 120000);
    dock.hide();
    assert.equal(log.timestampInterval, null);
    const first = lumine.notifications.addInfo("first hidden item");
    const latest = lumine.notifications.addInfo("hidden item");
    assert.equal(log.list.children.length, 1);
    assert.deepEqual(
      log.logItems.slice(-2).map((item) => item.notification),
      [first, latest],
    );
    assert.equal(log.timestampInterval, null);
    dock.show();
    assert.equal(update.mock.callCount(), 1);
    assert.equal(log.logItems.at(-1).notification, latest);
    assert.equal(log.list.children.length, 3);
    assert.equal(log.list.firstElementChild, log.logItems.at(-1).getElement());
    assert.equal(log.list.lastElementChild, oldest.getElement());
    assert.ok(log.timestampInterval);
    dock.hide();
    lumine.notifications.addInfo("discarded item");
    lumine.notifications.clear();
    dock.show();
    assert.equal(log.list.children.length, 0);
    assert.equal(log.timestampInterval, null);
  });

  it("holds incoming rows for a restored tab before its first reveal", () => {
    const dock = lumine.workspace.getBottomDock();
    const log = createLog();
    dock.beginInitialRestore({ visible: false, size: 300 });
    try {
      dock.getActivePane().addItem(log);
      lumine.notifications.addInfo("published during restore");
      assert.equal(log.list.children.length, 1);
      assert.equal(log.timestampInterval, null);
    } finally {
      dock.endInitialRestore();
    }

    lumine.workspace.showDockItem(log);
    assert.equal(log.list.children.length, 2);
    assert.ok(log.list.firstElementChild.textContent.includes("published during restore"));
    assert.ok(log.timestampInterval);
  });

  it("keeps the message and actions readable in a narrow split without losing the buttons", (t) => {
    const log = createLog();
    globalThis.attachToDOM(log.element);
    log.element.style.cssText = "position:fixed;left:0;top:0;width:920px;height:340px";
    const open = t.mock.fn();
    const row = log.addNotification(
      new Notification("success", "Build completed successfully", {
        buttons: [
          { text: "Open the completed log", onDidClick: open },
          { text: "Inspect results" },
        ],
      }),
    );
    row.querySelector(".timestamp").textContent = "17 minutes ago";
    const title = row.querySelector(".message");
    const actions = row.querySelector(".btn-toolbar");
    const first = actions.firstElementChild;
    assert.equal(actions.childElementCount, 2);
    assert.ok(actions.getBoundingClientRect().left >= title.getBoundingClientRect().right);
    for (const width of [300, 240]) {
      log.element.style.width = `${width}px`;
      const bounds = row.getBoundingClientRect();
      const text = title.getBoundingClientRect();
      assert.ok(text.width > width / 2, `message width ${text.width} in a ${width}px log`);
      assert.ok(actions.getBoundingClientRect().top >= text.bottom);
      for (const button of actions.children) {
        const rect = button.getBoundingClientRect();
        assert.ok(rect.left >= bounds.left && rect.right <= bounds.right + 1);
        assert.ok(button.scrollWidth <= button.clientWidth + 1);
      }
    }
    log.element.style.width = "920px";
    assert.equal(actions.firstElementChild, first);
    assert.ok(actions.getBoundingClientRect().left >= title.getBoundingClientRect().right);
    first.click();
    assert.equal(open.mock.callCount(), 1);
  });

  it("ignores an asynchronous fatal notification render after its row is retired", async (t) => {
    const gate = Promise.withResolvers();
    const notification = new Notification("info", "delayed");
    const view = lumine.views.getView(notification);
    t.mock.method(view, "getRenderPromise", globalThis.mockResult.value(gate.promise));
    t.mock.method(notification, "getType", () => "fatal");
    const log = createLog();
    log.addNotification(notification);
    const row = log.logItems.at(-1);
    const render = t.mock.method(row, "renderNotification");
    log.clearLogItems();
    gate.resolve();
    await gate.promise;
    assert.equal(render.mock.callCount(), 0);
  });

  it("keeps only its own live rows through real close and reopen cycles", async () => {
    const retired = [];
    for (let turn = 0; turn < 3; turn++) {
      const log = createLog();
      await lumine.workspace.open(log, { activatePane: false });
      assert.equal(log.list.childElementCount, 1);
      assert.equal(log.logItems.length, 1);
      assert.equal(
        log.logItems.some((item) => retired.includes(item)),
        false,
      );
      const own = log.logItems.slice();
      await lumine.workspace.paneForItem(log).destroyItem(log, true);
      assert.deepEqual(log.logItems, []);
      for (const item of own) assert.equal(item.getElement().parentElement, null);
      retired.push(...own);
    }
  });

  it("does not clear a newer log or destroy its rows when an older model closes", () => {
    const older = createLog();
    const current = createLog();
    const currentRows = current.logItems.slice();
    older.destroy();

    assert.equal(main.notificationsLog, current);
    assert.deepEqual(current.logItems, currentRows);
    assert.equal(current.list.childElementCount, 1);
    assert.equal(
      currentRows.every((item) => item.getElement().parentElement === current.list),
      true,
    );
  });

  it("emits one close and destroys its rows once even if cleanup repeats", (t) => {
    const log = createLog();
    const closed = t.mock.fn();
    log.onDidDestroy(closed);
    const row = log.logItems[0];
    t.mock.method(row, "destroy");
    log.destroy();
    log.destroy();

    assert.equal(closed.mock.callCount(), 1);
    assert.equal(row.destroy.mock.callCount(), 1);
  });

  it("releases the exact parent subscriptions when a real pane closes", async () => {
    const owner = main.subscriptions;
    const before = owner.disposables.size;
    const log = createLog();
    await lumine.workspace.open(log, { activatePane: false });
    await lumine.workspace.paneForItem(log).destroyItem(log, true);

    assert.equal(owner.disposables.size, before);
    assert.equal(main.notificationsLog, null);
  });

  it("does not add rows to a destroyed log", () => {
    const log = createLog();
    log.destroy();
    log.addNotification(lumine.notifications.addInfo("late notification"));

    assert.deepEqual(log.logItems, []);
    assert.equal(log.list.childElementCount, 0);
  });

  it("preserves explicitly restored type filters and their serialization", () => {
    const state = { typesHidden: { info: true, warning: false } };
    const log = createLog(state);

    assert.equal(log.list.classList.contains("hide-info"), true);
    assert.deepEqual(log.serialize().typesHidden, state.typesHidden);
    log.toggleType("info", true);
    assert.equal(log.list.classList.contains("hide-info"), false);
    assert.equal(log.serialize().typesHidden.info, false);
  });
});

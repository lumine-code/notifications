const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const { isDeepStrictEqual } = require("node:util");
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
    assert.ok(
      ((calls, expected) => calls.some((call) => isDeepStrictEqual(call.arguments, expected)))(
        clear.mock.calls,
        [timers[0].result],
      ),
    );
    assert.deepEqual(log.logItems, []);
  });

  it("ignores an asynchronous fatal notification render after its row is retired", async (t) => {
    const gate = Promise.withResolvers();
    const notification = new Notification("info", "delayed");
    const view = lumine.views.getView(notification);
    t.mock.method(
      view,
      "getRenderPromise",
      ((value) => () => {
        return value;
      })(gate.promise),
    );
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
    assert.ok(log.list.childElementCount === 0);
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

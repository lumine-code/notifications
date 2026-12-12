const { Notification } = require("lumine");

describe("notification log instance ownership", () => {
  let main, logs;

  beforeEach(async () => {
    main = (await lumine.packages.activatePackage("notifications")).mainModule;
    lumine.notifications.clear();
    jasmine.attachToDOM(lumine.views.getView(lumine.workspace));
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

  it("uses the indexed log and keeps its rows live when a competing opener is retired", async () => {
    const workspace = lumine.workspace;
    const log = createLog();
    await workspace.open(log, { activatePane: false });
    const contender = createLog();
    const scan = spyOn(workspace, "getPaneItems").and.callThrough();
    const lookup = spyOn(workspace, "paneForURI").and.callThrough();
    workspace.getBottomDock().hide();
    expect(main.toggleLog()).toBe(log);
    expect(scan).not.toHaveBeenCalled();
    expect(lookup).not.toHaveBeenCalled();
    const first = lumine.notifications.addInfo("the visible log still receives notifications");
    contender.destroy();
    const second = lumine.notifications.addInfo("the visible log still owns its rows");
    expect(log.logItems.slice(-2).map((item) => item.notification)).toEqual([first, second]);
    expect(main.notificationsLog).toBe(log);
    expect(contender.logItems).toEqual([]);
  });

  it("releases a log and its subscriptions when its reveal fails", () => {
    const before = main.subscriptions.disposables.size;
    const create = spyOn(main, "createLog").and.callThrough();
    spyOn(lumine.workspace, "toggleDockItem").and.throwError("reveal failed");
    expect(() => main.toggleLog()).toThrowError("reveal failed");
    expect(create.calls.mostRecent().returnValue.isDestroyed()).toBeTrue();
    expect(main.notificationsLog).toBeNull();
    expect(main.subscriptions.disposables.size).toBe(before);
  });

  it("keeps live filters independent of other logs and serialized snapshots", () => {
    const first = createLog();
    const second = createLog();
    first.toggleType("info", false);
    expect(second.serialize().typesHidden.info).not.toBeTrue();
    const snapshot = first.serialize();
    const restored = createLog(snapshot);
    restored.toggleType("info", true);
    expect(snapshot.typesHidden.info).toBeTrue();
    expect(first.serialize().typesHidden.info).toBeTrue();
    first.toggleType("info", true);
    expect(snapshot.typesHidden.info).toBeTrue();
  });

  it("uses one minute timer per populated log and never scans hidden rows on append", () => {
    const interval = spyOn(globalThis, "setInterval").and.callThrough();
    const clear = spyOn(globalThis, "clearInterval").and.callThrough();
    const log = createLog({ typesHidden: { info: true } });
    const oldest = log.logItems[0];
    const readType = spyOn(oldest.notification, "getType").and.callThrough();
    for (let n = 0; n < 8; n++) {
      log.addNotification(new Notification("info", "hidden " + n));
    }
    expect(readType).not.toHaveBeenCalled();
    expect(log.list.hidden).toBeTrue();
    const timers = interval.calls.all().filter((call) => call.args[1] === 60_000);
    expect(timers.length).toBe(1);
    const tick = spyOn(oldest, "updateTimestamp");
    timers[0].args[0]();
    expect(tick).toHaveBeenCalledTimes(1);
    log.clearLogItems();
    expect(clear).toHaveBeenCalledWith(timers[0].returnValue);
    expect(log.logItems).toEqual([]);
  });

  it("ignores an asynchronous fatal notification render after its row is retired", async () => {
    const gate = Promise.withResolvers();
    const notification = new Notification("info", "delayed");
    const view = lumine.views.getView(notification);
    spyOn(view, "getRenderPromise").and.returnValue(gate.promise);
    spyOn(notification, "getType").and.returnValue("fatal");
    const log = createLog();
    log.addNotification(notification);
    const row = log.logItems.at(-1);
    const render = spyOn(row, "renderNotification").and.callThrough();
    log.clearLogItems();
    gate.resolve();
    await gate.promise;
    expect(render).not.toHaveBeenCalled();
  });

  it("keeps only its own live rows through real close and reopen cycles", async () => {
    const retired = [];
    for (let turn = 0; turn < 3; turn++) {
      const log = createLog();
      await lumine.workspace.open(log, { activatePane: false });
      expect(log.list.childElementCount).toBe(1);
      expect(log.logItems.length).toBe(1);
      expect(log.logItems.some((item) => retired.includes(item))).toBe(false);
      const own = log.logItems.slice();
      await lumine.workspace.paneForItem(log).destroyItem(log, true);
      expect(log.logItems).toEqual([]);
      for (const item of own) expect(item.getElement().parentElement).toBeNull();
      retired.push(...own);
    }
  });

  it("does not clear a newer log or destroy its rows when an older model closes", () => {
    const older = createLog();
    const current = createLog();
    const currentRows = current.logItems.slice();
    older.destroy();

    expect(main.notificationsLog).toBe(current);
    expect(current.logItems).toEqual(currentRows);
    expect(current.list.childElementCount).toBe(1);
    expect(currentRows.every((item) => item.getElement().parentElement === current.list)).toBe(
      true,
    );
  });

  it("emits one close and destroys its rows once even if cleanup repeats", () => {
    const log = createLog();
    const closed = jasmine.createSpy("log closed");
    log.onDidDestroy(closed);
    const row = log.logItems[0];
    spyOn(row, "destroy").and.callThrough();
    log.destroy();
    log.destroy();

    expect(closed).toHaveBeenCalledTimes(1);
    expect(row.destroy).toHaveBeenCalledTimes(1);
  });

  it("releases the exact parent subscriptions when a real pane closes", async () => {
    const owner = main.subscriptions;
    const before = owner.disposables.size;
    const log = createLog();
    await lumine.workspace.open(log, { activatePane: false });
    await lumine.workspace.paneForItem(log).destroyItem(log, true);

    expect(owner.disposables.size).toBe(before);
    expect(main.notificationsLog).toBeNull();
  });

  it("does not add rows to a destroyed log", () => {
    const log = createLog();
    log.destroy();
    log.addNotification(lumine.notifications.addInfo("late notification"));

    expect(log.logItems).toEqual([]);
    expect(log.list.childElementCount).toBe(0);
  });

  it("preserves explicitly restored type filters and their serialization", () => {
    const state = { typesHidden: { info: true, warning: false } };
    const log = createLog(state);

    expect(log.list.classList.contains("hide-info")).toBe(true);
    expect(log.serialize().typesHidden).toEqual(state.typesHidden);
    log.toggleType("info", true);
    expect(log.list.classList.contains("hide-info")).toBe(false);
    expect(log.serialize().typesHidden.info).toBe(false);
  });
});

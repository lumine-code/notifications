const { Emitter, CompositeDisposable, Disposable } = require("lumine");
const NotificationsLogItem = require("./notifications-log-item");
const isDuplicateNotification = require("./is-duplicate-notification");

const typeIcons = {
  fatal: "bug",
  error: "flame",
  warning: "alert",
  info: "info",
  success: "check",
  hint: "light-bulb",
};

module.exports = class NotificationsLog {
  constructor(duplicateTimeDelay, typesHidden) {
    this.duplicateTimeDelay = duplicateTimeDelay;
    this.logItems = [];
    this.destroyed = false;
    this.typesHidden = { ...typesHidden };
    this.typesInLog = new Set();
    this.emitter = new Emitter();
    this.subscriptions = new CompositeDisposable();
    this.subscriptions.add(
      lumine.notifications.onDidClearNotifications(() => this.clearLogItems()),
    );
    this.render();
    this.subscriptions.add(
      lumine.workspace.observeDockItemVisibility(this, (visible) => {
        const previous = this.dockVisible;
        this.dockVisible = visible;
        if (visible && this.suspended) this.resume();
        else if (!visible && previous) this.suspend();
      }),
      new Disposable(() => this.clearLogItems()),
    );
  }

  render() {
    let button;
    this.element = document.createElement("div");
    this.element.classList.add("notifications-log", "tab-content-separated");
    this.element.tabIndex = -1;

    const header = document.createElement("header");
    this.element.appendChild(header);

    this.list = document.createElement("ul");
    this.list.classList.add("notifications-log-items");
    this.list.tabIndex = -1;
    this.element.appendChild(this.list);
    const focusList = () => {
      if (!this.list.hidden) this.list.focus({ preventScroll: true });
    };
    this.element.addEventListener("focus", focusList);
    this.subscriptions.add(
      lumine.scrollbars.bindNavigation(this.list, { wheel: true }),
      new Disposable(() => this.element.removeEventListener("focus", focusList)),
    );
    this.empty = document.createElement("div");
    this.empty.className = "panel-empty-state";
    const tips = document.createElement("background-tips");
    const message = document.createElement("ul");
    message.className = "centered background-message";
    this.emptyMessage = document.createElement("li");
    message.append(this.emptyMessage);
    tips.append(message);
    this.empty.append(tips);
    this.element.append(this.empty);

    for (const [type, icon] of Object.entries(typeIcons)) {
      const show = !this.typesHidden[type];
      button = document.createElement("button");
      button.type = "button";
      button.classList.add(
        "notification-type",
        "btn",
        "native-key-bindings",
        "icon",
        lumine.icons.classNameFor(icon),
        type,
      );
      button.classList.toggle("show-type", show);
      this.list.classList.toggle(`hide-${type}`, !show);
      button.setAttribute("aria-label", `Show ${type} notifications`);
      button.setAttribute("aria-pressed", String(show));
      button.addEventListener("click", () => this.toggleType(type));
      this.subscriptions.add(
        lumine.tooltips.add(button, { title: `Toggle ${type} notifications` }),
      );
      header.appendChild(button);
    }

    button = document.createElement("button");
    button.type = "button";
    button.classList.add(
      "notifications-clear-log",
      "btn",
      "native-key-bindings",
      "icon",
      lumine.icons.classNameFor("trashcan"),
    );
    button.setAttribute("aria-label", "Clear notifications");
    button.addEventListener("click", (_e) =>
      lumine.commands.dispatch(lumine.views.getView(lumine.workspace), "notifications:clear-log"),
    );
    this.subscriptions.add(lumine.tooltips.add(button, { title: "Clear notifications" }));
    header.appendChild(button);

    let lastNotification = null;
    for (const notification of lumine.notifications.getNotifications()) {
      if (!isDuplicateNotification(notification, lastNotification, this.duplicateTimeDelay)) {
        this.addNotification(notification);
      }

      lastNotification = notification;
    }
    this.updateEmptyState();

    return this.subscriptions.add(new Disposable(() => this.element.remove()));
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.subscriptions.dispose();
    try {
      return this.emitter.emit("did-destroy");
    } finally {
      this.emitter.dispose();
    }
  }

  isDestroyed() {
    return this.destroyed;
  }

  getElement() {
    return this.element;
  }

  getURI() {
    return "lumine://notifications/log";
  }

  getSingletonKey() {
    return this.getURI();
  }

  getTitle() {
    return "Log";
  }

  getLongTitle() {
    return "Notifications Log";
  }

  getIconName() {
    return "bell";
  }

  getDefaultLocation() {
    return "bottom";
  }

  getAllowedLocations() {
    return ["bottom"];
  }

  serialize() {
    return {
      typesHidden: { ...this.typesHidden },
      deserializer: "notifications/NotificationsLog",
    };
  }

  toggleType(type, force) {
    if (this.destroyed) return;
    const button = this.element.querySelector(`.notification-type.${type}`);
    const hide = !button.classList.toggle("show-type", force);
    button.setAttribute("aria-pressed", String(!hide));
    this.list.classList.toggle(`hide-${type}`, hide);
    this.typesHidden[type] = hide;
    this.updateEmptyState();
    return hide;
  }

  updateEmptyState() {
    if (this.destroyed) return;
    const visible = this.typesInLog.values().some((type) => !this.typesHidden[type]);
    this.list.hidden = !visible;
    this.empty.hidden = visible;
    this.emptyMessage.textContent = this.logItems.length
      ? "No matching notifications"
      : "No notifications";
  }

  createItem(notification) {
    const logItem = new NotificationsLogItem(notification);
    logItem.onClick(() => this.emitter.emit("item-clicked", notification));
    this.typesInLog.add(notification.getType());
    this.logItems.push(logItem);
    return logItem.getElement();
  }

  addNotification(notification) {
    if (this.destroyed) return;
    const previous = this.typesInLog.size;
    const element = this.createItem(notification);
    if (this.suspended || this.inHiddenDock()) {
      if (!this.suspended) this.suspend();
      // Prepare each entry as it arrives, outside the live scrollport.
      // Reopening a busy log must not construct an entire backlog at once.
      this.pendingRows ??= this.element.ownerDocument.createDocumentFragment();
      this.pendingRows.prepend(element);
      return element;
    }
    this.list.prepend(element);
    if (this.logItems.length === 1) this.startClock();
    if (this.typesInLog.size !== previous) this.updateEmptyState();
    return element;
  }

  // A restored tab can enter an already closed dock without a visible
  // transition. Independently embedded logs continue to work outside a pane.
  inHiddenDock() {
    return this.dockVisible === false && Boolean(lumine.workspace.paneForItem(this));
  }

  suspend() {
    this.suspended = true;
    this.stopClock();
  }

  resume() {
    this.suspended = false;
    if (this.pendingRows) {
      this.list.prepend(this.pendingRows);
      this.pendingRows = null;
      this.updateEmptyState();
    }
    this.startClock();
  }

  startClock() {
    if (this.destroyed || !this.logItems.length || this.timestampInterval != null) return;
    const tick = () => {
      if (this.inHiddenDock()) return this.suspend();
      this.lastTick = Date.now();
      for (const item of this.logItems) item.updateTimestamp(this.lastTick);
    };
    this.lastTick ??= Date.now();
    if (Date.now() - this.lastTick >= 60_000) tick();
    this.timestampInterval = setInterval(tick, 60_000);
  }

  stopClock() {
    clearInterval(this.timestampInterval);
    this.timestampInterval = null;
  }

  onItemClick(callback) {
    return this.emitter.on("item-clicked", callback);
  }

  onDidDestroy(callback) {
    return this.emitter.on("did-destroy", callback);
  }

  clearLogItems() {
    this.stopClock();
    this.lastTick = null;
    this.pendingRows = null;
    this.typesInLog.clear();
    const items = this.logItems;
    this.logItems = [];
    this.list.replaceChildren();
    for (const logItem of items) {
      logItem.destroy();
    }
    this.updateEmptyState();
    return this.logItems;
  }
};

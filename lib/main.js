const { Notification, CompositeDisposable } = require("lumine");
const path = require("node:path");
const isDuplicateNotification = require("./is-duplicate-notification");
let StackTraceParser = null;
let NotificationElement = null;
let NotificationsLog = null;

const NOTIFICATIONS_LOG_URI = "lumine://notifications/log";

function getNotificationElement() {
  if (NotificationElement == null) NotificationElement = require("./notification-element");
  return NotificationElement;
}

function getNotificationsLog() {
  if (NotificationsLog == null) NotificationsLog = require("./notifications-log");
  return NotificationsLog;
}

const Notifications = {
  provideBackgroundTips() {
    return {
      packageName: "notifications",
      tips: [
        "{% if keys['notifications:toggle-log'] %}You can reread every notification you have dismissed with {{ 'notifications:toggle-log' | keystroke }}{% else %}Every notification you dismiss is kept in the notifications log, so nothing is lost.{% endif %}",
      ],
    };
  },

  isInitialized: false,
  subscriptions: null,
  duplicateTimeDelay: 500,
  lastNotification: null,
  windowRoots: null,
  logs: new Set(),

  get notificationsLog() {
    return this.logs.values().next().value ?? null;
  },

  activate() {
    const CommandLogger = require("./command-logger");
    this.subscriptions = new CompositeDisposable();
    this.windowRoots = new Map();
    this.subscriptions.add(CommandLogger.start());

    for (const notification of lumine.notifications.getNotifications()) {
      this.addNotificationView(notification);
    }
    this.subscriptions.add(
      lumine.notifications.onDidAddNotification((notification) =>
        this.addNotificationView(notification),
      ),
    );

    this.subscriptions.add(
      lumine.runtime.onWillThrowError(function ({
        message,
        url,
        line,
        originalError,
        preventDefault,
      }) {
        let match;
        if (originalError.name === "BufferedProcessError") {
          message = message.replace("Uncaught BufferedProcessError: ", "");
          return lumine.notifications.addError("Failed to start process", {
            detail: message,
            dismissable: true,
          });
        } else if (originalError.code === "ENOENT" && (match = /spawn (.+) ENOENT/.exec(message))) {
          return lumine.notifications.addError("Failed to start process", {
            description:
              "Check that the program is installed and on your PATH. If it is, report the problem to the package starting it.",
            detail: `Command: ${match[1]}\n\n${message}`,
            dismissable: true,
          });
        } else if (
          !lumine.window.isDevMode() ||
          lumine.config.get("notifications.showErrorsInDevMode")
        ) {
          preventDefault();

          // Ignore errors with no paths in them since they are impossible to trace
          if (originalError.stack && !isCoreOrPackageStackTrace(originalError.stack)) {
            return;
          }

          const options = {
            detail: url ? `${message}\n\nLocation: ${url}:${line}` : message,
            stack: originalError.stack,
            sourcePath: url || undefined,
            reportTitle: message,
            dismissable: true,
          };
          return lumine.notifications.addFatalError("Unexpected error", options);
        }
      }),
    );

    this.subscriptions.add(
      lumine.commands.add("lumine-workspace", "core:cancel", () =>
        lumine.notifications.getNotifications().map((notification) => notification.dismiss()),
      ),
    );

    this.subscriptions.add(
      lumine.config.observe("notifications.defaultTimeout", (value) => {
        return (this.visibilityDuration = value);
      }),
    );

    if (lumine.window.isDevMode()) {
      this.subscriptions.add(
        lumine.commands.add("lumine-workspace", "notifications:trigger-error", {
          description: "Raise a test error, to see how one is reported.",
          didDispatch: function () {
            try {
              // eslint-disable-next-line no-undef -- intentional ReferenceError to exercise the error notification
              return abc + 2;
            } catch (error) {
              const options = {
                detail: `${error.stack.split("\n")[0]}\n\nLocation: ${error.stack.split("\n")[1].trim()}`,
                stack: error.stack,
                sourcePath: __filename,
                reportTitle: `Uncaught ${error.stack.split("\n")[0]}`,
                dismissable: true,
              };
              return lumine.notifications.addFatalError("Unexpected error", options);
            }
          },
        }),
      );
    }

    for (const log of this.logs) this.addNotificationsLogSubscriptions(log);
    const owner = this.subscriptions;
    this.subscriptions.add(
      lumine.workspace.addOpener((uri) => {
        if (uri === NOTIFICATIONS_LOG_URI && !owner.disposed) {
          return this.createLog();
        }
      }),
    );
    this.subscriptions.add(
      lumine.commands.add("lumine-workspace", "notifications:toggle-log", {
        description: "Show or hide the log of notifications already shown.",
        didDispatch: () => this.toggleLog(),
      }),
    );
    return this.subscriptions.add(
      lumine.commands.add("lumine-workspace", "notifications:clear-log", {
        description: "Forget the notifications the log is holding.",
        didDispatch: function () {
          for (const notification of lumine.notifications.getNotifications()) {
            notification.options.dismissable = true;
            notification.dismissed = false;
            notification.dismiss();
          }
          return lumine.notifications.clear();
        },
      }),
    );
  },

  deactivate() {
    this.subscriptions?.dispose();
    for (const record of this.windowRoots?.values() ?? []) {
      record.subscription.dispose();
      for (const notification of record.notifications) notification.dismiss();
      record.element.remove();
    }
    this.windowRoots?.clear();
    if (this.notificationsPanel != null) {
      this.notificationsPanel.destroy();
    }
    for (const log of this.logs) log.destroy();

    this.subscriptions = null;
    this.notificationsElement = null;
    this.notificationsPanel = null;
    this.lastNotification = null;
    this.windowRoots = null;

    return (this.isInitialized = false);
  },

  initializeIfNotInitialized() {
    if (this.isInitialized) {
      return;
    }

    this.subscriptions.add(
      lumine.views.addViewProvider(Notification, (model) => {
        const Element = getNotificationElement();
        return new Element(model, this.visibilityDuration);
      }),
    );

    this.notificationsElement = this.ensureWindowRoot(lumine.workspace.getMainWindow()).element;

    return (this.isInitialized = true);
  },

  notificationWindow(notification) {
    const window = notification.getOptions().window;
    if (
      window &&
      !window.isDestroyed() &&
      window.getWorkspace() === lumine.workspace &&
      window.getDocument() &&
      window.getElement()
    ) {
      return window;
    }
    return lumine.workspace.getMainWindow();
  },

  ensureWindowRoot(window) {
    const roots = this.windowRoots;
    let record = roots.get(window);
    if (record) return record;
    const element = window.getDocument().createElement("lumine-notifications");
    window.getElement().appendChild(element);
    record = { element, notifications: new Set() };
    record.subscription = window.onWillDestroy(() => {
      if (this.windowRoots !== roots) return;
      roots.delete(window);
      record.subscription.dispose();
      for (const notification of record.notifications) {
        lumine.views.getView(notification).removeNotification();
        notification.dismiss();
      }
      record.element.remove();
    });
    roots.set(window, record);
    return record;
  },

  appendNotificationView(notification, view = lumine.views.getView(notification)) {
    const record = this.ensureWindowRoot(this.notificationWindow(notification));
    record.notifications.add(notification);
    record.element.appendChild(view.element);
  },

  createLog(state) {
    const Log = getNotificationsLog();
    const log = new Log(this.duplicateTimeDelay, state?.typesHidden);
    // Restoration can construct a log before activation. A concurrent opener
    // must not steal its rows or leave it behind when the package unloads.
    this.logs.add(log);
    log.onDidDestroy(() => this.logs.delete(log));
    if (this.subscriptions) this.addNotificationsLogSubscriptions(log);
    return log;
  },

  toggleLog() {
    if (!this.subscriptions || this.subscriptions.disposed) return;
    const workspace = lumine.workspace;
    const existing = workspace.getPaneItemForURI(NOTIFICATIONS_LOG_URI) ?? this.notificationsLog;
    const log = existing ?? this.createLog();
    try {
      return workspace.toggleDockItem(log);
    } finally {
      if (!existing && !workspace.paneForItem(log)) log.destroy();
    }
  },

  addNotificationsLogSubscriptions(log) {
    const owner = this.subscriptions;
    const subscriptions = new CompositeDisposable(
      log.onDidDestroy(() => {
        owner.remove(subscriptions);
        subscriptions.dispose();
      }),
      log.onItemClick((notification) => {
        if (this.subscriptions !== owner || owner.disposed || log.isDestroyed()) return;
        const view = lumine.views.getView(notification);
        view.makeDismissable();

        if (!view.element.classList.contains("remove")) {
          return;
        }
        view.restoreNotification();
        this.appendNotificationView(notification, view);
        notification.dismissed = false;
        return notification.setDisplayed(true);
      }),
    );
    owner.add(subscriptions);
    return subscriptions;
  },

  addNotificationView(notification) {
    if (notification == null || !this.subscriptions || this.subscriptions.disposed) {
      return;
    }
    this.initializeIfNotInitialized();
    if (notification.wasDisplayed()) {
      return;
    }

    if (!isDuplicateNotification(notification, this.lastNotification, this.duplicateTimeDelay)) {
      this.appendNotificationView(notification);
      for (const log of this.logs) log.addNotification(notification);
    }

    notification.setDisplayed(true);
    return (this.lastNotification = notification);
  },
};

var isCoreOrPackageStackTrace = function (stack) {
  if (StackTraceParser == null) {
    StackTraceParser = require("stacktrace-parser");
  }
  for (var { file } of Array.from(StackTraceParser.parse(stack))) {
    if (file === "<embedded>" || (typeof file === "string" && path.isAbsolute(file))) {
      return true;
    }
  }
  return false;
};

module.exports = Notifications;

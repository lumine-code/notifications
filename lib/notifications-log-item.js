const { Emitter, CompositeDisposable, Disposable } = require("lumine");
const { formatAbsolute, formatRelative } = require("./timestamp-format");

module.exports = class NotificationsLogItem {
  constructor(notification) {
    this.notification = notification;
    this.emitter = new Emitter();
    this.subscriptions = new CompositeDisposable();
    this.render();
  }

  render() {
    const notificationView = lumine.views.getView(this.notification);
    this.element = document.createElement("li");
    this.element.classList.add("notifications-log-item", this.notification.getType());
    const notificationElement = this.renderNotification(notificationView);

    this.timestamp = document.createElement("div");
    this.timestamp.classList.add("timestamp");
    this.timestampDate = this.notification.getTimestamp();
    this.subscriptions.add(
      lumine.tooltips.add(this.timestamp, { title: () => formatAbsolute(this.timestampDate) }),
    );
    this.updateTimestamp();

    this.element.appendChild(notificationElement);
    this.element.appendChild(this.timestamp);
    this.element.addEventListener("click", (e) => {
      if (e.target.closest(".btn-toolbar a, .btn-toolbar button") == null) {
        return this.emitter.emit("click");
      }
    });

    this.element.getRenderPromise = () => notificationView.getRenderPromise();
    if (this.notification.getType() === "fatal") {
      notificationView.getRenderPromise().then(() => {
        if (this.subscriptions.disposed) return;
        return this.element.replaceChild(
          this.renderNotification(notificationView),
          notificationElement,
        );
      });
    }

    return this.subscriptions.add(new Disposable(() => this.element.remove()));
  }

  renderNotification(view) {
    const message = document.createElement("div");
    message.classList.add("message");
    const original = view.element.querySelector(".content > .message");
    for (const child of original.childNodes) message.appendChild(child.cloneNode(true));

    const content = document.createElement("div");
    content.classList.add("notification-text");
    content.appendChild(message);
    const detail = this.notification.getDetail();
    if (
      this.notification.getOptions().detailCollapsed !== true &&
      detail != null &&
      String(detail).length > 0
    ) {
      const preview = document.createElement("div");
      preview.classList.add("detail-preview");
      preview.textContent = String(detail);
      content.appendChild(preview);
    }

    const buttons = document.createElement("div");
    buttons.classList.add("btn-toolbar");
    const nButtons = view.element.querySelector(".content > .meta > .btn-toolbar");
    if (nButtons != null) {
      for (const button of nButtons.children) {
        const logButton = button.cloneNode(true);
        logButton.addEventListener("click", (e) => {
          if (e.currentTarget.matches('a[href]:not([href="#"])')) return;
          const newEvent = new MouseEvent("click", e);
          button.dispatchEvent(newEvent);
        });
        for (const tooltip of lumine.tooltips.findTooltips(button)) {
          this.subscriptions.add(lumine.tooltips.add(logButton, tooltip.options));
        }
        buttons.appendChild(logButton);
      }
    }

    this.element.classList.toggle("has-log-actions", buttons.childElementCount > 0);
    const nElement = document.createElement("div");
    nElement.classList.add("notifications-log-notification", this.notification.getType());
    this.iconDisposable?.dispose();
    this.iconDisposable = lumine.icons.applyTo(
      nElement,
      { name: this.notification.getIcon(), context: "notifications-log" },
      { setData: false },
    );
    this.subscriptions.add(this.iconDisposable);
    nElement.appendChild(content);
    nElement.appendChild(buttons);
    return nElement;
  }

  getElement() {
    return this.element;
  }

  destroy() {
    if (this.subscriptions.disposed) return;
    this.subscriptions.dispose();
    try {
      return this.emitter.emit("did-destroy");
    } finally {
      this.emitter.dispose();
    }
  }

  onClick(callback) {
    return this.emitter.on("click", callback);
  }

  onDidDestroy(callback) {
    return this.emitter.on("did-destroy", callback);
  }

  updateTimestamp(now) {
    const label = formatRelative(this.timestampDate, now);
    if (this.timestamp.textContent !== label) this.timestamp.textContent = label;
  }
};

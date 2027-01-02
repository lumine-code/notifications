/*
 * decaffeinate suggestions:
 * DS101: Remove unnecessary use of Array.from
 * DS102: Remove unnecessary code created because of implicit returns
 * DS103: Rewrite code to no longer use __guard__, or convert again using --optional-chaining
 * DS206: Consider reworking classes to avoid initClass
 * DS207: Consider shorter variations of null checks
 * Full docs: https://github.com/decaffeinate/decaffeinate/blob/main/docs/suggestions.md
 */
let NotificationElement;
const fs = require("node:fs");

function isPackageLink(filename) {
  if (!filename) return false;
  try {
    return fs.lstatSync(filename, { throwIfNoEntry: false })?.isSymbolicLink() ?? false;
  } catch {
    // Error reporting must still work when the package is inaccessible.
    return false;
  }
}

const NotificationIssue = require("./notification-issue");
const TemplateHelper = require("./template-helper");
const UserUtilities = require("./user-utilities");

let nextDetailId = 0;

// The button variants the UI theme paints, and so the ones a caller can name
// in place of the colour a notification's severity would otherwise give it.
const BUTTON_VARIANTS = new Set([
  "btn-primary",
  "btn-info",
  "btn-success",
  "btn-warning",
  "btn-error",
]);

const NotificationTemplate = `\
<div class="notification-rail"><span class="notification-icon" aria-hidden="true"></span></div>
<div class="content">
  <div class="message item"></div>
  <div class="detail item">
    <div class="detail-content"></div>
    <a href="#" class="stack-toggle"></a>
    <div class="stack-container"></div>
  </div>
  <div class="meta item"></div>
</div>
<button type="button" class="close close-icon icon" aria-label="Dismiss notification"></button>
<button type="button" class="close-all btn btn-error">Close All</button>\
`;

const FatalMetaNotificationTemplate = `\
<div class="description fatal-notification"></div>
<div class="btn-toolbar">
  <a href="#" class="btn-issue btn btn-error"></a>
  <button type="button" class="btn-copy-report native-key-bindings icon" aria-label="Copy error report to clipboard" title="Copy error report to clipboard"></button>
</div>\
`;

const MetaNotificationTemplate = `\
<div class="description"></div>\
`;

const ButtonListTemplate = `\
<div class="btn-toolbar"></div>\
`;

const ButtonTemplate = `\
<a href="#" class="btn"></a>\
`;

module.exports = NotificationElement = (function () {
  NotificationElement = class NotificationElement {
    static initClass() {
      this.prototype.animationDuration = 360;
      this.prototype.visibilityDuration = 5000;
      this.prototype.autohideTimeout = null;
      this.prototype.removeNotificationTimeout = null;
    }

    constructor(model, visibilityDuration) {
      this.model = model;
      this.remaining = visibilityDuration ?? this.visibilityDuration;
      this.fatalTemplate = TemplateHelper.create(FatalMetaNotificationTemplate);
      this.metaTemplate = TemplateHelper.create(MetaNotificationTemplate);
      this.buttonListTemplate = TemplateHelper.create(ButtonListTemplate);
      this.buttonTemplate = TemplateHelper.create(ButtonTemplate);

      this.element = document.createElement("lumine-notification");
      if (this.model.getType() === "fatal") {
        this.issue = new NotificationIssue(this.model);
      }
      this.renderPromise = this.render().catch(function (e) {
        console.error(e.message);
        return console.error(e.stack);
      });

      this.model.onDidDismiss(() => this.removeNotification());

      if (!this.model.isPersistent()) {
        this.element.addEventListener("mouseenter", () => {
          this.hovered = true;
          this.pauseAutohide();
        });
        this.element.addEventListener("mouseleave", () => {
          this.hovered = false;
          this.resumeAutohide();
        });
        // Closing a temporary notification must not pin it on the way out.
        const interact = ({ target }) => {
          if (!target.closest(".close, .close-all")) this.makePersistent();
        };
        this.element.addEventListener("click", interact, true);
        this.element.addEventListener("focusin", (event) => {
          this.focused = true;
          this.pauseAutohide();
          interact(event);
        });
        this.element.addEventListener("focusout", () => {
          this.focused = false;
          this.resumeAutohide();
        });
        this.resumeAutohide();
      }

      this.element.issue = this.issue;
      this.element.getRenderPromise = this.getRenderPromise.bind(this);
    }

    getModel() {
      return this.model;
    }

    getRenderPromise() {
      return this.detailPromise
        ? Promise.all([this.renderPromise, this.detailPromise])
        : this.renderPromise;
    }

    render() {
      let metaContainer, metaContent;
      const options = this.model.getOptions();
      const detail = String(this.model.getDetail() ?? "");
      this.element.classList.add(`${this.model.getType()}`);
      this.element.classList.add("native-key-bindings", "close-icon-host");

      if (detail) {
        this.element.classList.add("has-detail");
      }
      if (this.model.isPersistent()) {
        this.element.classList.add("persistent");
      }
      if (detail && options.stack != null) {
        this.element.classList.add("has-stack");
      }

      this.element.setAttribute("tabindex", "-1");

      this.element.innerHTML = NotificationTemplate;
      this.iconElement = this.element.querySelector(".notification-icon");
      this.applyIcon();

      const message = this.element.querySelector(".content > .message");
      message.innerHTML = lumine.tools.markdown.render(this.model.getMessage());

      if (detail) {
        const detailContainer = this.element.querySelector(".content > .detail");
        const content = detailContainer.querySelector(".detail-content");
        const showDetail = () => {
          if (content.hasChildNodes()) return;
          addSplitLinesToContainer(content, detail);
          if (typeof options.detailGrammar === "string" && options.detailGrammar) {
            this.detailPromise = this.highlightDetail(content, detail, options.detailGrammar);
          }
        };
        this.renderDetailToggle(detailContainer, options.detailCollapsed === true, showDetail);

        const stack = options.stack;
        if (stack) {
          const stackToggle = detailContainer.querySelector(".stack-toggle");
          const stackContainer = detailContainer.querySelector(".stack-container");

          addSplitLinesToContainer(stackContainer, stack);

          stackToggle.addEventListener("click", (e) =>
            this.handleStackTraceToggleClick(e, stackContainer),
          );
          this.handleStackTraceToggleClick({ currentTarget: stackToggle }, stackContainer);
        }
      }

      if ((metaContent = options.description)) {
        this.element.classList.add("has-description");
        metaContainer = this.element.querySelector(".meta");
        metaContainer.appendChild(TemplateHelper.render(this.metaTemplate));
        const description = this.element.querySelector(".description");
        description.innerHTML = lumine.tools.markdown.render(metaContent);
      }

      if (options.buttons && options.buttons.length > 0) {
        this.element.classList.add("has-buttons");
        metaContainer = this.element.querySelector(".meta");
        metaContainer.appendChild(TemplateHelper.render(this.buttonListTemplate));
        const toolbar = this.element.querySelector(".btn-toolbar");
        let buttonClass = this.model.getType();
        if (buttonClass === "fatal") {
          buttonClass = "error";
        }
        buttonClass = `btn-${buttonClass}`;
        options.buttons.forEach((button) => {
          toolbar.appendChild(TemplateHelper.render(this.buttonTemplate));
          const buttonEl = toolbar.childNodes[toolbar.childNodes.length - 1];
          buttonEl.textContent = button.text;
          if (button.title != null) buttonEl.title = button.title;
          const classNames = button.className != null ? button.className.split(" ") : [];
          // The notification's own severity colours its buttons, unless the
          // caller named a variant itself — a notification offering one
          // recommended answer asks for `btn-primary` on it. Adding both would
          // leave that button wearing two variants, and which one it wore
          // would be decided by the order the active theme declared them in.
          if (!classNames.some((name) => BUTTON_VARIANTS.has(name))) {
            buttonEl.classList.add(buttonClass);
          }
          if (classNames.length > 0) {
            buttonEl.classList.add.apply(buttonEl.classList, classNames);
          }
          if (button.onDidClick != null) {
            return buttonEl.addEventListener("click", (e) => {
              return button.onDidClick.call(this, e);
            });
          }
        });
      }

      const closeButton = this.element.querySelector(".close");
      closeButton.classList.add(lumine.icons.classNameFor("x"));
      closeButton.addEventListener("click", () => this.model.dismiss());

      const closeAllButton = this.element.querySelector(".close-all");
      closeAllButton.classList.add(this.getButtonClass());
      closeAllButton.addEventListener("click", () => this.handleRemoveAllNotificationsClick());

      if (this.model.getType() === "fatal") {
        return this.renderFatalError();
      } else {
        return Promise.resolve();
      }
    }

    async highlightDetail(content, text, grammar) {
      const controller = new AbortController();
      this.detailController = controller;
      try {
        const lines = await lumine.tools.highlightText(text, grammar, {
          signal: controller.signal,
        });
        if (!lines || controller.signal.aborted) return;
        // A display layer can expand tabs or substitute visible whitespace.
        // Keep the original text whenever copying the result would change it.
        if (Array.from(lines.children, (line) => line.textContent).join("\n") !== text) return;
        content.replaceChildren(lines);
        content.classList.add("editor-colors");
      } catch {
        // The literal lines remain readable even when the grammar fails.
      } finally {
        this.detailController = null;
      }
    }

    renderDetailToggle(detail, initiallyCollapsed, showDetail) {
      detail.id = `lumine-notification-detail-${++nextDetailId}`;

      const button = detail.ownerDocument.createElement("button");
      button.type = "button";
      button.className = "detail-toggle icon-button icon-button-disclosure";
      button.setAttribute("aria-controls", detail.id);
      const setExpanded = (expanded) => {
        detail.hidden = !expanded;
        button.setAttribute("aria-expanded", String(expanded));
        const label = expanded ? "Hide details" : "Show details";
        button.setAttribute("aria-label", label);
        button.title = label;
        if (expanded) showDetail();
      };
      setExpanded(!initiallyCollapsed);
      button.addEventListener("click", () => setExpanded(detail.hidden));
      this.iconElement.before(button);
      this.iconElement.classList.add("icon-button-glyph");
      button.appendChild(this.iconElement);
    }

    renderFatalError() {
      const repoUrl = this.issue.getRepoUrl();
      const packageName = this.issue.getPackageName();

      const fatalContainer = this.element.querySelector(".meta");
      fatalContainer.appendChild(TemplateHelper.render(this.fatalTemplate));
      const fatalNotification = this.element.querySelector(".fatal-notification");

      const issueButton = fatalContainer.querySelector(".btn-issue");

      const copyReportButton = fatalContainer.querySelector(".btn-copy-report");
      copyReportButton.classList.add(lumine.icons.classNameFor("clippy"));
      lumine.tooltips.add(copyReportButton, { title: copyReportButton.getAttribute("title") });
      copyReportButton.addEventListener("click", async (e) => {
        e.preventDefault();
        try {
          const issueBody = await this.issue.getIssueBody();
          await lumine.clipboard.write(issueBody);
          lumine.notifications.addSuccess("Error report copied to the clipboard.");
        } catch (error) {
          lumine.notifications.addWarning("Unable to copy the error report.", {
            detail: error.message,
            persistent: true,
          });
        }
      });

      if (packageName != null && repoUrl != null) {
        fatalNotification.innerHTML = `The error was thrown from the <a href="${repoUrl}">${packageName} package</a>. `;
      } else if (packageName != null) {
        issueButton.remove();
        fatalNotification.textContent = `The error was thrown from the ${packageName} package. `;
      } else {
        fatalNotification.textContent = "This is likely a bug in Lumine. ";
      }

      // We only show the create issue button if it's clearly in lumine core or in a package with a repo url
      if (issueButton.parentNode != null) {
        if (packageName != null && repoUrl != null) {
          issueButton.textContent = `Open issue on the ${packageName} package`;
        } else {
          issueButton.textContent = "Open issue on lumine-code/lumine";
        }

        const promises = [];
        promises.push(this.issue.findSimilarIssues());
        if (packageName != null) {
          promises.push(UserUtilities.checkPackageUpToDate(packageName));
        }

        return Promise.all(promises).then((allData) => {
          let issue;
          const [issues, packageCheck] = Array.from(allData);

          if (
            (issues != null ? issues.open : undefined) ||
            (issues != null ? issues.closed : undefined)
          ) {
            issue = issues.open || issues.closed;
            issueButton.setAttribute("href", issue.html_url);
            issueButton.textContent = "View Issue";
            fatalNotification.innerHTML += " This issue has already been reported.";
          } else if (packageCheck != null && !packageCheck.upToDate) {
            // Only a bundled package shadowed by an older local copy can report
            // itself out of date — see `checkPackageUpToDate`.
            issueButton.remove();

            fatalNotification.innerHTML += `\
<br><br>
Locally installed core Lumine package <code>${packageName}</code> is out of date: ${packageCheck.installedVersion} installed locally;
${packageCheck.versionShippedWithLumine} included with the version of Lumine you're running.
Removing the locally installed version may fix this issue.\
`;

            const packagePath = __guard__(
              lumine.packages.getLoadedPackage(packageName),
              (x) => x.path,
            );
            if (isPackageLink(packagePath)) {
              fatalNotification.innerHTML += `\
<br><br>
It is a symbolic link at <code>${packagePath}</code>; removing that link restores the bundled version.\
`;
            }
          } else {
            fatalNotification.innerHTML +=
              " You can help by opening an issue. Copy the error report, open GitHub, and paste the report there.";
            issueButton.setAttribute("href", this.issue.getIssueUrl());
          }
        });
      } else {
        return Promise.resolve();
      }
    }

    makePersistent() {
      if (!this.model.isPersistent()) {
        this.pauseAutohide();
        this.model.makePersistent();
        this.element.classList.add("persistent");
      }
    }

    removeNotification() {
      this.pauseAutohide();
      if (!this.element.classList.contains("remove")) {
        this.element.classList.add("remove");
        return this.removeNotificationAfterTimeout();
      }
    }

    handleRemoveAllNotificationsClick() {
      for (const notification of lumine.notifications.getNotifications()) notification.dismiss();
    }

    handleStackTraceToggleClick(e, container) {
      if (typeof e.preventDefault === "function") {
        e.preventDefault();
      }
      const show = container.style.display === "none";
      const document = e.currentTarget.ownerDocument;
      e.currentTarget.replaceChildren(
        lumine.icons.create(show ? "dash" : "plus", { document }),
        show ? "Hide Stack Trace" : "Show Stack Trace",
      );
      return (container.style.display = show ? "block" : "none");
    }

    pauseAutohide() {
      if (this.autohideTimeout == null) return;
      clearTimeout(this.autohideTimeout);
      this.autohideTimeout = null;
      this.remaining = Math.max(0, this.deadline - performance.now());
    }

    resumeAutohide() {
      if (
        this.autohideTimeout != null ||
        this.hovered ||
        this.focused ||
        this.model.isPersistent() ||
        this.model.isDismissed()
      )
        return;
      this.deadline = performance.now() + this.remaining;
      this.autohideTimeout = setTimeout(() => {
        this.autohideTimeout = null;
        this.model.dismiss();
      }, this.remaining);
    }

    removeNotificationAfterTimeout() {
      if (this.element.contains(this.element.ownerDocument.activeElement)) {
        const window = lumine.workspace.getWindowForElement(this.element);
        window?.getEditorContainer().getActivePane().activate();
      }

      return (this.removeNotificationTimeout = setTimeout(() => {
        this.removeNotificationTimeout = null;
        this.detailController?.abort();
        this.iconDisposable?.dispose();
        this.iconDisposable = null;
        return this.element.remove();
      }, this.animationDuration)); // keep in sync with CSS animation
    }

    restoreNotification() {
      clearTimeout(this.removeNotificationTimeout);
      this.removeNotificationTimeout = null;
      this.element.classList.remove("remove");
      if (this.iconDisposable == null) {
        this.applyIcon();
      }
    }

    applyIcon() {
      this.iconDisposable = lumine.icons.applyTo(
        this.iconElement,
        { name: this.model.getIcon(), context: "notifications" },
        { setData: false },
      );
    }

    getButtonClass() {
      const type = `btn-${this.model.getType()}`;
      if (type === "btn-fatal") {
        return "btn-error";
      } else {
        return type;
      }
    }
  };
  NotificationElement.initClass();
  return NotificationElement;
})();

var addSplitLinesToContainer = function (container, content) {
  if (typeof content !== "string") {
    content = content.toString();
  }
  for (var line of Array.from(content.split("\n"))) {
    var div = document.createElement("div");
    div.classList.add("line");
    div.textContent = line;
    container.appendChild(div);
  }
};

function __guard__(value, transform) {
  return typeof value !== "undefined" && value !== null ? transform(value) : undefined;
}

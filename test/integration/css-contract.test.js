const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

describe("Notification status foreground pairs", () => {
  let stylesheet, container;
  beforeEach(() => {
    stylesheet = lumine.styles.addStyleSheet(
      fs.readFileSync(path.join(__dirname, "../../styles/notifications.css"), "utf8"),
      { priority: 1000 },
    );
    container = document.createElement("lumine-notifications");
    globalThis.attachToDOM(container);
  });
  afterEach(() => stylesheet.dispose());

  it("only animates the height of a dismissed notification when a visible card follows", () => {
    const makeToast = () => {
      const toast = document.createElement("lumine-notification");
      toast.style.setProperty("--notifications-max-height", "60px");
      toast.innerHTML = '<div class="content" style="height:60px">Message</div>';
      container.appendChild(toast);
      return toast;
    };
    const first = makeToast();
    const second = makeToast();
    const last = makeToast();
    const start = last.offsetTop;
    assert.ok(start > 0);
    second.classList.add("remove");
    const shrink = (toast) =>
      toast.getAnimations().find((animation) => animation.animationName === "notification-shrink");
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      assert.equal(getComputedStyle(second).visibility, "hidden");
      assert.equal(second.offsetHeight, 0);
      assert.equal(shrink(second), undefined);
      return;
    }

    const collapse = shrink(second);
    assert.ok(collapse);
    collapse.pause();
    collapse.currentTime = 240;
    assert.ok(second.offsetHeight > 0 && second.offsetHeight < 60);
    assert.ok(last.offsetTop < start);

    last.classList.add("remove");
    first.classList.add("remove");
    for (const toast of [first, second, last]) {
      assert.equal(shrink(toast), undefined);
      const fade = toast.getAnimations().find((a) => a.animationName === "notification-hide");
      assert.ok(fade);
      fade.finish();
      assert.equal(getComputedStyle(toast).visibility, "hidden");
    }
    // Reopening during the grace period restores a fully interactive card.
    second.classList.remove("remove");
    assert.equal(getComputedStyle(second).visibility, "visible");
    assert.equal(getComputedStyle(second).pointerEvents, "auto");
    assert.equal(second.offsetHeight, 60);
  });

  function pixels(color) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d");
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    return Array.from(context.getImageData(0, 0, 1, 1).data);
  }

  it("restores the original error colors and lighter details in light and dark UI palettes", () => {
    // Reference values from the palette before the overlay-tint change.
    for (const palette of [
      {
        text: "hsl(0, 90%, 56%)",
        stripe: "hsl(5, 72%, 56%)",
        body: "hsl(5, 72%, 81%)",
        foreground: "hsl(0, 90%, 16%)",
        code: "hsl(5, 67%, 74%)",
        overlay: "white",
      },
      {
        text: "hsl(9, 100%, 64%)",
        stripe: "hsl(5, 64%, 50%)",
        body: "hsl(5, 64%, 75%)",
        foreground: "hsl(9, 100%, 24%)",
        code: "hsl(5, 59%, 68%)",
        overlay: "black",
      },
    ]) {
      container.style.setProperty("--text-color-error", palette.text);
      container.style.setProperty("--background-color-error", palette.stripe);
      container.style.setProperty("--overlay-background-color", palette.overlay);
      for (const status of ["fatal", "error"]) {
        const notification = document.createElement("lumine-notification");
        notification.className = `${status} has-detail`;
        notification.innerHTML =
          '<div class="content"><div class="message item">Error</div><div class="detail item"><code>Details</code></div></div>';
        container.appendChild(notification);
        const content = getComputedStyle(notification.querySelector(".content"));
        assert.deepEqual(pixels(content.backgroundColor), pixels(palette.body));
        assert.deepEqual(pixels(content.color), pixels(palette.foreground));
        assert.deepEqual(
          pixels(getComputedStyle(notification.querySelector("code")).backgroundColor),
          pixels(palette.code),
        );
        assert.equal(
          getComputedStyle(notification.querySelector(".detail")).backgroundColor,
          "rgba(255, 255, 255, 0.3)",
        );
      }
    }
  });

  it("keeps the standard detail palette when syntax highlighting is applied", () => {
    container.style.setProperty("--syntax-background-color", "rgb(10, 20, 30)");
    container.style.setProperty("--syntax-text-color", "rgb(240, 240, 240)");
    const notification = document.createElement("lumine-notification");
    notification.className = "success has-detail";
    notification.innerHTML =
      '<div class="content"><div class="detail item"><div class="detail-content"><span>+ file</span></div></div></div>';
    container.appendChild(notification);
    const detail = notification.querySelector(".detail");
    const { backgroundColor, color } = getComputedStyle(detail);
    detail.firstElementChild.classList.add("editor-colors");
    assert.equal(getComputedStyle(detail).backgroundColor, backgroundColor);
    assert.equal(getComputedStyle(detail).color, color);

    // A bright green token from a dark theme must remain green on the pale detail.
    const token = detail.querySelector("span");
    token.style.color = "rgb(150, 230, 160)";
    const [red, green, blue] = pixels(getComputedStyle(token).webkitTextFillColor);
    assert.ok(green > Math.max(red, blue));
    assert.ok(green < 128);
  });

  it("keeps dismiss actions as readable as their notification message", () => {
    for (const status of ["fatal", "error", "warning", "info", "success", "hint"]) {
      const notification = document.createElement("lumine-notification");
      notification.className = `${status} persistent`;
      notification.innerHTML =
        '<div class="content">Message</div><div class="close">Close</div><div class="close-all btn btn-error">Close All</div>';
      container.appendChild(notification);
      const foreground = getComputedStyle(notification.querySelector(".content")).color;
      for (const action of notification.querySelectorAll(".close, .close-all")) {
        assert.equal(getComputedStyle(action).color, foreground, status);
        assert.equal(getComputedStyle(action).opacity, "1", status);
      }
    }
  });

  it("reserves the close button's space before focus and while pinned", () => {
    const notification = document.createElement("lumine-notification");
    notification.style.position = "fixed";
    notification.style.left = "-2000px";
    notification.innerHTML =
      '<div class="content"><div class="item message">Message</div></div><button class="close">Close</button>';
    container.appendChild(notification);
    const close = notification.querySelector(".close");
    const message = notification.querySelector(".message");
    const padding = getComputedStyle(message).paddingRight;
    assert.ok(parseFloat(padding) >= close.offsetWidth);
    assert.equal(getComputedStyle(close).opacity, "0");
    assert.equal(getComputedStyle(close).pointerEvents, "none");
    close.focus();
    assert.equal(getComputedStyle(close).opacity, "1");
    assert.equal(getComputedStyle(close).pointerEvents, "auto");
    assert.equal(getComputedStyle(message).paddingRight, padding);
    close.blur();
    assert.equal(getComputedStyle(close).opacity, "0");
    notification.classList.add("persistent");
    assert.equal(getComputedStyle(close).opacity, "1");
    assert.equal(getComputedStyle(message).paddingRight, padding);
  });

  it("leaves space on both sides of Close All in a stack", () => {
    const notification = document.createElement("lumine-notification");
    notification.style.animation = "none";
    notification.innerHTML =
      '<div class="content"><div class="message item">Message</div></div>' +
      '<button class="close icon icon-x"></button>' +
      '<button class="close-all btn btn-error">Close All</button>';
    container.append(notification, document.createElement("lumine-notification"));
    const close = notification.querySelector(".close");
    const all = notification.querySelector(".close-all");
    const message = notification.querySelector(".message");
    for (const persistent of [false, true]) {
      notification.classList.toggle("persistent", persistent);
      const bounds = all.getBoundingClientRect();
      const textRight =
        message.getBoundingClientRect().right - parseFloat(getComputedStyle(message).paddingRight);
      assert.ok(bounds.width > 0);
      assert.ok(close.getBoundingClientRect().left - bounds.right >= 4);
      assert.ok(bounds.left - textRight >= 4);
    }
    container.lastElementChild.remove();
    assert.equal(all.offsetWidth, 0);
  });

  it("keeps the left corners of the close button square", () => {
    container.style.setProperty("--ui-border-radius", "8px");
    const notification = document.createElement("lumine-notification");
    notification.className = "warning persistent";
    notification.innerHTML =
      '<button type="button" class="close icon icon-x" aria-label="Dismiss notification"></button>';
    container.appendChild(notification);

    const close = getComputedStyle(notification.querySelector(".close"));
    assert.equal(close.borderTopLeftRadius, "0px");
    assert.equal(close.borderBottomLeftRadius, "0px");
  });

  it("lets each diagnostic background and its readable foreground control the icon stripe", () => {
    for (const status of ["error", "warning", "info", "success"]) {
      container.style.setProperty(`--background-color-${status}`, "rgb(240, 240, 240)");
      container.style.setProperty(`--text-color-on-${status}`, "rgb(10, 20, 30)");
      const notification = document.createElement("lumine-notification");
      notification.className = status;
      notification.innerHTML = '<div class="notification-rail"></div>';
      container.appendChild(notification);
      const stripe = getComputedStyle(notification.querySelector(".notification-rail"));
      assert.equal(stripe.backgroundColor, "rgb(240, 240, 240)");
      assert.equal(stripe.color, "rgb(10, 20, 30)");
    }
  });
});

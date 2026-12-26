const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");

const CommandLogger = require("../../lib/command-logger");

describe("CommandLogger", function () {
  let element, logger, loggerDisposable;
  const dispatch = (command) => lumine.commands.dispatch(element, command);
  beforeEach((t) => {
    t.mock.method(Date, "now", () => 1_000_000);
    element = document.createElement("section");
    element.id = "some-id";
    element.className = "some-class another-class";
    logger = new CommandLogger();
    loggerDisposable = logger.start();
    return loggerDisposable;
  });
  afterEach(function () {
    return loggerDisposable.dispose();
  });
  describe("logging of commands", function () {
    it("catches the name of the command", function () {
      dispatch("foo:bar");
      return assert.equal(logger.latestEvent().name, "foo:bar");
    });
    it("catches the target of the command", function () {
      dispatch("foo:bar");
      assert.equal(logger.latestEvent().targetNodeName, "SECTION");
      assert.equal(logger.latestEvent().targetClassName, "some-class another-class");
      return assert.equal(logger.latestEvent().targetId, "some-id");
    });
    it("logs repeat commands as one command", function () {
      dispatch("foo:bar");
      dispatch("foo:bar");
      assert.equal(logger.latestEvent().name, "foo:bar");
      return assert.equal(logger.latestEvent().count, 2);
    });
    it("ignores show.bs.tooltip commands", function () {
      dispatch("show.bs.tooltip");
      return assert.notEqual(logger.latestEvent().name, "show.bs.tooltip");
    });
    it("ignores editor:display-updated commands", function () {
      dispatch("editor:display-updated");
      return assert.notEqual(logger.latestEvent().name, "editor:display-updated");
    });
    it("ignores mousewheel commands", function () {
      dispatch("mousewheel");
      return assert.notEqual(logger.latestEvent().name, "mousewheel");
    });
    return it("only logs up to `logSize` commands", function () {
      var char, i, len, ref1;
      ref1 = "abcdefghijklmnopqrstuvwxyz".split("");
      for (i = 0, len = ref1.length; i < len; i++) {
        char = ref1[i];
        dispatch(char);
      }
      return assert.equal(logger.eventLog.length, logger.logSize);
    });
  });
  return describe("formatting of text log", function () {
    it("does not output empty log items", function () {
      return assert.equal(logger.getText(), "```\n```");
    });
    it("formats commands with the time, name and target", function () {
      dispatch("foo:bar");
      return assert.equal(
        logger.getText(),
        "```\n     -0:00.0 foo:bar (section#some-id.some-class.another-class)\n```",
      );
    });
    it("omits the target ID if it has none", function () {
      element.id = "";
      dispatch("foo:bar");
      return assert.equal(
        logger.getText(),
        "```\n     -0:00.0 foo:bar (section.some-class.another-class)\n```",
      );
    });
    it("formats commands in chronological order", function () {
      dispatch("foo:first");
      dispatch("foo:second");
      dispatch("foo:third");
      return assert.equal(
        logger.getText(),
        "```\n     -0:00.0 foo:first (section#some-id.some-class.another-class)\n     -0:00.0 foo:second (section#some-id.some-class.another-class)\n     -0:00.0 foo:third (section#some-id.some-class.another-class)\n```",
      );
    });
    it("displays a multiplier for repeated commands", function () {
      dispatch("foo:bar");
      dispatch("foo:bar");
      return assert.equal(
        logger.getText(),
        "```\n  2x -0:00.0 foo:bar (section#some-id.some-class.another-class)\n```",
      );
    });
    it("logs the external data event as the last event", function () {
      var event;
      dispatch("foo:bar");
      event = {
        time: Date.now(),
        title: "bummer",
      };
      return assert.equal(
        logger.getText(event),
        "```\n     -0:00.0 foo:bar (section#some-id.some-class.another-class)\n     -0:00.0 bummer\n```",
      );
    });
    it("does not report anything older than ten minutes", function () {
      logger.logCommand({
        type: "foo:bar",
        time: Date.now() - 11 * 60 * 1000,
        target: {
          nodeName: "DIV",
        },
      });
      logger.logCommand({
        type: "wow:bummer",
        target: {
          nodeName: "DIV",
        },
      });
      return assert.equal(logger.getText(), "```\n     -0:00.0 wow:bummer (div)\n```");
    });
    return it("does not report commands that have no name", function () {
      dispatch("");
      return assert.equal(logger.getText(), "```\n```");
    });
  });
});

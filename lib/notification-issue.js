const fs = require("node:fs");
const path = require("node:path");
const { localFile, packageLookup } = require("./notification-source");
const StackTraceParser = require("stacktrace-parser");

const CommandLogger = require("./command-logger");
const UserUtilities = require("./user-utilities");

const TITLE_CHAR_LIMIT = 100; // Truncate issue title to 100 characters (including ellipsis)

function repositoryUrl(repository) {
  const url = typeof repository === "string" ? repository : repository?.url;
  if (typeof url === "string" && url.trim())
    return url
      .trim()
      .replace(/^git\+/, "")
      .replace(/\.git\/?$/, "");
}

function codeBlock(text) {
  let fenceLength = 3;
  for (const match of text.matchAll(/`+/g)) {
    fenceLength = Math.max(fenceLength, match[0].length + 1);
  }
  const fence = "`".repeat(fenceLength);
  return `${fence}\n${text}\n${fence}`;
}

module.exports = class NotificationIssue {
  constructor(notification) {
    this.normalizedStackPaths = this.normalizedStackPaths.bind(this);
    this.notification = notification;
  }

  findSimilarIssues() {
    let repoUrl = this.getRepoUrl();
    if (repoUrl == null) {
      repoUrl = "lumine-code/lumine";
    }
    const repo = repoUrl.replace(/http(s)?:\/\/(\d+\.)?github.com\//gi, "");
    const issueTitle = this.getIssueTitle();
    const query = `${issueTitle} repo:${repo}`;
    const githubHeaders = new Headers({
      accept: "application/vnd.github.v3+json",
      contentType: "application/json",
    });

    return fetch(
      `https://api.github.com/search/issues?q=${encodeURIComponent(query)}&sort=created`,
      { headers: githubHeaders },
    )
      .then((r) => (r != null ? r.json() : undefined))
      .then(function (data) {
        if ((data != null ? data.items : undefined) != null) {
          const issues = {};
          for (var issue of Array.from(data.items)) {
            if (issue.title.indexOf(issueTitle) > -1 && issues[issue.state] == null) {
              issues[issue.state] = issue;
              if (issues.open != null && issues.closed != null) {
                return issues;
              }
            }
          }

          if (issues.open != null || issues.closed != null) {
            return issues;
          }
        }
        return null;
      })
      .catch((_) => null);
  }

  getIssueUrl() {
    const repoUrl = this.getRepoUrl() ?? "https://github.com/lumine-code/lumine";
    const issueUrl = new URL(`${repoUrl.replace(/\/$/, "")}/issues/new`);
    issueUrl.searchParams.set("title", this.getIssueTitle());
    issueUrl.searchParams.set(
      "body",
      "<!-- Copy the error report from Lumine and paste it here. -->",
    );
    return issueUrl.href;
  }

  getIssueTitle() {
    let title = this.notification.getOptions().reportTitle ?? this.notification.getMessage();
    title = title.replace(process.env.LUMINE_HOME, "$LUMINE_HOME");
    if (process.platform === "win32") {
      title = title.replace(process.env.USERPROFILE, "~");
      title = title.replace(path.sep, path.posix.sep); // Standardize issue titles
    } else {
      title = title.replace(process.env.HOME, "~");
    }

    if (title.length > TITLE_CHAR_LIMIT) {
      title = title.substring(0, TITLE_CHAR_LIMIT - 3) + "...";
    }
    return title.replace(/\r?\n|\r/g, "");
  }

  getIssueBody() {
    return new Promise((resolve, _reject) => {
      if (this.issueBody) {
        return resolve(this.issueBody);
      }
      const systemPromise = UserUtilities.getOSVersion();
      const nonCorePackagesPromise = UserUtilities.getNonCorePackages();

      return Promise.all([systemPromise, nonCorePackagesPromise]).then((all) => {
        let packageMessage, packageVersion;
        const [systemName, nonCorePackages] = Array.from(all);

        const message = this.notification.getMessage();
        const options = this.notification.getOptions();
        const repoUrl = this.getRepoUrl();
        const packageName = this.getPackageName();
        if (packageName != null) {
          packageVersion = lumine.packages.getLoadedPackage(packageName)?.metadata?.version;
        }
        const copyText = "";
        const systemUser = process.env.USER;
        let rootUserStatus = "";

        if (systemUser === "root") {
          rootUserStatus = "**User**: root";
        }

        if (packageName != null && repoUrl != null) {
          packageMessage = `[${packageName}](${repoUrl}) package ${packageVersion}`;
        } else if (packageName != null) {
          packageMessage = `'${packageName}' package v${packageVersion}`;
        } else {
          packageMessage = "Lumine Core";
        }

        this.issueBody = `\
<!--
Have you read Lumine's Code of Conduct? By filing an issue, you are expected to comply with it, including treating everyone with respect: https://github.com/lumine-code/.github/blob/master/CODE_OF_CONDUCT.md

Do you want to ask a question? Are you looking for support? Use Lumine Discussions: https://github.com/orgs/lumine-code/discussions
-->

### Prerequisites

* [ ] Put an X between the brackets on this line if you have done all of the following:
    * Reproduced the problem in Safe Mode: <https://lumine-code.github.io/docs.html#troubleshooting/common-issues>
    * Followed the applicable troubleshooting steps: <https://lumine-code.github.io/docs.html#troubleshooting/common-issues>
    * Searched Lumine Discussions for common solutions: <https://github.com/orgs/lumine-code/discussions>
    * Checked that your issue isn't already filed: <https://github.com/lumine-code/lumine/issues>
    * Checked that there is not already a Lumine package that provides the described functionality: <https://github.com/lumine-code/packages>

### Description

<!-- Description of the issue -->

### Steps to Reproduce

1. <!-- First Step -->
2. <!-- Second Step -->
3. <!-- and so on… -->

**Expected behavior:**

<!-- What you expect to happen -->

**Actual behavior:**

<!-- What actually happens -->

### Versions

**Lumine**: ${lumine.application.getVersion()} ${process.arch}
**Electron**: ${process.versions.electron}
**OS**: ${systemName}
**Thrown From**: ${packageMessage}
${rootUserStatus}

### Stack Trace

${message}

${codeBlock(
  [options.detail, this.normalizedStackPaths(options.stack)]
    .filter((part) => part != null && part !== "")
    .join("\n\n"),
)}

### Commands

${CommandLogger.instance().getText()}

### Non-Core Packages

\`\`\`
${nonCorePackages.join("\n")}
\`\`\`

### Additional Information

<!-- Any additional information, configuration or data that might be necessary to reproduce the issue. -->
${copyText}\
`;
        return resolve(this.issueBody);
      });
    });
  }

  normalizedStackPaths(stack) {
    return stack != null
      ? stack.replace(
          /(^\W+at )([\w.]{2,} [(])?(.*)(:\d+:\d+[)]?)/gm,
          (m, p1, p2, p3, p4) => p1 + (p2 || "") + this.normalizePath(p3) + p4,
        )
      : undefined;
  }

  normalizePath(filename) {
    const home = (process.env.HOME || require("node:os").homedir()).replaceAll("\\", "/");
    const normalized = filename.replace(/^file:\/\/(?=\/)/, "").replaceAll("\\", "/");
    const local = normalized.replace(/^\/([a-z]:\/)/i, "$1");
    return local.replace(home, "~").replace(/.*(\/(app\.asar|node_modules\/|packages\/).*)/, "$1");
  }

  getRepoUrl() {
    const packageName = this.getPackageName();
    if (packageName == null) return;

    const { packages } = lumine;
    const url = repositoryUrl(packages.getLoadedPackage(packageName)?.metadata?.repository);
    if (url) return url;

    // Activation may have failed before the package registered its metadata.
    const directory = packages.resolvePackagePath(packageName);
    if (!directory) return;
    try {
      const metadata = JSON.parse(fs.readFileSync(path.join(directory, "package.json"), "utf8"));
      return repositoryUrl(metadata?.repository);
    } catch {
      // The missing or unreadable manifest can be the original failure.
    }
  }

  // A package can fail before activation. Its directory name is not
  // necessarily the package name, so consult the available manifests.
  getPackageNameFromFilePath(filePath) {
    for (const root of lumine.packages.getPackageDirPaths()) {
      const relative = path.relative(root, filePath);
      if (
        !relative ||
        path.isAbsolute(relative) ||
        relative === ".." ||
        relative.startsWith(".." + path.sep)
      )
        continue;
      const directory = path.join(root, relative.split(path.sep)[0]);
      const entry = lumine.packages
        .getAvailablePackages({ includeShadowed: true })
        .find((available) => path.relative(available.path, directory) === "");
      if (entry) return entry.name;
    }
  }

  getPackageName() {
    const options = this.notification.getOptions();
    if (options.packageName != null) return options.packageName;

    let loaded;
    const ownerOf = (value) => {
      const file = localFile(value);
      if (!file) return;
      loaded ??= packageLookup(lumine.packages.getLoadedPackages());
      return loaded(file) ?? this.getPackageNameFromFilePath(file);
    };

    const direct = ownerOf(options.sourcePath) ?? ownerOf(options.detail);
    if (direct != null) return direct;
    if (typeof options.stack !== "string") return;
    for (const { file } of StackTraceParser.parse(options.stack)) {
      const name = ownerOf(file);
      if (name != null) return name;
    }
  }
};

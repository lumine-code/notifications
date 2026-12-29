# notifications

A tidy way to display notifications.

Fork of [pulsar-edit/pulsar](https://github.com/pulsar-edit/pulsar) (`packages/notifications`).

## Features

- **Notification popups**: renders hint, info, success, warning, and error notifications from Lumine and its packages.
- **Quiet hints**: renders a hint on the theme's own surface without a severity color, so an aside never reads as a smaller warning.
- **Notification log**: keeps a searchable history of notifications in a dedicated panel.
- **Syntax highlighting**: highlights literal details with the grammar named by `detailGrammar`, such as `source.diff`, when you expand the notification.
- **Error reporting**: captures uncaught exceptions and presents them as persistent error notifications.
- **Configurable timeout**: hover to pause the countdown and reveal the close button, or click the message to keep it open. Persistent notifications always show the close button.

![Read the real completion notification after synchronizing a project folder.](.github/demo.png)

## Installation

To install `notifications` search for it in the Install pane of the Lumine settings, or run the command `lumine --install lumine-code/notifications`.

## Commands

Commands available in `lumine-workspace`:

- `notifications:toggle-log`: show or hide the notifications log,
- `notifications:clear-log`: dismiss and clear all notifications.

## Customization

Restyle the notification popups by adding CSS to your `styles.css`:

```css
lumine-notifications lumine-notification {
  font-size: 1.1em;
  border-radius: 6px;
}
```

## Contributing

Got ideas to make this package better, found a bug, or want to help add new features? Just drop your thoughts on GitHub. Any feedback is welcome!

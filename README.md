# Unlimited Email Extractor

A free, open source Chrome extension that finds every email address on the page you are viewing. No limit, no account, one-click copy.

## Features

- **No limit** on how many emails it collects from a page
- **Copy all** in one click, one email per line, or download a CSV
- **Auto-load all comments**: scrolls and opens more comments and replies while it collects
- Duplicates are removed
- Also finds `mailto:` links and addresses written like `name [at] site [dot] com`
- **Private**: it runs only when you click it, and sends nothing to any server

## Install

1. Download `email-extractor.zip` from the [latest release](https://github.com/mrlaboratory/Email-Extractor-Chrome-Extension/releases/latest) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the unzipped `email-extractor` folder.

Keep the folder: Chrome loads the extension from it.

## Use

1. Open a page and click the extension icon. Emails already on the page appear at once.
2. For long comment threads, click **Auto-load all comments** and keep the tab in front until it finishes.
3. Click **Copy all**.

On Facebook, open the post and switch the comment filter from "Most relevant" to "All comments" first.

It can only find emails that the page actually loads. Auto-load recognises English and Bangla button labels.

## Development

There is no build step. Edit the files in `extension/`, then press reload on `chrome://extensions`.

- `extractor.js` runs in the page: finds emails and auto-loads comments
- `popup.html`, `popup.css`, `popup.js` are the popup

To release, update `version` in `manifest.json` and push a matching tag such as `v1.0.1`. GitHub Actions builds the zip and publishes the release.

## Responsible use

Only email people who agreed to hear from you, and follow the anti-spam and privacy laws and website terms that apply to you.

## License

[MIT](LICENSE)

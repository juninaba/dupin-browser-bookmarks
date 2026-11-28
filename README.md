# Browser Bookmarks for Dupin

Search Chrome and Dia bookmarks from [Dupin](https://dupin.app). Type `bm`, a space and part of a bookmark's name or site, then press Enter to open it. Bookmarks also show up in Dupin's main search, after apps.

## Install

```sh
dupin ext install github:juninaba/dupin-browser-bookmarks
```

If `dupin` isn't on your `PATH`, run `/Applications/Dupin.app/Contents/MacOS/dupin` instead.

Then type `bm` and a space in Dupin, turn **Bookmarks** on, and allow it to read the folder of each browser you use. Deny access for any browser you don't use.

## Using it

- `bm` and a space lists bookmarks from the selected Chrome profile and all Dia profiles.
- Typing finds bookmarks by name, and by site, such as `github`.
- Enter opens the bookmark in your default browser. → or ⌘K offers **Copy URL**.
- With multiple Chrome profiles, press ⌘Enter on a bookmark or choose **Select Chrome Profile** from ⌘K. The same option appears when the `bm` search field is empty. Allow the extension's storage permission to switch profiles and remember your selection. Before you choose one, Dupin searches Chrome's `Default` profile if present, or the first profile Chrome lists.
- Each row shows the folder the bookmark is in, and, when you have more than one browser or profile, which one.

## What it reads

| Browser | Folder                                        |
| ------- | --------------------------------------------- |
| Chrome  | `~/Library/Application Support/Google/Chrome` |
| Dia     | `~/Library/Application Support/Dia/User Data` |

In each folder it reads `Local State` for the list of profiles, then `Bookmarks` and `AccountBookmarks` for the profiles it searches. Chrome keeps bookmarks saved to your Google Account in `AccountBookmarks`. Browser files are read-only, and Dupin stores your Chrome profile selection on this Mac.

## Limits

- Only `http` and `https` bookmarks appear. Dupin can't open bookmarklets or `chrome://` pages.
- A bookmark opens in your default browser, not necessarily the one it came from.
- Dupin reads the first 2 MiB of each bookmarks file, about 4,000 bookmarks; the rest of a larger file is left out. It holds up to 10,000 bookmarks in all.
- A change in your browser can take a minute to show up.

## Develop

```sh
dupin ext dev .    # keep a development copy in Dupin's extensions folder
dupin ext check .
dupin ext test .   # replay the fixtures
npx -p typescript tsc --noEmit
```

The fixtures in `fixtures/` hold their own browser folders, so tests never read your bookmarks. [`dupin.d.ts`](./dupin.d.ts) describes Dupin's extension API.

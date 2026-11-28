# Chromium Bookmarks for Dupin

Search the bookmarks of Chrome, Brave, Edge, Vivaldi, Chromium and Dia from [Dupin](https://dupin.app). Type `bm`, a space and part of a bookmark's name or site, then press Enter to open it. Bookmarks also show up in Dupin's main search, after apps.

## Install

```sh
dupin ext install github:juninaba/dupin-chromium-bookmarks
```

If `dupin` isn't on your `PATH`, run `/Applications/Dupin.app/Contents/MacOS/dupin` instead.

Then type `bm` and a space in Dupin, turn **Bookmarks** on, and allow it to read the folder of each browser you use. Dupin asks once for each of these folders that exists on your Mac.

> [!NOTE]
> Apps such as password managers create these folders for browsers you never installed, so Dupin may ask about a browser you don't use. Deny it; nothing is lost.

## Using it

- `bm` and a space lists every bookmark, under the browser and profile it comes from.
- Typing finds bookmarks by name, and by site, such as `github`.
- Enter opens the bookmark in your default browser. → or ⌘K offers **Copy URL**.
- Each row shows the folder the bookmark is in, and, when you have more than one browser or profile, which one.

## What it reads

| Browser  | Folder                                                     |
| -------- | ---------------------------------------------------------- |
| Chrome   | `~/Library/Application Support/Google/Chrome`              |
| Brave    | `~/Library/Application Support/BraveSoftware/Brave-Browser` |
| Edge     | `~/Library/Application Support/Microsoft Edge`             |
| Vivaldi  | `~/Library/Application Support/Vivaldi`                    |
| Chromium | `~/Library/Application Support/Chromium`                   |
| Dia      | `~/Library/Application Support/Dia/User Data`              |

In each folder it reads `Local State` for the list of profiles, then each profile's `Bookmarks` and `AccountBookmarks`, where Chrome keeps the bookmarks saved to your Google Account. It can only read, and it has no network access, so nothing it reads leaves your Mac.

## Limits

- Only `http` and `https` bookmarks appear. Dupin can't open bookmarklets or `chrome://` pages.
- A bookmark opens in your default browser, not necessarily the one it came from.
- Dupin reads the first 2 MiB of each bookmarks file, about 4,000 bookmarks; the rest of a larger file is left out. It holds up to 10,000 bookmarks in all.
- A change in your browser can take a minute to show up.
- Arc and Safari aren't supported.

## Develop

```sh
dupin ext dev .    # keep a development copy in Dupin's extensions folder
dupin ext check .
dupin ext test .   # replay the fixtures
npx -p typescript tsc --noEmit
```

The fixtures in `fixtures/` hold their own browser folders, so tests never read your bookmarks. [`dupin.d.ts`](./dupin.d.ts) describes Dupin's extension API.

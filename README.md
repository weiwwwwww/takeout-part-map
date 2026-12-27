# Takeout Part Map

**Which Google Photos ZIP contains this picture, and where did its JSON go?** Select your Google Takeout ZIP files together. Look up a photo, a video or an entire album before extracting anything.

[Try the sample](https://weiwwwwww.github.io/takeout-part-map/#en) · [Download one offline HTML file](https://github.com/weiwwwwww/takeout-part-map/releases/latest/download/takeout-part-map.html) · [中文说明](README.zh-CN.md)

The page works locally, with no install or sign-in. You can open the downloaded HTML while disconnected. The sample uses invented paths and needs no files.

## Find an album in three clicks

1. [Open the demo](https://weiwwwwww.github.io/takeout-part-map/#en). The selected `Tidepool.jpg` is in `S1·001`, while its JSON candidate is in `S1·002`.
2. Choose **List ZIPs for this folder**. Four media files in `Coast` point to three parts of the first series, `001`, `002` and `004`. Compare the gap at `003` with your original download list.
3. Choose **Compare paths**. A second series reuses both names. Its picture and JSON are together in `S2·001`. Keep those files separate even if the names look identical.

![Sample showing the media in part 001, its JSON in 002 and the repeated paths in a second series](assets/overview.png)

## Use your own files

- Choose or drop all the **independent ZIPs** from one export at once. A new selection replaces the last one. **ZIP inventory** lists unreadable parts, skipped entries, repeated numbers and observed gaps. Confirm the last part yourself.
- Search any fragment of a path, or enter `=Takeout/Google Photos/Coast/` for that exact folder, including case, without subfolders. Filter by series. **ZIPs to check** lists the archive names behind the current results.
- Use **Across ZIPs** to find separated pairs and **Ambiguous** to inspect multiple candidates. **Media only** and **JSON only** describe the selected files and supported names. Other parts or naming variants can change the answer.
- **Export report** saves a JSON summary with anonymous part IDs. The optional **Private list with paths** includes ZIP names and internal paths. Both apply the current result filter and keep coverage warnings for the whole selection. Review before sharing.

Keep your original ZIPs. If you extract, use separate destination folders. A name match cannot verify metadata, file equality or a complete backup.

## How the comparison works

| Situation | Rule |
| --- | --- |
| `takeout-20260309T091500Z-1-002.zip` | Group by timestamp and series, then number the part. The older `…Z-002.zip` style stays in its own group. `S1` and `S2` are labels assigned for the current selection. |
| Renamed ZIP or repeated part number | Compare only inside each affected ZIP. Other recognized parts can still pair. |
| `sea.jpg` | Look for `sea.jpg.json`, `sea.jpg.supplemental-metadata.json` or a shortened suffix down to `sea.jpg.sup.json`. Require an exact media path within a series. |
| `Jetty(1).mp4` | Also accept `Jetty.mp4.supplemental-meta(1).json`. Avoid guessing when the media extension was truncated. |
| Repeated paths | Warn on matching media or sidecar paths across the selection after Unicode NFC normalization and lowercasing. This wider check never pairs files. |

The [filename rules](src/map.mjs) cover common photos, RAW formats and videos. General album metadata and unrecognized files are counted separately. The reader uses ZIP directory records, end markers and a bounded tail search for ZIP comments. It never decompresses files or parses photos, JSON or EXIF. The page makes no upload requests and stores no results in browser storage.

Supported input is up to 400 ordinary single-disk ZIP or ZIP64 files with UTF-8 names, 250,000 directory records in total, 48 MiB of directory data per ZIP and 96 MiB across the selection. Use a desktop for large exports. Encrypted entries, unsupported names and paths over 4,096 bytes are skipped. Spanned archives and TAR files are unsupported.

## Terminal and development

Use Node.js 24 from the repository root. No dependency install is required.

```sh
node cli.mjs --demo --series S1 --find "=Takeout/Google Photos/Coast/"
node cli.mjs --view split --json ./downloads
node cli.mjs --help

node build.mjs
node --test test/*.test.mjs
```

Directories are scanned one level deep. Plain output and `--json` omit names. Add `--paths` only for a private JSON report. Exit codes are `0` for a scan without coverage warnings or a demo, `2` for partial coverage or isolated parts, and `1` for invalid input or no readable archives. A successful exit can still include ambiguous or unpaired files.

The browser and CLI share the [directory reader](src/directory.mjs) and [matching logic](src/map.mjs). The build produces [one self-contained page](docs/index.html). Tests use synthetic names, small generated archives and virtual large offsets. When reporting a naming pattern, please provide a made-up pair of paths and invented ZIP names. Keep private exports and real photos off public issue trackers.

## Background

See [Google’s export guide](https://support.google.com/accounts/answer/3024190?hl=en) and real-world reports of [paths reused in different series](https://github.com/simulot/immich-go/issues/1473) and [moved copy numbers](https://github.com/immich-app/immich/issues/30319). These reports illustrate the filenames that a migration can encounter.

Independent project. No affiliation with Google or Immich.

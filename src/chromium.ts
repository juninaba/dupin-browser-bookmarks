// Reads what Chromium browsers write to their profile folders: the profiles in `Local State`,
// and each profile's bookmark tree in `Bookmarks` (and, in Chrome, `AccountBookmarks`).

import { isWebUrl, oneLine } from './text.ts';

export interface Bookmark {
	/** Unique within its file and kept across edits: the node's `guid`, or else its `id`. */
	id: string;
	name: string;
	url: string;
	/** The folders it is in, below the root folder; shared by the bookmarks of one folder. */
	folders: readonly string[];
	/** The root folder's name, such as `Bookmarks bar`, as the browser wrote it. */
	root: string;
}

export interface Profile {
	/** The profile's folder, such as `Default` or `Profile 1`. */
	dir: string;
	/** The name the browser shows for it. */
	name: string;
}

type Node = Record<string, unknown>;

const SYNC_METADATA = '"sync_metadata"';
const NODE_ID = /^[\w.-]{1,64}$/;
const PROFILE_DIR = /^[\w .-]{1,32}$/;

function isNode(value: unknown): value is Node {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
	return typeof value === 'string' ? value : '';
}

/**
 * The web bookmarks of a tree `bookmarkTree` cut, in the order the browser lists them, or
 * `null` when it isn't one. Bookmarklets, `chrome://` pages and other URLs Dupin can't open
 * are left out, as is a node whose ID an earlier one has.
 */
export function parseBookmarks(tree: string): Bookmark[] | null {
	let data: unknown;
	try {
		data = JSON.parse(tree);
	} catch {
		return null;
	}
	if (!isNode(data)) return null;
	const roots = isNode(data.roots) ? data.roots : data;
	const found: Bookmark[] = [];
	const seen = new Set<string>();
	for (const [key, root] of Object.entries(roots)) {
		// Vivaldi keeps the bookmarks you delete in a `trash` root.
		if (key === 'trash' || !isNode(root)) continue;
		collect(root, [], oneLine(text(root.name)), found, seen);
	}
	return found;
}

function collect(
	folder: Node,
	folders: readonly string[],
	root: string,
	found: Bookmark[],
	seen: Set<string>,
): void {
	if (!Array.isArray(folder.children)) return;
	for (const node of folder.children) {
		if (!isNode(node)) continue;
		// Chrome writes a folder's `children` before its `name` and `type`, so a folder the
		// read cut off is one by its children alone, and has no name.
		if (Array.isArray(node.children)) {
			const name = oneLine(text(node.name));
			collect(node, name ? [...folders, name] : folders, root, found, seen);
			continue;
		}
		const url = text(node.url);
		if (node.type !== 'url' || !isWebUrl(url)) continue;
		const guid = text(node.guid);
		const id = NODE_ID.test(guid) ? guid : text(node.id);
		if (!NODE_ID.test(id) || seen.has(id)) continue;
		seen.add(id);
		found.push({ id, name: text(node.name), url, folders, root });
	}
}

/**
 * The JSON of a `Bookmarks` file's tree: its `roots` object, or the whole file. Chrome writes
 * its keys in order, so `sync_metadata`, a blob often as large as the tree, follows `roots`
 * and is left unread; a read that stopped inside the tree ends at the last bookmark or folder
 * it holds whole.
 */
export function bookmarkTree(contents: string, truncated: boolean): string | null {
	const key = contents.lastIndexOf(SYNC_METADATA);
	if (key >= 0) {
		const roots = /"roots"\s*:\s*\{/.exec(contents.slice(0, 64 * 1024));
		const end = /\}\s*,\s*$/.exec(contents.slice(Math.max(0, key - 64), key));
		if (roots && end) {
			return contents.slice(roots.index + roots[0].length - 1, key - end[0].length + 1);
		}
	}
	return truncated ? lastWholeNode(contents) : contents;
}

/**
 * Chrome indents its JSON by three spaces and starts each node after the first of a folder on
 * a line of its own, `}, {`, which a name can't hold: so the indent says which folders are
 * open there, and the text before it closes them as `]}` each, then `roots` and the file.
 */
function lastWholeNode(contents: string): string | null {
	let at = contents.lastIndexOf('}, {\n');
	while (at > 0) {
		const line = contents.lastIndexOf('\n', at - 1) + 1;
		const indent = at - line;
		if (line > 0 && indent >= 9 && indent % 3 === 0 && /^ *$/.test(contents.slice(line, at))) {
			return `${contents.slice(0, at + 1)}${']}'.repeat(indent / 3 - 2)}}}`;
		}
		at = contents.lastIndexOf('}, {\n', at - 1);
	}
	return null;
}

/**
 * The profiles `Local State` lists, by folder, or `null` when it lists none. Only its
 * `profile.info_cache` is parsed, since the rest holds large blobs.
 */
export function parseProfiles(localState: string): Profile[] | null {
	const key = /"info_cache"\s*:\s*\{/.exec(localState);
	if (!key) return null;
	const start = key.index + key[0].length - 1;
	const end = closingBrace(localState, start);
	if (end < 0) return null;
	let cache: unknown;
	try {
		cache = JSON.parse(localState.slice(start, end + 1));
	} catch {
		return null;
	}
	if (!isNode(cache)) return null;
	const profiles: Profile[] = [];
	for (const [dir, info] of Object.entries(cache)) {
		// Chromium names them `Default`, `Profile 1` and so on; a short ASCII name keeps each
		// item ID within 128 bytes and each cursor within 256.
		if (!PROFILE_DIR.test(dir) || dir === '.' || dir === '..') continue;
		profiles.push({ dir, name: isNode(info) ? oneLine(text(info.name)) : '' });
	}
	return profiles.length > 0 ? profiles : null;
}

/** The index of the `}` that closes the object opening at `start`, or -1. */
function closingBrace(json: string, start: number): number {
	let depth = 0;
	let quoted = false;
	for (let i = start; i < json.length; i++) {
		const char = json[i];
		if (quoted) {
			if (char === '\\') i++;
			else if (char === '"') quoted = false;
		} else if (char === '"') quoted = true;
		else if (char === '{') depth++;
		else if (char === '}' && --depth === 0) return i;
	}
	return -1;
}

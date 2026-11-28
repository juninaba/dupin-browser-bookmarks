import { DupinError, files, items as catalogue, storage } from 'dupin';
import type { Actions, CatalogueItem, ItemAction, ItemsContext, ItemsResult, Search, Views } from 'dupin';
import { bookmarkTree, parseBookmarks, parseProfiles } from './chromium.ts';
import type { Bookmark, Profile } from './chromium.ts';
import { address, host, oneLine, truncate, utf8Length } from './text.ts';

interface Browser {
	/** The `files` scope in package.json that names its user data folder. */
	scope: string;
	title: string;
}

const CHROME: Browser = { scope: 'chrome', title: 'Chrome' };
const BROWSERS: readonly Browser[] = [
	CHROME,
	{ scope: 'dia', title: 'Dia' },
];

const SELECT_CHROME_PROFILE: ItemAction = {
	title: 'Select Chrome Profile',
	run: 'selectChromeProfile',
	alternate: true,
};

/** A profile's bookmarks on this Mac, then those Chrome keeps in the signed-in account. */
const BOOKMARK_FILES = ['Bookmarks', 'AccountBookmarks'];

/** As much as `files.read` reads of a file. */
const MAX_READ_BYTES = 2 * 1024 * 1024;
const TTL_SECONDS = 60;
/** Soon, after a load that stopped because a file changed under it. */
const RETRY_SECONDS = 5;
/** What one answer may carry, with room to spare for what Dupin counts beside the text. */
const PART_ITEMS = 500;
const PART_BYTES = 960 * 1024;
/** What Dupin holds for one catalogue, likewise. */
const MAX_ITEMS = 10_000;
const MAX_BYTES = 7.5 * 1024 * 1024;

/** One bookmark file, listed under its browser and profile. */
interface Source {
	/** Names the file in cursors and item IDs, such as `chrome/Default/Bookmarks`. */
	key: string;
	scope: string;
	path: string;
	label: string;
}

/** Where the next part starts, and what the parts before it carried. */
interface Cursor {
	/** The source it is in, and the index of its next bookmark. */
	source: string;
	index: number;
	/** The source's size and checksum when the last part read it. */
	version: string;
	items: number;
	bytes: number;
}

export const search: Search = async (query) => {
	if (query || (await profilesOf(CHROME)).length < 2) return [];
	return [{ title: SELECT_CHROME_PROFILE.title, actions: [SELECT_CHROME_PROFILE] }];
};

export const views: Views = {
	async chromeProfiles({ query }) {
		const profiles = await profilesOf(CHROME);
		const selected = await selectedChromeProfile(profiles);
		const match = query.trim().toLowerCase();
		return profiles
			.filter(({ name, dir }) => name.toLowerCase().includes(match) || dir.toLowerCase().includes(match))
			.map(({ name, dir }) => ({
				id: dir,
				title: truncate(name || dir, 512),
				subtitle: dir,
				icon: dir === selected?.dir ? 'sf:checkmark' : undefined,
				actions: [{ title: 'Select Profile', run: 'setChromeProfile', data: dir }],
			}));
	},
};

export const actions: Actions = {
	selectChromeProfile: () => ({ type: 'push', view: 'chromeProfiles', title: SELECT_CHROME_PROFILE.title }),
	async setChromeProfile(dir) {
		await storage.put(dir, { key: 'chrome-profile' });
		catalogue.invalidate();
		return { type: 'pop' };
	},
};

/** The bookmarks of the selected Chrome profile and every Dia profile, in parts of 500. */
export async function items(ctx: ItemsContext): Promise<ItemsResult> {
	const resume = ctx.reason === 'more' ? readCursor(ctx.cursor) : null;
	const chromeProfiles = await profilesOf(CHROME);
	const canSwitchChromeProfile = chromeProfiles.length > 1;
	const sources = await discover(chromeProfiles);
	const tagged = canSwitchChromeProfile || new Set(sources.map((source) => source.label)).size > 1;
	const part: CatalogueItem[] = [];
	let partBytes = 0;
	let total = resume?.items ?? 0;
	let totalBytes = resume?.bytes ?? 0;
	const first = resume ? sources.findIndex((source) => source.key === resume.source) : 0;
	if (first < 0) return answer(resume, part, null, RETRY_SECONDS);
	for (let at = first; at < sources.length; at++) {
		const source = sources[at];
		const read = await readBookmarks(source);
		if (!read) continue;
		let start = 0;
		if (resume && at === first) {
			if (read.version !== resume.version) return answer(resume, part, null, RETRY_SECONDS);
			start = resume.index;
		}
		for (let index = start; index < read.bookmarks.length; index++) {
			const item = row(source, read.bookmarks[index], tagged, canSwitchChromeProfile);
			const bytes = utf8Length(JSON.stringify(item));
			if (total >= MAX_ITEMS || totalBytes + bytes > MAX_BYTES) {
				return answer(resume, part, null, TTL_SECONDS);
			}
			if (part.length >= PART_ITEMS || partBytes + bytes > PART_BYTES) {
				const next = { source: source.key, index, version: read.version, items: total, bytes: totalBytes };
				return answer(resume, part, next, TTL_SECONDS);
			}
			part.push(item);
			partBytes += bytes;
			total++;
			totalBytes += bytes;
		}
	}
	return answer(resume, part, null, TTL_SECONDS);
}

/** The first part replaces what Dupin holds; the parts after it add to it. */
function answer(
	resume: Cursor | null,
	items: CatalogueItem[],
	next: Cursor | null,
	ttl: number,
): ItemsResult {
	const more = next ? { more: true, cursor: JSON.stringify(next) } : {};
	return resume ? { type: 'update', append: items, ttl, ...more } : { items, ttl, ...more };
}

function readCursor(cursor: string | null): Cursor | null {
	try {
		const parsed: unknown = JSON.parse(cursor ?? '');
		if (typeof parsed !== 'object' || parsed === null) return null;
		const { source, index, version, items, bytes } = parsed as Record<string, unknown>;
		if (typeof source !== 'string' || typeof version !== 'string') return null;
		if (![index, items, bytes].every((n) => typeof n === 'number' && Number.isInteger(n) && n >= 0)) {
			return null;
		}
		return { source, version, index: index as number, items: items as number, bytes: bytes as number };
	} catch {
		return null;
	}
}

async function selectedChromeProfile(profiles: Profile[]): Promise<Profile | undefined> {
	if (profiles.length < 2) return profiles[0];
	try {
		const [saved] = (await storage.list({ limit: 1 })).records;
		const selected = profiles.find(({ dir }) => dir === saved?.data);
		if (selected) return selected;
	} catch (error) {
		if (!(error instanceof DupinError)) throw error;
	}
	return profiles.find(({ dir }) => dir === 'Default') ?? profiles[0];
}

/** The bookmark files of the profiles included in search. */
async function discover(chromeProfiles: Profile[]): Promise<Source[]> {
	const selected = await selectedChromeProfile(chromeProfiles);
	const sources: Source[] = [];
	for (const browser of BROWSERS) {
		const isChrome = browser === CHROME;
		const profiles = isChrome ? (selected ? [selected] : []) : await profilesOf(browser);
		const multiple = (isChrome ? chromeProfiles : profiles).length > 1;
		for (const profile of profiles) {
			const named = multiple ? `${browser.title} · ${profile.name || profile.dir}` : browser.title;
			const label = truncate(named, 64);
			for (const file of BOOKMARK_FILES) {
				const path = `${profile.dir}/${file}`;
				sources.push({ key: `${browser.scope}/${path}`, scope: browser.scope, path, label });
			}
		}
	}
	return sources;
}

/**
 * The browser's profiles, as its `Local State` lists them. A browser this Mac lacks has no
 * folder, which Dupin reports as `not-found` without asking; one waiting for consent, or
 * denied it, lists none, and Dupin shows the request to allow it under the keyword.
 */
async function profilesOf(browser: Browser): Promise<Profile[]> {
	let localState: string;
	try {
		localState = (await files.read(browser.scope, 'Local State', { limit: MAX_READ_BYTES })).text;
	} catch (error) {
		if (error instanceof DupinError) return [];
		throw error;
	}
	return parseProfiles(localState) ?? [{ dir: 'Default', name: '' }];
}

async function readBookmarks(source: Source): Promise<{ bookmarks: Bookmark[]; version: string } | null> {
	const read = await readTree(source);
	const bookmarks = read && parseBookmarks(read.tree);
	return read && bookmarks ? { bookmarks, version: read.version } : null;
}

/**
 * The file's bookmark tree, cut in a call of its own: the engine's heap is 16 MiB, so the text
 * read, up to 4 MiB in memory once it holds any non-Latin-1 name, is released before parsing.
 */
async function readTree(source: Source): Promise<{ tree: string; version: string } | null> {
	try {
		const contents = await files.read(source.scope, source.path, { limit: MAX_READ_BYTES });
		const tree = bookmarkTree(contents.text, contents.truncated);
		if (tree === null) return null;
		const checksum = /"checksum"\s*:\s*"(\w{0,32})"/.exec(contents.text.slice(0, 256))?.[1] ?? '';
		return { tree, version: `${contents.size}:${checksum}` };
	} catch (error) {
		// A profile without bookmarks has no file.
		if (error instanceof DupinError) return null;
		throw error;
	}
}

function row(source: Source, bookmark: Bookmark, tagged: boolean, canSwitchChromeProfile: boolean): CatalogueItem {
	const shown = address(bookmark.url);
	const item: CatalogueItem = {
		id: `${source.key}/${bookmark.id}`,
		title: truncate(oneLine(bookmark.name) || shown, 512),
		subtitle: truncate(shown, 256),
		url: bookmark.url,
		section: source.label,
		actions: [
			{ title: 'Copy URL', copy: bookmark.url },
			...(canSwitchChromeProfile ? [SELECT_CHROME_PROFILE] : []),
		],
	};
	const site = host(bookmark.url);
	if (site && utf8Length(site) <= 64) item.keywords = [site];
	const folder = folderLabel(bookmark);
	const accessories: NonNullable<CatalogueItem['accessories']> = [];
	if (folder) accessories.push({ text: folder });
	if (tagged) accessories.push({ tag: source.label });
	if (accessories.length > 0) item.accessories = accessories;
	return item;
}

/** The folders the bookmark is in, innermost last, cut from the front to fit an accessory. */
function folderLabel(bookmark: Bookmark): string {
	const folders = bookmark.folders.length > 0 ? [...bookmark.folders] : [bookmark.root];
	let label = folders.join('/');
	while (folders.length > 1 && utf8Length(label) > 64) {
		folders.shift();
		label = `…/${folders.join('/')}`;
	}
	return truncate(label, 64);
}

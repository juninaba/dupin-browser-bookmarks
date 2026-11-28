// Dupin measures every limit in UTF-8 bytes and rejects a whole answer over one bad field, so
// rows are cut and checked here before they reach it.

// A search for one character, not `^[\x00-\x7f]*$`: QuickJS backtracks a `*` one state per
// character, which runs out of memory on a long URL.
const NON_ASCII = /[^\x00-\x7f]/;
/** Control characters, and the line and paragraph separators the panel also breaks lines at. */
const BREAKS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g;
const NOT_IN_URL = /[\s\u0000-\u001f\u007f-\u009f]/;
const MAX_URL_BYTES = 2048;

export function utf8Length(text: string): number {
	if (!NON_ASCII.test(text)) return text.length;
	let bytes = 0;
	for (let i = 0; i < text.length; i++) {
		const code = text.charCodeAt(i);
		if (code < 0x80) bytes += 1;
		else if (code < 0x800) bytes += 2;
		else if (
			code >= 0xd800 &&
			code <= 0xdbff &&
			(text.charCodeAt(i + 1) & 0xfc00) === 0xdc00
		) {
			bytes += 4;
			i++;
		} else bytes += 3;
	}
	return bytes;
}

/** `text` in at most `max` bytes, cut between characters and ending in `…` when cut. */
export function truncate(text: string, max: number): string {
	if (utf8Length(text) <= max) return text;
	let bytes = 3;
	let end = 0;
	for (const char of text) {
		bytes += utf8Length(char);
		if (bytes > max) break;
		end += char.length;
	}
	return `${text.slice(0, end)}…`;
}

/** Text Dupin shows on one line: anything that would break it becomes a space. */
export function oneLine(text: string): string {
	return text.replace(BREAKS, ' ').trim();
}

/** Whether Dupin opens `url` from a row: `http` or `https` with a host, as its own check reads. */
export function isWebUrl(url: string): boolean {
	const scheme = /^https?:\/\//i.exec(url);
	if (!scheme || NOT_IN_URL.test(url) || utf8Length(url) > MAX_URL_BYTES) return false;
	const rest = url.slice(scheme[0].length);
	return rest !== '' && !/^[/?#]/.test(rest);
}

/** The URL without its scheme, as the row's subtitle shows it. */
export function address(url: string): string {
	return url.replace(/^https?:\/\//i, '');
}

/** The URL's host without `www.`, port or credentials, such as `github.com`. */
export function host(url: string): string {
	const authority = address(url).split(/[/?#]/, 1)[0];
	const name = authority.slice(authority.lastIndexOf('@') + 1).replace(/:\d*$/, '');
	return name.toLowerCase().replace(/^www\./, '');
}

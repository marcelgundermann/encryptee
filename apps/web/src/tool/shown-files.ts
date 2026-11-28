const SHOWN_FILES = 5;

/** The files a list shows before "and N more"; one more is shown rather than "and 1 more file". */
export function shownFiles<T>(files: readonly T[]) {
	return files.length > SHOWN_FILES + 1 ? files.slice(0, SHOWN_FILES) : files;
}

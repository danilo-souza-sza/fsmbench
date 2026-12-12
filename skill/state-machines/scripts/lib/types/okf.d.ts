export type Frontmatter = Record<string, string | string[]>;
/**
 * Frontmatter of a document: `{ data, body }`; `data` is `{}` when the text does not start with a `---` block.
 * shortcut: flat keys only — scalars, quoted strings, inline `[a, b]` lists and block `- item` lists; no nesting,
 * multi-line strings, escapes or inline comments. Swap for a YAML parser if the docs ever need more.
 */
export declare function parseFrontmatter(text: string): {
    data: Frontmatter;
    body: string;
};
/** A frontmatter key as a list (a scalar counts as one item); `null` when the key is absent. */
export declare function frontmatterList(text: string, key: string): string[] | null;
/**
 * The `index.md` every directory of the bundle should have: `files` maps path → content, for each directory that holds
 * concepts (directly or below). `collisions`: files such as `INDEX.md`, which would be the same file as `index.md`
 * on a case-insensitive filesystem — that directory gets no index until the file is renamed.
 */
export declare function buildIndexes(root: string): {
    files: Map<string, string>;
    collisions: string[];
};
/** Has the project adopted OKF? (a root `index.md` with `okf_version` in its frontmatter) */
export declare function okfOptedIn(root: string): boolean;
/** Writes the indexes that are missing or stale; returns the paths written (empty: nothing to do). */
export declare function writeIndexes(root: string): {
    written: string[];
    collisions: string[];
};
/**
 * OKF problems of an opted-in project (`null` when the project has not opted in): a machine or flow without
 * `type`, `title` or `description`, and any `index.md` that differs from what `fsmbench index` would write.
 */
export declare function checkOkf(root: string, docs: {
    name: string;
    text: string;
}[]): string[] | null;

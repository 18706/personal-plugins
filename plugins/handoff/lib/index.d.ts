/**
 * Types for `dsh-plugin-handoff`.
 *
 * Deliberately free of `@deepseek-ai/*` imports: the plugin ships no runtime
 * dependency on the Harness packages.
 */

/** Effective configuration after normalization. */
export interface HandoffConfig {
  /** Slash-command name; must match `/^[a-z][a-z0-9_-]*$/`. Default `handoff`. */
  commandName: string
  /** Absolute output directory; default `<os tmpdir>/dsh-handoff`. Relative paths are ignored. */
  directory: string
  /** Include branch, short SHA, and working-tree state. Default `true`. */
  includeGitFacts: boolean
  /** Language for the written document. Default `auto`. */
  language: 'auto' | 'en' | 'zh'
  /** Replacement protocol text, supporting `{file}` `{focus}` `{cwd}`. */
  section: string
}

/** Facts read from the workspace's git repository. */
export interface GitFacts {
  branch: string
  sha: string
  changes: string
}

/** One pending handoff. */
export interface HandoffState {
  /** Absolute path of the document. */
  file: string
  /** The next-session focus, or `''` when the user did not state one. */
  focus: string
  /** Turn ends remaining before the guidance retires. */
  turnsLeft: number
}

/** Input to {@link scaffold}. */
export interface ScaffoldInput {
  file: string
  focus: string
  cwd: string
  git: GitFacts | null
  sessionId: string
  pluginVersion: string
  now: Date
}

/**
 * Bound and validate a row's configuration.
 * @param raw - the row's `config` value.
 * @returns effective configuration.
 */
export declare function normalizeConfig(raw: unknown): HandoffConfig

/** `YYYY-MM-DD-HHmm` in local time. */
export declare function stamp(date: Date): string

/** Local time with its UTC offset, e.g. `Dec 13, 2026, 17:20:11 GMT+8`. */
export declare function humanTime(date: Date): string

/** Filename-safe ASCII slug, falling back to `handoff`. */
export declare function slugOf(text: string): string

/** Read branch, short SHA, and working-tree state; null outside git. */
export declare function gitFacts(cwd: string): Promise<GitFacts | null>

/** Render the document skeleton written before the model runs. */
export declare function scaffold(input: ScaffoldInput): string

/** Render the gated prompt section for one pending handoff. */
export declare function renderProtocol(config: HandoffConfig, state: HandoffState): string

/** Cordis plugin name. */
export declare const name: 'handoff'

/** Services required before activation. */
export declare const inject: readonly ['commands', 'systemPrompt']

/** Defaults applied by {@link normalizeConfig}. */
export declare const DEFAULTS: Readonly<HandoffConfig>

/**
 * Register the command and the prompt section against a Host context.
 * @param ctx - the plugin's Cordis context.
 * @param rawConfig - the row's `config`.
 */
export declare function apply(ctx: unknown, rawConfig?: unknown): void

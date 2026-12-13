/**
 * Types for `dsh-plugin-grill`.
 *
 * Deliberately free of `@deepseek-ai/*` imports: the plugin ships no runtime
 * dependency on the Harness packages, so its declarations must resolve for a
 * consumer that only has this package installed.
 */

/** Effective configuration after normalization. */
export interface GrillConfig {
  /** Slash-command name; must match `/^[a-z][a-z0-9_-]*$/`. Default `grill-me`. */
  commandName: string
  /** Enter plan mode when a session is armed. Default `true`. */
  planMode: boolean
  /** Question rounds allowed before the guidance switches to convergence. Default `5`. */
  maxRounds: number
  /** Upper bound on questions per round. Default `5`. */
  maxQuestionsPerRound: number
  /** Reply language for questions and summaries. Default `auto`. */
  language: 'auto' | 'en' | 'zh'
  /** Replacement guidance text, supporting `{goal}` `{round}` `{max}` `{maxQuestions}`. */
  section: string
}

/** Live state for one armed session. */
export interface GrillState {
  /** The goal verbatim, or `''` while the user has not stated one. */
  goal: string
  /** `ask_user_question` rounds observed in this session since arming. */
  rounds: number
  /** Whether this plugin turned plan mode on (and therefore must turn it off). */
  planModeOwned: boolean
}

/** Raw row configuration as written in `cordis.patch.yml`. */
export type GrillConfigInput = Partial<GrillConfig>

/**
 * Bound and validate a row's configuration.
 * @param raw - the row's `config` value.
 * @returns effective configuration.
 */
export declare function normalizeConfig(raw: unknown): GrillConfig

/**
 * Render the gated prompt section for one agent.
 * @param config - effective configuration.
 * @param state - the session's grilling state.
 * @param planActive - whether plan mode is currently in force.
 * @returns the section text.
 */
export declare function renderGuidance(config: GrillConfig, state: GrillState, planActive: boolean): string

/** Cordis plugin name. */
export declare const name: 'grill-me'

/** Services required before activation. */
export declare const inject: readonly ['commands', 'systemPrompt']

/** Defaults applied by {@link normalizeConfig}. */
export declare const DEFAULTS: Readonly<GrillConfig>

/**
 * Register the command and the prompt section against a Host context.
 * @param ctx - the plugin's Cordis context.
 * @param rawConfig - the row's `config`.
 */
export declare function apply(ctx: unknown, rawConfig?: unknown): void

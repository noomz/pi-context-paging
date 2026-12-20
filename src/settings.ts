export const DEFAULT_CONTEXT_TOKEN_BUDGET = 200_000;

export type ContextPagingSettingsSources = {
	globalSettings: unknown;
	projectSettings?: unknown;
	projectTrusted: boolean;
};

/** A token count, or `"auto"`/`"auto:<ratio>"` as a fraction of the model's context window. */
export type TokenBudgetSetting = number | { autoRatio: number };

export const DEFAULT_AUTO_BUDGET_RATIO = 0.5;

export type ResolvedContextPagingSettings = {
	enabled: boolean;
	/** The configured budget, or the default when `tokenBudgetAutoRatio` is set. */
	tokenBudget: number;
	/** Set when `tokenBudget` is `"auto"`; the budget then follows the model window. */
	tokenBudgetAutoRatio?: number;
	trimToTokens: number;
	trimToTokensExplicit: boolean;
	/** Per-model overrides keyed by exact `provider/modelId`, merged field by field. */
	modelOverrides: ReadonlyMap<string, ContextPagingModelOverride>;
	/** Override values that do not apply, so the extension can report them once. */
	settingProblems: readonly string[];
};

export type ContextPagingModelOverride = {
	enabled?: boolean;
	tokenBudget?: TokenBudgetSetting;
	trimToTokens?: number;
};

export type ContextPagingModelSettings = Omit<ResolvedContextPagingSettings, "modelOverrides" | "settingProblems" | "tokenBudgetAutoRatio"> & {
	/** True when the active model's override set `enabled`. */
	enabledByModelOverride: boolean;
	/** Present when `tokenBudget` came from `"auto"`, so resident input may raise it. */
	autoBudget?: true;
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

const MODEL_OVERRIDE_FIELDS = new Set(["enabled", "tokenBudget", "trimToTokens"]);

function readModelOverrides(
	settings: unknown,
	source: "global" | "project",
	into: Map<string, ContextPagingModelOverride>,
	problems: string[],
): void {
	if (!isRecord(settings) || !isRecord(settings.contextPaging)) return;
	const overrides = settings.contextPaging.modelOverrides;
	if (overrides === undefined) return;
	if (!isRecord(overrides)) {
		problems.push(`${source} contextPaging.modelOverrides must be an object.`);
		return;
	}
	for (const [modelKey, override] of Object.entries(overrides)) {
		const path = `${source} contextPaging.modelOverrides[${JSON.stringify(modelKey)}]`;
		if (!isRecord(override)) {
			problems.push(`${path} must be an object.`);
			continue;
		}
		const merged = { ...into.get(modelKey) };
		if (typeof override.enabled === "boolean") merged.enabled = override.enabled;
		else if (override.enabled !== undefined) problems.push(`${path}.enabled must be true or false.`);
		const tokenBudget = readTokenBudget(override);
		if (tokenBudget !== undefined) merged.tokenBudget = tokenBudget;
		else if (override.tokenBudget !== undefined) problems.push(`${path}.tokenBudget must be a positive integer, "auto", or "auto:<ratio>" with a ratio above 0 and at most 1.`);
		const trimToTokens = readTokenValue(override, "trimToTokens");
		if (trimToTokens !== undefined) merged.trimToTokens = trimToTokens;
		else if (override.trimToTokens !== undefined) problems.push(`${path}.trimToTokens must be a positive integer.`);
		for (const field of Object.keys(override)) {
			if (!MODEL_OVERRIDE_FIELDS.has(field)) problems.push(`${path} has an unknown field ${JSON.stringify(field)}.`);
		}
		into.set(modelKey, merged);
	}
}

function budgetForWindow(setting: TokenBudgetSetting, contextWindow: number | undefined): number {
	if (typeof setting === "number") return setting;
	if (contextWindow === undefined || !Number.isFinite(contextWindow) || contextWindow <= 0) {
		return DEFAULT_CONTEXT_TOKEN_BUDGET;
	}
	return Math.max(1, Math.min(Number.MAX_SAFE_INTEGER, Math.floor(contextWindow * setting.autoRatio)));
}

/**
 * Returns the settings for a model, before any session command. An `"auto"` budget is a
 * fraction of `contextWindow`, or the default budget when the window is unknown.
 * A model `tokenBudget` without a model `trimToTokens` derives its target from that budget,
 * because a top-level explicit target was chosen for the top-level budget.
 */
export function settingsForModel(
	settings: ResolvedContextPagingSettings,
	modelKey: string | undefined,
	contextWindow?: number,
): ContextPagingModelSettings {
	const { modelOverrides, tokenBudgetAutoRatio, ...base } = settings;
	const override = modelKey === undefined ? undefined : modelOverrides.get(modelKey);
	const budgetSetting = override?.tokenBudget
		?? (tokenBudgetAutoRatio === undefined ? base.tokenBudget : { autoRatio: tokenBudgetAutoRatio });
	const tokenBudget = budgetForWindow(budgetSetting, contextWindow);
	const explicitTarget = override?.trimToTokens
		?? (override?.tokenBudget === undefined && base.trimToTokensExplicit ? base.trimToTokens : undefined);
	return {
		enabled: override?.enabled ?? base.enabled,
		tokenBudget,
		trimToTokens: explicitTarget ?? defaultTrimToTokens(tokenBudget),
		trimToTokensExplicit: explicitTarget !== undefined,
		enabledByModelOverride: override?.enabled !== undefined,
		...(typeof budgetSetting === "number" ? {} : { autoBudget: true as const }),
	};
}

/**
 * Raises an `"auto"` budget that cannot hold the resident input, which paging never removes.
 * An eighth of the window is the least room kept for conversation above that input, and the room
 * left free below the window for the reply. The raised budget depends on the window alone, so it
 * stays stable while the resident estimate moves. A numeric budget is never raised.
 */
export function fitAutoBudget(
	settings: ContextPagingModelSettings,
	contextWindow: number | undefined,
	residentTokens: number,
): ContextPagingModelSettings {
	if (!settings.autoBudget || contextWindow === undefined || !Number.isFinite(contextWindow) || contextWindow <= 0) {
		return settings;
	}
	const eighth = Math.floor(contextWindow / 8);
	const tokenBudget = Math.floor(contextWindow) - eighth;
	if (residentTokens + eighth <= settings.tokenBudget || tokenBudget <= settings.tokenBudget) return settings;
	if (settings.trimToTokensExplicit) return { ...settings, tokenBudget };
	// A target below the resident input would evict all history at every cut.
	const resident = Math.min(Math.ceil(residentTokens), tokenBudget - 1);
	return { ...settings, tokenBudget, trimToTokens: resident + defaultTrimToTokens(tokenBudget - resident) };
}

function readEnabledSetting(settings: unknown): boolean | undefined {
	if (!isRecord(settings) || !isRecord(settings.contextPaging)) return undefined;
	return typeof settings.contextPaging.enabled === "boolean"
		? settings.contextPaging.enabled
		: undefined;
}

function readTokenSetting(settings: unknown, key: "trimToTokens"): number | undefined {
	if (!isRecord(settings) || !isRecord(settings.contextPaging)) return undefined;
	return readTokenValue(settings.contextPaging, key);
}

function readTokenBudgetSetting(settings: unknown): TokenBudgetSetting | undefined {
	if (!isRecord(settings) || !isRecord(settings.contextPaging)) return undefined;
	return readTokenBudget(settings.contextPaging);
}

function readTokenBudget(record: Record<string, unknown>): TokenBudgetSetting | undefined {
	const value = record.tokenBudget;
	if (typeof value !== "string") return readTokenValue(record, "tokenBudget");
	if (value === "auto") return { autoRatio: DEFAULT_AUTO_BUDGET_RATIO };
	if (!value.startsWith("auto:")) return undefined;
	const ratioText = value.slice("auto:".length);
	const autoRatio = Number(ratioText);
	return ratioText.trim() !== "" && Number.isFinite(autoRatio) && autoRatio > 0 && autoRatio <= 1
		? { autoRatio }
		: undefined;
}

function readTokenValue(record: Record<string, unknown>, key: "tokenBudget" | "trimToTokens"): number | undefined {
	const value = record[key];
	return typeof value === "number" && Number.isSafeInteger(value) && value > 0
		? value
		: undefined;
}

/** Computes the adaptive target without rounding an integer product before division. */
export function defaultTrimToTokens(tokenBudget: number): number {
	return Math.max(1, Number(BigInt(tokenBudget) * 7n / 10n));
}

/** Resolves trusted-project values over global values, then derives implicit targets. */
export function resolveContextPagingSettings(
	sources: ContextPagingSettingsSources,
): ResolvedContextPagingSettings {
	const projectSettings = sources.projectTrusted ? sources.projectSettings : undefined;
	const budgetSetting = readTokenBudgetSetting(projectSettings)
		?? readTokenBudgetSetting(sources.globalSettings)
		?? DEFAULT_CONTEXT_TOKEN_BUDGET;
	const tokenBudget = typeof budgetSetting === "number" ? budgetSetting : DEFAULT_CONTEXT_TOKEN_BUDGET;
	const explicitTarget = readTokenSetting(projectSettings, "trimToTokens")
		?? readTokenSetting(sources.globalSettings, "trimToTokens");
	const modelOverrides = new Map<string, ContextPagingModelOverride>();
	const settingProblems: string[] = [];
	readModelOverrides(sources.globalSettings, "global", modelOverrides, settingProblems);
	readModelOverrides(projectSettings, "project", modelOverrides, settingProblems);
	return {
		enabled: readEnabledSetting(projectSettings)
			?? readEnabledSetting(sources.globalSettings)
			?? true,
		tokenBudget,
		...(typeof budgetSetting === "number" ? {} : { tokenBudgetAutoRatio: budgetSetting.autoRatio }),
		trimToTokens: explicitTarget ?? defaultTrimToTokens(tokenBudget),
		trimToTokensExplicit: explicitTarget !== undefined,
		modelOverrides,
		settingProblems,
	};
}

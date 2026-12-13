<!--
  - Copyright RPSoft 2019,2023. All Rights Reserved.
  - This file is part of RPSoft Tower.
  -
  - Tower is free software: you can redistribute it and/or modify
  - it under the terms of the GNU General Public License as published by
  - the Free Software Foundation; either version 3 of the License, or
  - (at your option) any later version.
  -
  - Tower is distributed in the hope that it will be useful,
  - but WITHOUT ANY WARRANTY; without even the implied warranty of
  - MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
  - GNU General Public License for more details.
  -
  - You should have received a copy of the GNU General Public License
  - along with Tower. If not, see http:www.gnu.org/licenses/gpl-3.0.html.
  -->

<template>
	<div class="tower-rules">
		<div v-if="rules.length === 0" class="tower-token-assignments__empty">
			<slot name="empty">
				<div class="tw:font-medium">No configuration rules configured.</div>
				<div class="tower-token-assignments__count">
					Add a rule to associate configurations with this connection. Without
					rules, the connection is not used.
				</div>
			</slot>
		</div>
		<ul
			v-else
			:aria-label="listLabel ?? 'Configuration rules'"
			class="tower-upload-list"
		>
			<li
				v-for="rule of rules"
				:key="rule.key"
				:class="{
					'tower-upload--removed': rule.removed,
					'tower-upload--open': expanded.has(rule.key),
				}"
				:data-rule="rule.key"
				class="tower-upload"
			>
				<div class="tower-upload__row">
					<q-btn
						:aria-controls="`tower-rule-${rule.key}`"
						:aria-expanded="expanded.has(rule.key) ? 'true' : 'false'"
						:aria-label="`${expanded.has(rule.key) ? 'Collapse' : 'Expand'} ${labelOf(rule)}`"
						:disable="rule.removed"
						:icon="
							expanded.has(rule.key)
								? 'sym_o_expand_more'
								: 'sym_o_chevron_right'
						"
						flat
						padding="xs"
						@click="toggle(rule.key)"
					/>
					<q-icon
						:name="icon ?? 'sym_o_filter_alt'"
						class="tower-upload__icon"
						size="1.125rem"
					/>
					<div class="tw:flex-1 tw:min-w-0">
						<!-- What the item is, such as the Secret it writes -->
						<slot :rule="rule" name="title" />
						<template v-if="restricted(rule.item).length > 0">
							<div class="tower-rule__summary">
								<span
									v-for="base of restricted(rule.item)"
									:key="base"
									class="tower-rule__condition"
									>{{ base }}:
									<span
										v-if="conditionOf(rule.item, base).kind === 'value'"
										class="tower-rule__value"
										>{{ rule.item[base] }}</span><span
										v-else
										class="tower-rule__empty"
										>Empty value only</span
									></span
								>
							</div>
							<div
								v-if="restricted(rule.item).length < bases.length"
								class="tower-upload__scope"
							>
								All other bases: Any value
							</div>
						</template>
						<template v-else>
							<div class="tower-rule__summary">All configurations</div>
							<div class="tower-rule__broad">
								<q-icon name="sym_o_warning" size="0.875rem" />
								All bases match any value.
							</div>
						</template>
						<div
							v-if="secretPrefixes && prefixesOfItem(rule.item).length > 0"
							class="tower-upload__scope"
						>
							Only {{ secretPrefixes }} starting with
							<span class="tower-rule__value">{{
								prefixesOfItem(rule.item).join(', ')
							}}</span>
						</div>
					</div>
					<span
						v-if="!rule.removed && errorOf?.(rule)"
						class="tower-rule__error"
						><q-icon name="sym_o_error" size="0.875rem" />{{
							errorOf(rule)
						}}</span
					>
					<span
						v-if="stateOf(rule) !== 'saved'"
						class="tower-pending tw:mt-0"
						>{{ stateText(rule) }}</span
					>
					<q-btn
						v-if="rule.removed"
						:aria-label="`Keep the ${labelOf(rule)}`"
						class="tower-btn-secondary"
						flat
						label="Keep"
						no-caps
						padding="xs sm"
						@click="rule.removed = false"
					/>
					<q-btn
						v-else
						:aria-label="`Remove ${labelOf(rule)}`"
						class="tower-token-table__action"
						flat
						icon="sym_o_delete"
						padding="xs"
						@click="remove(rule)"
					/>
				</div>

				<div
					v-if="expanded.has(rule.key) && !rule.removed"
					:id="`tower-rule-${rule.key}`"
					class="tower-upload__editor"
				>
					<!-- Fields of the item other than its scope -->
					<slot :rule="rule" name="editor" />
					<div>
						<div class="tower-scp__subtitle">Configuration scope</div>
						<div class="tower-connection__description">
							{{
								scopeText ??
								'For each base, choose a value, Any value (every value, also none) or Empty value only (configurations without a value).'
							}}
						</div>
					</div>
					<div class="tower-upload__scope-fields">
						<tower-select
							v-for="base of bases"
							:key="base.name"
							:label="base.name"
							:model-value="selected(rule.item, base.name)"
							:options="optionsOf(base.name)"
							option-label="label"
							outlined
							@update:model-value="
								setCondition(
									rule.item,
									base.name,
									($event as ConditionOption).condition,
								)
							"
						>
							<template #prepend>
								<q-icon
									:name="base.icon || 'sym_o_domain'"
									class="tower-token-table__icon"
									size="1rem"
								/>
							</template>
						</tower-select>
					</div>
					<q-input
						v-if="secretPrefixes"
						:hint="`Separated by commas. Variables of the configurations this rule matches can refer only to ${secretPrefixes} that start with one of these. Empty: any that the connection can read.`"
						:model-value="prefixesText(rule)"
						class="tower-rule__prefixes"
						label="Allowed secret prefixes"
						outlined
						@update:model-value="setPrefixes(rule, `${$event ?? ''}`)"
					/>
					<div class="tower-rule__match" role="status">
						<span class="tw:font-medium">Matches:</span>
						{{ matchText(rule.item) }}
						<slot :rule="rule" name="match" />
					</div>
				</div>
			</li>
		</ul>
	</div>
</template>

<script lang="ts" setup>
import { nextTick, Ref, ref } from 'vue';
import TowerSelect from 'components/basic/towerSelect.vue';
import {
	ConditionOption,
	conditionOf,
	conditionOption,
	conditionOptions,
	prefixesFrom,
	prefixesOfItem,
	Rule,
	RuleItem,
	RuleState,
	ruleStateOf,
	setCondition,
} from 'components/connections/configurationRules';

const props = defineProps<{
	rules: Array<Rule>;
	bases: Array<{ name: string; icon?: string }>;
	models: Map<string, Array<string>>;
	// What an item is called, "rule" unless given
	noun?: string | undefined;
	listLabel?: string | undefined;
	icon?: string | undefined;
	scopeText?: string | undefined;
	// An item's name for assistive technologies, such as "Secret billing"
	label?: ((rule: Rule) => string) | undefined;
	// Its first problem, shown on the row while it is collapsed
	errorOf?: ((rule: Rule) => string) | undefined;
	// Fields of a new item other than its bases
	blank?: (() => RuleItem) | undefined;
	// What the rule's secrets are called, such as "secret names": shows the
	// prefixes of the secrets a rule allows (__prefixes__)
	secretPrefixes?: string | undefined;
}>();

const emit = defineEmits(['update:rules']);

//====================================================
// Const
//====================================================
const STATE: Record<RuleState, string> = {
	saved: '',
	new: 'New',
	modified: 'Modified',
	removed: 'Removed when you save',
};

//====================================================
// Data
//====================================================
const expanded: Ref<Set<string>> = ref(new Set());
// Prefixes as typed, by rule: kept, so that a comma being typed stays
const prefixDrafts: Ref<Map<string, string>> = ref(new Map());
let ruleKey = 0;

//====================================================
// Methods
//====================================================
// Bases that restrict the match: a value, or an empty value only
const restricted = (item: RuleItem) =>
	props.bases
		.map((base) => base.name)
		.filter((name) => conditionOf(item, name).kind !== 'any');

const optionsOf = (base: string) =>
	conditionOptions(props.models.get(base) ?? []);

const selected = (item: RuleItem, base: string) =>
	conditionOption(optionsOf(base), conditionOf(item, base));

const prefixesText = (rule: Rule) =>
	prefixDrafts.value.get(rule.key) ?? prefixesOfItem(rule.item).join(', ');

const setPrefixes = (rule: Rule, text: string) => {
	prefixDrafts.value = new Map(prefixDrafts.value).set(rule.key, text);
	const prefixes = prefixesFrom(text);
	if (prefixes.length > 0) {
		rule.item.__prefixes__ = prefixes;
	} else {
		delete rule.item.__prefixes__;
	}
};

const conditionText = (item: RuleItem, name: string) => {
	const condition = conditionOf(item, name);
	return condition.kind === 'value'
		? `${name} is ${condition.value}`
		: `${name} has no value`;
};

const labelOf = (rule: Rule) =>
	props.label?.(rule) ?? `rule for ${nameOf(rule.item)}`;

const stateText = (rule: Rule) => {
	const state = stateOf(rule);
	return state === 'new' ? `New ${props.noun ?? 'rule'}` : STATE[state];
};

const nameOf = (item: RuleItem) => {
	const names = restricted(item);
	return names.length === 0
		? 'all configurations'
		: names
				.map(
					(name) =>
						`${name}: ${conditionOf(item, name).kind === 'value' ? item[name] : 'Empty value only'}`,
				)
				.join(', ');
};

const matchText = (item: RuleItem) => {
	const names = restricted(item);
	if (names.length === 0) {
		return 'every configuration, whatever its base values.';
	}
	const conditions = names
		.map((name) => conditionText(item, name))
		.join(' and ');
	return names.length === props.bases.length
		? `configurations where ${conditions}.`
		: `configurations where ${conditions}, with any value of the other bases.`;
};

const stateOf = (rule: Rule) => ruleStateOf(rule, props.bases);

const toggle = (key: string) => {
	const next = new Set(expanded.value);
	if (next.has(key)) {
		next.delete(key);
	} else {
		next.add(key);
	}
	expanded.value = next;
};

// A saved rule stays until saving; a new one just goes
const remove = (rule: Rule) => {
	if (rule.saved) {
		rule.removed = true;
	} else {
		emit(
			'update:rules',
			props.rules.filter((el) => el !== rule),
		);
	}
};

/**
 * Starts the editing of saved rules, opening the only one
 */
const reset = (items: Array<RuleItem>): Array<Rule> => {
	prefixDrafts.value = new Map();
	const rules = items.map((item) => ({
		key: `r${++ruleKey}`,
		item: { ...item },
		saved: { ...item },
		removed: false,
	}));
	const first = rules[0];
	expanded.value = new Set(rules.length === 1 && first ? [first.key] : []);
	return rules;
};

/**
 * Adds a rule that matches everything until a base is chosen
 */
const add = async () => {
	const item: RuleItem = { ...(props.blank?.() ?? {}) };
	for (const base of props.bases) {
		item[base.name] = null;
	}
	const rule: Rule = {
		key: `r${++ruleKey}`,
		item,
		saved: null,
		removed: false,
	};
	emit('update:rules', [...props.rules, rule]);
	expanded.value = new Set(expanded.value).add(rule.key);
	await nextTick();
	const editor = document.querySelector<HTMLElement>(
		`[data-rule="${rule.key}"] .tower-upload__editor`,
	);
	editor?.scrollIntoView({ block: 'nearest' });
	editor?.querySelector<HTMLInputElement>('input')?.focus();
};

/**
 * Opens items, such as the ones with errors
 */
const expand = (keys: Array<string>) => {
	expanded.value = new Set([...expanded.value, ...keys]);
};

defineExpose({ add, reset, expand });
</script>

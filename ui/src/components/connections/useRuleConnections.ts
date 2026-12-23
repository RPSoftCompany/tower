/*
 * Copyright RPSoft 2019,2023. All Rights Reserved.
 * This file is part of RPSoft Tower.
 *
 * Tower is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 3 of the License, or
 * (at your option) any later version.
 *
 * Tower is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with Tower. If not, see http:www.gnu.org/licenses/gpl-3.0.html.
 */

import { computed, nextTick, onMounted, Ref, ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import { towerAxios } from 'boot/axios';
import { withSecrets } from 'components/connections/credentials';
import { basesStore } from 'stores/bases';
import { navigationStore, UnsavedEditor } from 'stores/navigation';
import { ConfigurationModel } from 'components/configurationModel/configurationModel';
import {
	Rule,
	RuleItem,
	ruleStateOf,
} from 'components/connections/configurationRules';

// A connection whose items select the configurations it serves
export interface RuleConnection {
	_id?: string;
	system: string;
	enabled: boolean;
	items: Array<RuleItem>;
}

// What the rules section of a page exposes
export interface RulesSection {
	reset: (items: Array<RuleItem>) => Array<Rule>;
	// Opens items, such as the ones with errors
	expand?: (keys: Array<string>) => void;
	// Adds an item and opens it
	add?: () => void;
}

export interface RuleConnectionOptions<T extends RuleConnection> {
	system: string;
	// A new connection
	blank: () => T;
	// Defaults of fields missing in saved connections
	normalize?: (connection: T) => T;
	// The number of changed fields, rules aside
	changes: (now: T, then: T) => number;
	// Credentials, write-only: one not changed is not sent
	secrets?: Array<string>;
	errors: (now: T) => Map<string, string>;
	title: (connection: T | null) => string;
	// Values the search matches; never secrets
	searchable: (connection: T) => Array<unknown>;
	// Shown on the save bar while a new connection is incomplete
	incompleteText?: string;
	// The item saved for a rule; by default only its restricted bases, as a
	// missing base matches any value
	itemOf?: (rule: Rule) => RuleItem;
	// Problems of one rule, such as a missing field besides its bases
	ruleErrors?: (rule: Rule) => Array<string>;
	// Set when a connection needs at least one item: the problem shown
	requiredItemsText?: string;
}

export const same = (a: unknown, b: unknown) => (a ?? '') === (b ?? '');

export const rulesText = (count: number) =>
	count === 1 ? '1 configuration rule' : `${count} configuration rules`;

// The end of an identifier tells them apart without showing all of it
export const shortId = (id: string | undefined | null) =>
	id ? `…${id.slice(-4)}` : '';

/**
 * Editing of the connections of one system whose items are configuration
 * rules (Secrets Manager, Key Vault): the list, one connection at a time,
 * validation that waits for a touch on new connections, saving, discarding,
 * deleting and asking before leaving unsaved changes.
 */
export const useRuleConnections = <T extends RuleConnection>(
	options: RuleConnectionOptions<T>,
) => {
	const $q = useQuasar();
	const basesSt = basesStore();
	const navigationSt = navigationStore();

	const connections: Ref<Array<T>> = ref([]);
	const models: Ref<Map<string, Array<string>>> = ref(new Map());
	const loading = ref(false);
	const loadError = ref(false);
	const saving = ref(false);
	const search = ref('');

	const selectedId: Ref<string | null> = ref(null);
	const saved: Ref<T | null> = ref(null);
	const draft: Ref<T | null> = ref(null);
	const rules: Ref<Array<Rule>> = ref([]);
	const rulesSection: Ref<RulesSection | null> = ref(null);
	const touched: Ref<Set<string>> = ref(new Set());
	const showErrors = ref(false);

	const detailOpen = ref(false);
	const switchDialog = ref(false);
	const deleteDialog = ref(false);
	const pendingId: Ref<string | null> = ref(null);
	const formArea: Ref<HTMLElement | null> = ref(null);

	// Loaded once, so that a connection of the address can be found
	const loaded = ref(false);
	const canShow = (id: string) =>
		id === 'new' || connections.value.some((el) => el._id === id);

	const isNew = computed(() => selectedId.value === 'new');

	const countText = computed(() =>
		connections.value.length === 1
			? '1 connection'
			: `${connections.value.length} connections`,
	);

	const shownConnections = computed(() => {
		const text = search.value.trim().toLowerCase();
		if (!text) {
			return connections.value;
		}
		return connections.value.filter((el) =>
			options
				.searchable(el)
				.some((value) => `${value ?? ''}`.toLowerCase().includes(text)),
		);
	});

	const pendingTitle = computed(() => {
		if (pendingId.value === 'new') {
			return 'a new connection';
		}
		const next = connections.value.find((el) => el._id === pendingId.value);
		return next ? options.title(next) : 'another connection';
	});

	const activeRules = computed(() => rules.value.filter((el) => !el.removed));

	const changeCount = computed(() => {
		const now = draft.value;
		const then = saved.value;
		if (!now || !then) {
			return 0;
		}
		if (isNew.value) {
			return 1;
		}
		return (
			options.changes(now, then) +
			rules.value.filter((el) => ruleStateOf(el, basesSt.getBases) !== 'saved')
				.length
		);
	});

	const errors = computed(() =>
		draft.value ? options.errors(draft.value) : new Map<string, string>(),
	);

	const ruleErrorsOf = (rule: Rule) =>
		rule.removed ? [] : (options.ruleErrors?.(rule) ?? []);

	const problems = computed(() => {
		const list = [...errors.value.values()];
		for (const rule of activeRules.value) {
			for (const problem of ruleErrorsOf(rule)) {
				if (!list.includes(problem)) {
					list.push(problem);
				}
			}
		}
		if (options.requiredItemsText) {
			if (activeRules.value.length === 0) {
				list.push(options.requiredItemsText);
			}
		} else if (
			// An empty list is not saved by the backend, so the last rule would stay
			!isNew.value &&
			(saved.value?.items.length ?? 0) > 0 &&
			activeRules.value.length === 0
		) {
			list.push(
				'The last rule cannot be removed. Delete the connection instead.',
			);
		}
		return list;
	});

	const showSummary = computed(
		() =>
			problems.value.length > 0 && (showErrors.value || touched.value.size > 0),
	);

	const saveBlockedText = computed(() => {
		if (problems.value.length === 0) {
			return '';
		}
		if (!showSummary.value) {
			return (
				options.incompleteText ?? 'Complete the required connection details.'
			);
		}
		return problems.value.length === 1
			? (problems.value[0] ?? '')
			: `${problems.value.length} problems to fix`;
	});

	const errorOf = (field: string) =>
		showErrors.value || touched.value.has(field)
			? (errors.value.get(field) ?? '')
			: '';

	const touch = (field: string) => {
		touched.value = new Set(touched.value).add(field);
	};

	const load = async () => {
		loading.value = true;
		loadError.value = false;
		try {
			const filter = { where: { system: options.system } };
			const [list, modelList] = await Promise.all([
				towerAxios.get(`/connections?filter=${JSON.stringify(filter)}`),
				towerAxios.get(
					`/configurationModels?filter=${JSON.stringify({ order: 'name ASC' })}`,
				),
			]);
			// The order is kept: the first matching connection is used
			connections.value = (list.data as Array<T>).map((el) => {
				const connection = { ...el, items: el.items ?? [] };
				return options.normalize ? options.normalize(connection) : connection;
			});
			const map = new Map<string, Array<string>>();
			for (const model of modelList.data as Array<ConfigurationModel>) {
				map.set(model.base, [...(map.get(model.base) ?? []), model.name]);
			}
			models.value = map;
			loaded.value = true;
		} catch (e) {
			loadError.value = true;
		}
		loading.value = false;
	};

	const clear = () => {
		selectedId.value = null;
		saved.value = null;
		draft.value = null;
		rules.value = [];
		detailOpen.value = false;
	};

	const select = async (id: string) => {
		selectedId.value = id;
		detailOpen.value = true;
		touched.value = new Set();
		showErrors.value = id !== 'new';
		const found =
			id === 'new'
				? options.blank()
				: connections.value.find((el) => el._id === id);
		if (!found) {
			clear();
			return;
		}
		saved.value = { ...found, items: found.items.map((el) => ({ ...el })) };
		draft.value = { ...found, items: [] };
		await nextTick();
		rules.value = rulesSection.value?.reset(found.items) ?? [];
		if (id === 'new') {
			formArea.value?.querySelector<HTMLInputElement>('input')?.focus();
		}
	};

	const requestSelect = (id: string) => {
		if (id === selectedId.value) {
			detailOpen.value = true;
			return;
		}
		if (changeCount.value > 0) {
			pendingId.value = id;
			switchDialog.value = true;
			return;
		}
		void select(id);
	};

	const confirmSwitch = () => {
		if (pendingId.value) {
			void select(pendingId.value);
		}
		pendingId.value = null;
	};

	const discard = () => {
		if (isNew.value) {
			clear();
		} else if (selectedId.value) {
			void select(selectedId.value);
		}
	};

	// Every base: a value, null for any value, left out for an empty value only
	const itemOf = (rule: Rule) => {
		const item: RuleItem = {};
		for (const base of basesSt.getBases) {
			const value = rule.item[base.name];
			if (value === null || (value !== undefined && value !== '')) {
				item[base.name] = value;
			}
		}
		// Prefixes of the secrets the rule allows, where there are some
		if (
			Array.isArray(rule.item.__prefixes__) &&
			rule.item.__prefixes__.length > 0
		) {
			item.__prefixes__ = rule.item.__prefixes__;
		}
		return item;
	};

	const toItem = options.itemOf ?? itemOf;

	const save = async (): Promise<boolean> => {
		const now = draft.value;
		if (!now || saving.value || problems.value.length > 0) {
			return false;
		}
		saving.value = true;
		try {
			const response = await towerAxios.patch('/connections', {
				...withSecrets(now, options.secrets ?? []),
				items: activeRules.value.map(toItem),
			});
			const id = `${response.data?._id ?? now._id ?? ''}`;
			await load();
			await select(id);
			$q.notify({
				color: 'positive',
				position: 'top',
				message: 'Connection saved successfully',
			});
			saving.value = false;
			return true;
		} catch (e) {
			$q.notify({
				color: 'negative',
				position: 'top',
				icon: 'sym_o_error',
				message: 'Error saving connection',
			});
		}
		saving.value = false;
		return false;
	};

	const saveAndSwitch = async () => {
		const next = pendingId.value;
		pendingId.value = null;
		if ((await save()) && next) {
			await select(next);
		}
	};

	const askDelete = () => {
		if (isNew.value) {
			discard();
		} else {
			deleteDialog.value = true;
		}
	};

	const deleteConnection = async () => {
		const id = saved.value?._id;
		if (!id) {
			return;
		}
		try {
			await towerAxios.delete(`/connections/${id}`);
			clear();
			await load();
			$q.notify({
				color: 'positive',
				position: 'top',
				message: 'Connection removed successfully',
			});
		} catch (e) {
			$q.notify({
				color: 'negative',
				position: 'top',
				icon: 'sym_o_error',
				message: 'Error deleting connection',
			});
		}
	};

	// The question of Tower can save the changes too
	const editor: UnsavedEditor = {
		label: () => options.title(draft.value) || 'this connection',
		canSave: () => problems.value.length === 0,
		save: () => save(),
	};

	onMounted(load);

	watch(
		() => changeCount.value > 0,
		(changed) => {
			if (changed) {
				navigationSt.preventNavigation();
			} else {
				navigationSt.allowNavigation();
			}
		},
	);

	return {
		basesSt,
		connections,
		models,
		loading,
		loadError,
		saving,
		search,
		selectedId,
		saved,
		draft,
		rules,
		rulesSection,
		touched,
		showErrors,
		detailOpen,
		switchDialog,
		deleteDialog,
		formArea,
		loaded,
		canShow,
		editor,
		isNew,
		countText,
		shownConnections,
		pendingTitle,
		changeCount,
		problems,
		showSummary,
		saveBlockedText,
		errorOf,
		ruleErrorsOf,
		touch,
		load,
		requestSelect,
		confirmSwitch,
		saveAndSwitch,
		discard,
		save,
		askDelete,
		deleteConnection,
	};
};

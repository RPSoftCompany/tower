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
	<!-- Find variable (DESIGN.md, Find variable): criteria, then the
	     contexts that match as a tree or a table. Read only: nothing here
	     changes, saves or reveals a value. -->
	<div class="tower-find">
		<h1>Find variable</h1>
		<p class="tower-page-description">
			Find variables across your configuration hierarchy.
		</p>

		<form
			aria-label="Search criteria"
			class="tower-find__card"
			novalidate
			@submit.prevent="submit"
		>
			<div class="tower-find__criteria">
				<q-select
					v-model="target"
					:options="TARGETS"
					class="tower-find__target"
					dense
					emit-value
					label="Search in"
					map-options
					outlined
				/>
				<q-select
					v-model="shownMatch"
					:disable="matchFixed"
					:options="MATCHES"
					class="tower-find__match"
					dense
					emit-value
					label="Matching mode"
					map-options
					outlined
				/>
				<field-help :text="queryHelp" class="tower-find__query">
					<template #default="{ describedBy }">
						<q-select
							v-if="target === 'type'"
							v-model="type"
							:aria-describedby="describedBy"
							:error="!!queryError"
							:error-message="queryError"
							:options="typeOptions"
							aria-required="true"
							dense
							emit-value
							hide-bottom-space
							label="Variable type"
							map-options
							option-label="label"
							option-value="value"
							outlined
						/>
						<q-input
							v-else-if="target === 'password'"
							ref="passwordField"
							v-model="password"
							:aria-describedby="describedBy"
							:error="!!queryError"
							:error-message="queryError"
							:type="passwordShown ? 'text' : 'password'"
							aria-required="true"
							autocapitalize="off"
							autocomplete="new-password"
							autocorrect="off"
							class="tower-mono-input"
							dense
							hide-bottom-space
							label="Password to find"
							outlined
							spellcheck="false"
						>
							<template #append>
								<q-btn
									:aria-label="
										passwordShown ? 'Hide password' : 'Show password'
									"
									:aria-pressed="passwordShown"
									:icon="
										passwordShown ? 'sym_o_visibility_off' : 'sym_o_visibility'
									"
									flat
									padding="xs"
									round
									size="sm"
									@click="passwordShown = !passwordShown"
								/>
							</template>
						</q-input>
						<q-input
							v-else
							ref="textField"
							v-model="text"
							:aria-describedby="describedBy"
							:class="{ 'tower-mono-input': match === 'regex' }"
							:error="!!queryError"
							:error-message="queryError"
							hide-bottom-space
							:label="target === 'name' ? 'Variable name' : 'Variable value'"
							aria-required="true"
							autocomplete="off"
							dense
							outlined
							spellcheck="false"
						/>
					</template>
				</field-help>
				<q-btn
					:loading="loading"
					class="tw:bg-action tower-find__submit"
					flat
					icon="sym_o_search"
					label="Search"
					no-caps
					type="submit"
				/>
			</div>

			<fieldset class="tower-find__scope">
				<legend class="tower-find__legend">Search scope</legend>
				<div class="tower-find__scope-options">
					<q-radio
						v-model="scopeMode"
						dense
						label="All accessible contexts"
						val="all"
					/>
					<q-radio
						v-model="scopeMode"
						dense
						label="Specific configuration hierarchy"
						val="path"
					/>
				</div>
				<configuration-navigator
					v-if="scopeMode === 'path'"
					:selection="scope"
					class="tower-find__scope-path"
					heading="Search within"
					@change="(selection) => (scope = selection)"
				>
					<template #message>
						<div v-if="scopeError" class="tower-find__scope-error" role="alert">
							<q-icon aria-hidden="true" name="sym_o_error" size="1rem" />
							{{ scopeError }}
						</div>
						<div v-else class="tower-find__scope-hint">
							Configurations at this path and below, and the constant variables
							of its levels.
						</div>
					</template>
				</configuration-navigator>
			</fieldset>
		</form>

		<section
			ref="results"
			:aria-busy="loading"
			aria-labelledby="tower-find-results"
			class="tower-find__results"
		>
			<div class="tower-find__results-head">
				<div>
					<h2 id="tower-find-results" class="tower-find__results-title">
						Results
					</h2>
					<p aria-live="polite" class="tower-find__summary" role="status">
						{{ statusText }}
					</p>
				</div>
				<segmented-control
					v-if="contexts.length > 0"
					v-model="view"
					:options="VIEWS"
					label="Show results as"
				/>
			</div>

			<div v-if="loading" class="tower-find__state">
				<q-spinner aria-hidden="true" size="1.5rem" />
				<span>Searching…</span>
			</div>
			<empty-state
				v-else-if="failure === 'unavailable'"
				error
				icon="sym_o_lock"
				:text="failureText"
				title="Passwords cannot be searched right now"
			/>
			<empty-state
				v-else-if="failure === 'failed'"
				error
				icon="sym_o_error"
				:text="
					lastQuery?.target === 'password'
						? 'Check your connection, then enter the password again.'
						: 'Check your connection and try again.'
				"
				title="The search could not be completed"
			>
				<q-btn
					v-if="lastQuery && lastQuery.target !== 'password'"
					class="tower-btn-secondary"
					flat
					label="Try again"
					no-caps
					@click="run(lastQuery)"
				/>
			</empty-state>
			<empty-state
				v-else-if="!searched"
				icon="sym_o_search"
				text="Enter your search criteria to discover matching variables and their configuration contexts."
				title="Find a variable across configurations"
			/>
			<empty-state
				v-else-if="contexts.length === 0"
				icon="sym_o_search_off"
				:text="
					lastQuery?.scope
						? 'No variable you can see matches these criteria at this path or below it.'
						: 'No variable you can see matches these criteria.'
				"
				title="No matching variables"
			/>

			<!-- Narrow: the hierarchy alone; a context chosen opens its variables
			     full screen, Back returns to it, as it was -->
			<div
				v-else-if="view === 'hierarchy' && narrow"
				class="tower-find__single"
				@click="openFromTree"
				@keydown.enter="openFromTree"
				@keydown.space="openFromTree"
			>
				<h3 id="tower-find-contexts" class="tower-find__pane-title">
					Matching contexts
				</h3>
				<find-context-tree
					v-model:expanded="expanded"
					v-model:selected="selectedId"
					:large="contexts.length >= 100"
					:tree="tree"
				/>
			</div>

			<q-splitter
				v-else-if="view === 'hierarchy'"
				v-model="treeWidth"
				:limits="[260, 520]"
				class="tower-find__split"
				unit="px"
			>
				<template #before>
					<div class="tower-find__pane">
						<h3 id="tower-find-contexts" class="tower-find__pane-title">
							Matching contexts
						</h3>
						<find-context-tree
							v-model:expanded="expanded"
							v-model:selected="selectedId"
							:large="contexts.length >= 100"
							:tree="tree"
						/>
					</div>
				</template>
				<template #after>
					<div
						aria-labelledby="tower-find-variables"
						class="tower-find__pane tower-find__details"
						role="region"
					>
						<h3 id="tower-find-variables" class="tower-find__pane-title">
							Matching variables
						</h3>
						<find-context-details :path="selectedPath" :selected="selected" />
					</div>
				</template>
			</q-splitter>

			<div
				v-else
				:class="{ 'tower-find__flat--cards tower-stack-frame': narrow }"
				class="tower-find__flat"
			>
				<!-- Cards have no column headings: their order is chosen here -->
				<div v-if="narrow" class="tower-find__sort-by">
					<filter-select
						:model-value="sort.key"
						:options="SORT_OPTIONS"
						icon="sym_o_sort"
						label="Sort by"
						@update:model-value="sortOn($event as SortKey)"
					/>
					<q-btn
						:aria-label="`Sort ${sort.descending ? 'ascending' : 'descending'}, now ${sort.descending ? 'descending' : 'ascending'}`"
						:icon="
							sort.descending ? 'sym_o_arrow_downward' : 'sym_o_arrow_upward'
						"
						class="tower-btn-secondary tower-find__direction"
						flat
						@click="sortBy(sort.key)"
					/>
				</div>
				<table
					:class="{ 'tower-stack-table': narrow }"
					:role="narrow ? 'table' : undefined"
					class="tower-token-table tower-find__table"
				>
					<caption class="tw:sr-only">
						Matching variables
					</caption>
					<thead :role="narrow ? 'rowgroup' : undefined">
						<tr :role="narrow ? 'row' : undefined">
							<th
								v-for="column of COLUMNS"
								:key="column.key"
								:aria-sort="ariaSortOf(column.key)"
								:role="narrow ? 'columnheader' : undefined"
								scope="col"
							>
								<!-- Cards: the heading for screen readers, the order from
								     Sort by above them -->
								<template v-if="narrow">{{ column.label }}</template>
								<button
									v-else
									class="tower-find__sort"
									type="button"
									@click="sortBy(column.key)"
								>
									{{ column.label }}
									<q-icon
										:name="
											sort.key === column.key && sort.descending
												? 'sym_o_arrow_downward'
												: 'sym_o_arrow_upward'
										"
										:class="{
											'tower-find__sort-icon--on': sort.key === column.key,
										}"
										aria-hidden="true"
										class="tower-find__sort-icon"
										size="0.875rem"
									/>
								</button>
							</th>
							<th :role="narrow ? 'columnheader' : undefined" scope="col">
								<span class="tw:sr-only">Open</span>
							</th>
						</tr>
					</thead>
					<tbody :role="narrow ? 'rowgroup' : undefined">
						<tr
							v-for="row of pageRows"
							:key="row.key"
							:role="narrow ? 'row' : undefined"
						>
							<th
								:role="narrow ? 'rowheader' : undefined"
								class="tower-find__name tower-mono"
								scope="row"
							>
								{{ row.variable.name }}
							</th>
							<td
								:data-label="narrow ? 'Context' : undefined"
								:role="narrow ? 'cell' : undefined"
							>
								<div class="tower-find__kind">
									{{ kindText(row.context.kind) }}
								</div>
								<div class="tower-mono">{{ contextText(row.context) }}</div>
							</td>
							<td
								:data-label="narrow ? 'Type' : undefined"
								:role="narrow ? 'cell' : undefined"
							>
								{{ typeText(row.variable.type) }}
							</td>
							<td
								:data-label="narrow ? 'Value' : undefined"
								:role="narrow ? 'cell' : undefined"
								class="tower-find__value"
							>
								<password-mask v-if="row.variable.type === 'password'" />
								<span v-else class="tower-mono">{{
									valueText(row.variable)
								}}</span>
							</td>
							<td :role="narrow ? 'cell' : undefined" class="tower-find__open">
								<q-btn
									:aria-label="`Open ${row.variable.name} in ${contextText(row.context)}`"
									:to="linkOf(row.context, row.variable.name)"
									class="tower-btn-secondary"
									flat
									label="Open"
									no-caps
								/>
							</td>
						</tr>
					</tbody>
				</table>
				<div v-if="pageCount > 1" class="tower-find__pages">
					<q-btn
						:disable="page === 0"
						class="tower-btn-secondary"
						flat
						icon="sym_o_chevron_left"
						label="Previous"
						no-caps
						@click="page--"
					/>
					<span class="tower-filter-count"
						>Page {{ page + 1 }} of {{ pageCount }}</span
					>
					<q-btn
						:disable="page + 1 >= pageCount"
						class="tower-btn-secondary"
						flat
						icon-right="sym_o_chevron_right"
						label="Next"
						no-caps
						@click="page++"
					/>
				</div>
			</div>
		</section>

		<!-- Narrow: the variables of the context chosen, full screen -->
		<q-dialog
			v-model="detailsOpen"
			aria-labelledby="tower-find-sheet-title"
			maximized
			transition-hide="slide-right"
			transition-show="slide-left"
			@hide="restoreScroll"
		>
			<div class="tower-find-sheet" role="document">
				<header class="tower-find-sheet__header">
					<q-btn
						class="tower-btn-secondary"
						flat
						icon="sym_o_arrow_back"
						label="Back to results"
						no-caps
						@click="detailsOpen = false"
					/>
				</header>
				<div class="tower-find-sheet__body tower-stack-frame">
					<h2 id="tower-find-sheet-title" class="tower-find__results-title">
						Matching variables
					</h2>
					<find-context-details
						:path="selectedPath"
						:selected="selected"
						stacked
					/>
				</div>
			</div>
		</q-dialog>
	</div>
</template>

<script lang="ts" setup>
import {
	computed,
	nextTick,
	onBeforeUnmount,
	onMounted,
	ref,
	shallowRef,
	watch,
} from 'vue';
import { AxiosError } from 'axios';
import { towerAxios } from 'boot/axios';
import { basesStore } from 'stores/bases';
import { configurationModelsStore } from 'stores/configurationModels';
import EmptyState from 'components/basic/emptyState.vue';
import FieldHelp from 'components/basic/fieldHelp.vue';
import SegmentedControl from 'components/basic/segmentedControl.vue';
import ConfigurationNavigator from 'components/navigator/configurationNavigator.vue';
import PasswordMask from 'components/findVariable/passwordMask.vue';
import FindContextDetails from 'components/findVariable/findContextDetails.vue';
import FindContextTree from 'components/findVariable/findContextTree.vue';
import FilterSelect, { FilterOption } from 'components/basic/filterSelect.vue';
import {
	EMPTY,
	PathContext,
	PathSelection,
	pathText,
	segmentsOf,
} from 'components/navigator/configurationPath';
import { typeOptions } from 'components/constantVariables/constantVariable';
import {
	contextsOf,
	contextText,
	firstDirect,
	FoundContext,
	kindText,
	linkOf,
	nodeOf,
	ResultNode,
	ResultRow,
	rowsOf,
	SearchMatch,
	SearchResponse,
	SearchTarget,
	summaryOf,
	treeOf,
	typeText,
	valueText,
} from 'components/findVariable/findResults';

const TARGETS: Array<{ label: string; value: SearchTarget }> = [
	{ label: 'Variable names', value: 'name' },
	{ label: 'Variable values', value: 'value' },
	{ label: 'Variable types', value: 'type' },
	{ label: 'Password values', value: 'password' },
];

const MATCHES: Array<{ label: string; value: SearchMatch }> = [
	{ label: 'Contains', value: 'contains' },
	{ label: 'Exact match', value: 'exact' },
	{ label: 'Regular expression', value: 'regex' },
];

const VIEWS = [
	{ label: 'Hierarchy', value: 'hierarchy' },
	{ label: 'Table', value: 'table' },
];

type SortKey = 'name' | 'context' | 'type' | 'value';

const COLUMNS: Array<{ key: SortKey; label: string }> = [
	{ key: 'name', label: 'Variable' },
	{ key: 'context', label: 'Context' },
	{ key: 'type', label: 'Type' },
	{ key: 'value', label: 'Value' },
];

const SORT_OPTIONS: FilterOption[] = COLUMNS.map(({ key, label }) => ({
	value: key,
	label,
}));

const PAGE_SIZE = 50;

// What was searched for. A password is never kept in it.
interface SentQuery {
	target: SearchTarget;
	match: SearchMatch;
	text: string;
	scope: Record<string, string | null> | null;
}

const baseSt = basesStore();
const modelsSt = configurationModelsStore();

const context = computed<PathContext>(() => ({
	bases: baseSt.getBases,
	models: modelsSt.byBase,
}));

//====================================================
// Criteria
//====================================================
const target = ref<SearchTarget>('name');
const match = ref<SearchMatch>('contains');
const text = ref('');
const type = ref<string | null>(null);
// Only in this field, and only until it is sent: never in the address, the
// history, a store or storage
const password = ref('');
const passwordShown = ref(false);

const scopeMode = ref<'all' | 'path'>('all');
const scope = ref<PathSelection>({ values: {}, depth: 0 });

const queryError = ref('');
const scopeError = ref('');

// Types and passwords are found only by an exact match
const matchFixed = computed(
	() => target.value === 'type' || target.value === 'password',
);
const shownMatch = computed({
	get: () => (matchFixed.value ? 'exact' : match.value),
	set: (value: SearchMatch) => {
		match.value = value;
	},
});

const queryHelp = computed(() => {
	if (target.value === 'password') {
		return 'Exact matching only. Searches current password variables that you are authorized to view.';
	}
	if (target.value === 'value') {
		return 'Password values are not searched here: choose Password values.';
	}
	if (match.value === 'regex') {
		return 'Not case-sensitive. Example: ^db\\.(host|port)$';
	}
	return match.value === 'exact'
		? 'The whole name or value, case-sensitive.'
		: 'Any part of the name or value, not case-sensitive.';
});

const clearPassword = () => {
	password.value = '';
	passwordShown.value = false;
};

watch(target, () => {
	clearPassword();
	queryError.value = '';
});
watch([text, type, password, match], () => {
	queryError.value = '';
});
watch([scope, scopeMode], () => {
	scopeError.value = '';
});

//====================================================
// Results
//====================================================
const loading = ref(false);
const searched = ref(false);
const failure = ref<'' | 'failed' | 'unavailable'>('');
const failureText = ref('');
// Search payloads can contain tens of thousands of immutable result objects.
// Deep proxying the entire server response adds cost but gives this page no
// value: interaction state is kept in the refs below and results are replaced
// as a whole after each search.
const response = shallowRef<SearchResponse>({});
const lastQuery = ref<SentQuery | null>(null);
// Only the answer to the last search is shown
let requestId = 0;
let activeRequest: AbortController | null = null;

const contexts = computed<Array<FoundContext>>(() =>
	contextsOf(response.value, context.value),
);

const statusText = computed(() => {
	if (loading.value) {
		return 'Searching…';
	}
	if (failure.value || !searched.value) {
		return '';
	}
	if (contexts.value.length === 0) {
		return 'No matching variables';
	}
	return summaryOf(contexts.value);
});

const view = ref('hierarchy');
const treeWidth = ref(340);
const tree = computed<Array<ResultNode>>(() => treeOf(contexts.value));
const selectedId = ref<string | null>(null);
const expanded = ref<Array<string>>([]);
const selected = computed(() => nodeOf(tree.value, selectedId.value));
const selectedPath = computed(() =>
	selectedId.value
		? pathText(
				(JSON.parse(selectedId.value) as Array<[string, string]>).map(
					([, name]) => ({ name }),
				),
			)
		: '',
);

// After a search: the first context with matches chosen, its branch open
watch(tree, (roots) => {
	const first = firstDirect(roots);
	selectedId.value = first?.id ?? null;
	// Its id is the path up to it: the ids of the paths before it are the
	// nodes above it
	const path = first ? (JSON.parse(first.id) as Array<[string, string]>) : [];
	expanded.value = path.map((_, index) =>
		JSON.stringify(path.slice(0, index + 1)),
	);
	page.value = 0;
});

//====================================================
// Table
//====================================================
const sort = ref<{ key: SortKey; descending: boolean }>({
	key: 'context',
	descending: false,
});
const page = ref(0);

const collator = new Intl.Collator(undefined, {
	numeric: true,
	sensitivity: 'base',
});

// Passwords are not sorted by value: they come last, in name order
const sortText = (row: ResultRow, key: SortKey) => {
	switch (key) {
		case 'name':
			return row.variable.name;
		case 'context':
			return contextText(row.context);
		case 'type':
			return typeText(row.variable.type);
		default:
			return row.variable.type === 'password' ? null : valueText(row.variable);
	}
};

const rows = computed(() => {
	const { key, descending } = sort.value;
	const sign = descending ? -1 : 1;
	return rowsOf(contexts.value).sort((a, b) => {
		const x = sortText(a, key);
		const y = sortText(b, key);
		if (x === null || y === null) {
			return x === y ? 0 : x === null ? 1 : -1;
		}
		return (
			sign * collator.compare(x, y) ||
			collator.compare(a.variable.name, b.variable.name)
		);
	});
});

const pageCount = computed(() => Math.ceil(rows.value.length / PAGE_SIZE));
const pageRows = computed(() =>
	rows.value.slice(page.value * PAGE_SIZE, (page.value + 1) * PAGE_SIZE),
);

// Chosen from the list: as its heading would, once
const sortOn = (key: SortKey) => {
	if (key !== sort.value.key) {
		sortBy(key);
	}
};

const sortBy = (key: SortKey) => {
	sort.value =
		sort.value.key === key
			? { key, descending: !sort.value.descending }
			: { key, descending: false };
	page.value = 0;
};

const ariaSortOf = (key: SortKey) =>
	sort.value.key !== key
		? 'none'
		: sort.value.descending
			? 'descending'
			: 'ascending';

//====================================================
// Searching
//====================================================
// The bases of the chosen path, an empty value as null
const scopeOfPath = () => {
	const segments = segmentsOf(scope.value, context.value);
	if (segments.length === 0 || segments.every((el) => el.name === EMPTY)) {
		return null;
	}
	return Object.fromEntries(
		segments.map((el) => [el.base.name, el.name === EMPTY ? null : el.name]),
	);
};

const messageOf = (error: unknown) => {
	const data = (error as AxiosError<{ message?: unknown }>).response?.data;
	const message = Array.isArray(data?.message)
		? data.message.join(' ')
		: data?.message;
	return typeof message === 'string' ? message : '';
};

const run = async (query: SentQuery, secret?: string) => {
	const id = ++requestId;
	activeRequest?.abort();
	const controller = new AbortController();
	activeRequest = controller;
	loading.value = true;
	failure.value = '';
	lastQuery.value = query;
	try {
		const result =
			query.target === 'password'
				? await towerAxios.post(
						'/configurations/findPassword',
						{
							password: secret,
							scope: query.scope,
						},
						{ signal: controller.signal },
					)
				: await towerAxios.get('/configurations/findVariable', {
						signal: controller.signal,
						params: {
							target: query.target,
							match: query.match,
							text: query.text,
							scope: query.scope ? JSON.stringify(query.scope) : undefined,
						},
					});
		if (id !== requestId) {
			return;
		}
		response.value = result.data as SearchResponse;
		searched.value = true;
	} catch (error) {
		if (id !== requestId) {
			return;
		}
		response.value = {};
		const status = (error as AxiosError).response?.status;
		if (status === 400) {
			// Criteria the server refused: said at the field, nothing searched
			queryError.value = messageOf(error) || 'These criteria are not valid';
			searched.value = false;
		} else if (status === 503 && query.target === 'password') {
			failure.value = 'unavailable';
			failureText.value =
				messageOf(error) ||
				'Passwords cannot be searched until an administrator rebuilds the password index.';
		} else {
			failure.value = 'failed';
		}
	} finally {
		if (id === requestId) {
			activeRequest = null;
			loading.value = false;
		}
	}
};

const submit = () => {
	queryError.value = '';
	scopeError.value = '';
	let pathScope: Record<string, string | null> | null = null;
	if (scopeMode.value === 'path') {
		pathScope = scopeOfPath();
		if (!pathScope) {
			scopeError.value = 'Choose a value of the path to search within.';
		}
	}

	if (target.value === 'password') {
		// Sent as typed, never trimmed, and cleared at once
		const secret = password.value;
		clearPassword();
		if (secret === '') {
			queryError.value = 'Enter the password to find';
			return;
		}
		if (scopeError.value) {
			return;
		}
		void run(
			{ target: 'password', match: 'exact', text: '', scope: pathScope },
			secret,
		);
		return;
	}

	const value = target.value === 'type' ? (type.value ?? '') : text.value;
	if (value === '') {
		queryError.value =
			target.value === 'type'
				? 'Choose a variable type'
				: 'Enter what to search for';
		return;
	}
	if (scopeError.value) {
		return;
	}
	void run({
		target: target.value,
		match: matchFixed.value ? 'exact' : match.value,
		text: value,
		scope: pathScope,
	});
};

onMounted(() => {
	if (!modelsSt.loaded) {
		void modelsSt.load(towerAxios);
	}
});

onBeforeUnmount(() => {
	clearPassword();
	requestId++;
	activeRequest?.abort();
	activeRequest = null;
});

//====================================================
// Narrow: one panel at a time
//====================================================
// Under this width of the results, the hierarchy and the variables do not
// fit side by side: the variables open full screen, the table is cards
const NARROW = 40 * 16;
const results = ref<HTMLElement | null>(null);
const narrow = ref(false);
const detailsOpen = ref(false);
const resultsObserver = new ResizeObserver(([entry]) => {
	narrow.value = (entry?.contentRect.width ?? 0) < NARROW;
});

watch(results, (element, previous) => {
	if (previous) {
		resultsObserver.unobserve(previous);
	}

	if (element) {
		narrow.value = element.clientWidth < NARROW;
		resultsObserver.observe(element);
	}
});

watch(narrow, (value) => {
	if (!value) {
		detailsOpen.value = false;
	}
});

onBeforeUnmount(() => resultsObserver.disconnect());

// A context chosen by the user (not its arrow): also the one chosen already,
// which the tree does not report again. The tree selects it first.
const openFromTree = (event: Event) => {
	const target = event.target as Element;
	if (
		!target.closest('.q-tree__node-header') ||
		target.closest('.q-tree__arrow')
	) {
		return;
	}

	void nextTick(() => {
		if (selected.value) {
			scroller = results.value?.closest('.tower-page-scrolls') ?? null;
			scrolledTo = scroller?.scrollTop ?? 0;
			detailsOpen.value = true;
		}
	});
};

// Back returns to the results where they were: the focus, given back to the
// context, may otherwise move them to show it whole
let scroller: Element | null = null;
let scrolledTo = 0;
const restoreScroll = () =>
	requestAnimationFrame(() => {
		if (scroller) {
			scroller.scrollTop = scrolledTo;
		}
	});
</script>

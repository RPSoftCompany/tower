<!--
  - Copyright RPSoft 2019,2026. All Rights Reserved.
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
	<!-- Every filter of the audit log; all of them change one state, the URL's -->
	<section aria-label="Filters" class="tower-audit-filters">
		<div class="tower-audit-filters__row">
			<search-field
				:debounce="300"
				:model-value="view.q"
				class="tower-audit-filters__search"
				label="Search audit events"
				@update:model-value="change({ q: $event })"
			/>
			<filter-select
				:model-value="view.range"
				:options="RANGE_OPTIONS"
				class="tower-audit-filters__field"
				icon="sym_o_calendar_today"
				label="Time range"
				@update:model-value="changeRange($event as AuditRange)"
			/>
			<template v-if="!compact">
				<filter-select
					v-for="filter of ADVANCED.slice(0, 4)"
					:key="filter.label"
					:icon="filter.icon"
					:label="filter.label"
					:model-value="filter.value()"
					:options="filter.options()"
					:searchable="filter.searchable"
					class="tower-audit-filters__field"
					@update:model-value="filter.change($event)"
				/>
			</template>
		</div>

		<!-- Less used filters, the quick ones, and what acts on all of them.
		     Narrow, the filters other than the search and the time are in a
		     dialog, More filters, which counts those set -->
		<div class="tower-audit-filters__row">
			<filter-select
				v-if="!compact"
				:model-value="ADVANCED[4]!.value()"
				:options="ADVANCED[4]!.options()"
				class="tower-audit-filters__field"
				label="HTTP status code"
				searchable
				@update:model-value="ADVANCED[4]!.change($event)"
			/>
			<q-btn
				v-else
				:aria-label="`More filters, ${activeText}`"
				class="tower-btn-secondary tower-audit-filters__more"
				flat
				icon="sym_o_filter_list"
				no-caps
				@click="moreOpen = true"
			>
				<span>More filters</span>
				<span
					v-if="active > 0"
					aria-hidden="true"
					class="tower-audit-filters__active"
					>{{ active }}</span
				>
			</q-btn>
			<segmented-control
				:model-value="quick"
				:options="QUICK_FILTERS"
				class="tower-audit-filters__quick"
				label="Quick filters"
				@update:model-value="
					emit('change', withQuickFilter(view, $event as QuickFilter))
				"
			/>
			<template v-if="view.range === 'custom'">
				<div class="tower-filter-select tower-audit-filters__time">
					<label :for="`${id}-from`" class="tower-search__label"
						>Start, your time</label
					>
					<q-input
						:debounce="600"
						:for="`${id}-from`"
						:model-value="localInputOf(view.from)"
						dense
						outlined
						type="datetime-local"
						@update:model-value="changeTime('from', $event)"
					/>
				</div>
				<div class="tower-filter-select tower-audit-filters__time">
					<label :for="`${id}-to`" class="tower-search__label"
						>End, your time</label
					>
					<q-input
						:debounce="600"
						:for="`${id}-to`"
						:model-value="localInputOf(view.to)"
						dense
						outlined
						type="datetime-local"
						@update:model-value="changeTime('to', $event)"
					/>
				</div>
			</template>
			<div class="tower-audit-filters__actions">
				<q-btn
					:disable="!filtered"
					class="tower-link-btn"
					flat
					label="Reset filters"
					no-caps
					@click="emit('reset')"
				/>
				<q-btn
					:aria-busy="loading"
					:disable="loading"
					class="tower-btn-secondary"
					flat
					icon="sym_o_refresh"
					label="Refresh"
					no-caps
					@click="emit('refresh')"
				/>
			</div>
		</div>

		<!-- Each filter changes the URL: the dialog stays open meanwhile -->
		<q-dialog
			v-model="moreOpen"
			:maximized="$q.screen.lt.sm"
			aria-labelledby="tower-audit-more-title"
			no-route-dismiss
		>
			<div class="tower-audit-more" role="document">
				<header class="tower-audit-more__header">
					<h2 id="tower-audit-more-title" class="tower-audit-more__title">
						Filters
					</h2>
					<q-btn
						aria-label="Close filters"
						flat
						icon="sym_o_close"
						round
						@click="moreOpen = false"
					/>
				</header>
				<div class="tower-audit-more__body">
					<filter-select
						v-for="filter of ADVANCED"
						:key="filter.label"
						:icon="filter.icon"
						:label="filter.label"
						:model-value="filter.value()"
						:options="filter.options()"
						:searchable="filter.searchable"
						@update:model-value="filter.change($event)"
					/>
				</div>
				<footer class="tower-audit-more__footer">
					<span aria-live="polite" class="tower-filter-count">{{
						activeText
					}}</span>
					<q-btn
						:disable="active === 0"
						class="tower-link-btn tw:ml-auto"
						flat
						label="Clear these filters"
						no-caps
						@click="clearMore"
					/>
					<q-btn
						class="tw:bg-action"
						flat
						label="Done"
						no-caps
						@click="moreOpen = false"
					/>
				</footer>
			</div>
		</q-dialog>
		<p v-if="rangeProblem" class="tower-audit-filters__problem" role="alert">
			<q-icon aria-hidden="true" name="sym_o_error" size="1rem" />
			{{ rangeProblem }}
		</p>
		<p v-if="facetsError" class="tower-audit-filters__problem" role="alert">
			<q-icon aria-hidden="true" name="sym_o_error" size="1rem" />
			The values of the filters could not be loaded.
			<q-btn
				class="tower-link-btn"
				flat
				label="Try again"
				no-caps
				@click="emit('retryFacets')"
			/>
		</p>
	</section>
</template>

<script lang="ts" setup>
import { computed, ref, useId } from 'vue';
import { useQuasar } from 'quasar';
import SearchField from 'components/basic/searchField.vue';
import FilterSelect, { FilterOption } from 'components/basic/filterSelect.vue';
import SegmentedControl from 'components/basic/segmentedControl.vue';
import {
	AuditFacets,
	AuditFilters,
	AuditRange,
	AuditView,
	codeText,
	customRangeProblem,
	DEFAULT_RANGE,
	entityText,
	hasFilters,
	isoOfLocalInput,
	localInputOf,
	QUICK_FILTERS,
	QuickFilter,
	quickFilterOf,
	RANGE_OPTIONS,
	UNKNOWN_CODE,
	userOptionOf,
	withQuickFilter,
} from 'components/audit/audit';

const props = defineProps<{
	view: AuditView;
	/** Narrow: the filters other than the search and the time in a dialog */
	compact?: boolean;
	facets: AuditFacets | null;
	facetsError: boolean;
	loading: boolean;
}>();

const emit = defineEmits<{
	change: [filters: AuditFilters];
	reset: [];
	refresh: [];
	retryFacets: [];
}>();

const id = useId();

const OUTCOME_OPTIONS: FilterOption[] = [
	{ value: '', label: 'All outcomes' },
	{ value: 'success', label: 'Successful' },
	{ value: 'failure', label: 'Failed' },
];

const change = (filters: Partial<AuditFilters>) =>
	emit('change', { ...props.view, ...filters });

const quick = computed(() => quickFilterOf(props.view));
const filtered = computed(
	() => hasFilters(props.view) || props.view.range !== DEFAULT_RANGE,
);
const rangeProblem = computed(() => customRangeProblem(props.view));

// A value from the URL is offered even before the values are loaded
const withCurrent = (options: FilterOption[], value: string, label = value) =>
	value && !options.some((el) => el.value === value)
		? [...options, { value, label }]
		: options;

const userOptions = computed(() =>
	withCurrent(
		[
			{ value: '', label: 'All users' },
			...(props.facets?.users ?? [])
				.map(userOptionOf)
				.filter((el): el is FilterOption => !!el),
		],
		props.view.user,
		props.view.user === 'none'
			? 'No user (anonymous requests)'
			: `User ${props.view.user}`,
	),
);

const entityOptions = computed(() =>
	withCurrent(
		[
			{ value: '', label: 'All entities' },
			...(props.facets?.entities ?? []).map((value) => ({
				value,
				label: entityText(value),
			})),
		],
		props.view.entity,
		entityText(props.view.entity),
	),
);

// Excluding is written !GET in the list: one select for both
const methodValue = computed(() =>
	props.view.notMethod ? `!${props.view.notMethod}` : props.view.method,
);

const methodOptions = computed(() => {
	const methods = props.facets?.methods ?? [];

	return withCurrent(
		[
			{ value: '', label: 'All methods' },
			{ value: '!GET', label: 'All except GET' },
			...methods.map((value) => ({ value, label: value })),
		],
		methodValue.value,
		props.view.notMethod
			? `All except ${props.view.notMethod}`
			: props.view.method,
	);
});

const changeMethod = (value: string) =>
	change(
		value.startsWith('!')
			? { method: '', notMethod: value.slice(1) }
			: { method: value, notMethod: '' },
	);

const statusOptions = computed(() => {
	const codes = props.facets?.statusCodes ?? [];
	const families = [
		...new Set(
			codes.filter((el) => el !== 'unknown').map((el) => `${`${el}`[0]}xx`),
		),
	];

	return withCurrent(
		[
			{ value: '', label: 'All status codes' },
			...families.map((value) => ({ value, label: `Any ${value}` })),
			...codes.map((code) =>
				code === 'unknown'
					? { value: 'unknown', label: UNKNOWN_CODE }
					: { value: `${code}`, label: codeText(code) },
			),
		],
		props.view.status,
		props.view.status === 'unknown'
			? UNKNOWN_CODE
			: /xx$/.test(props.view.status)
				? `Any ${props.view.status}`
				: codeText(+props.view.status),
	);
});

const changeRange = (range: AuditRange) => {
	if (range !== 'custom') {
		change({ range, from: '', to: '' });
		return;
	}

	// A custom range starts as the last 7 days, to the minute
	const now = new Date();
	now.setSeconds(0, 0);

	change({
		range,
		from:
			props.view.from ||
			new Date(now.getTime() - 7 * 24 * 3600_000).toISOString(),
		to: props.view.to || now.toISOString(),
	});
};

const changeTime = (which: 'from' | 'to', value: string | number | null) => {
	const iso = isoOfLocalInput(`${value ?? ''}`);

	// The end includes its whole minute
	change({
		[which]:
			which === 'to' && iso
				? new Date(new Date(iso).getTime() + 59_999).toISOString()
				: iso,
	});
};

//====================================================
// The filters other than the search and the time: in the row when wide, in
// More filters when narrow; one definition, one state
//====================================================
const $q = useQuasar();
const moreOpen = ref(false);

const ADVANCED: Array<{
	label: string;
	/** None: '' */
	icon: string;
	searchable: boolean;
	value: () => string;
	options: () => FilterOption[];
	change: (value: string) => void;
	set: () => boolean;
}> = [
	{
		label: 'User',
		icon: 'sym_o_person',
		searchable: true,
		value: () => props.view.user,
		options: () => userOptions.value,
		change: (value) => change({ user: value }),
		set: () => !!props.view.user,
	},
	{
		label: 'Entity',
		icon: 'sym_o_stacks',
		searchable: true,
		value: () => props.view.entity,
		options: () => entityOptions.value,
		change: (value) => change({ entity: value }),
		set: () => !!props.view.entity,
	},
	{
		label: 'Method',
		icon: 'sym_o_code',
		searchable: false,
		value: () => methodValue.value,
		options: () => methodOptions.value,
		change: (value) => changeMethod(value),
		set: () => !!(props.view.method || props.view.notMethod),
	},
	{
		label: 'Outcome',
		icon: 'sym_o_check',
		searchable: false,
		value: () => props.view.outcome,
		options: () => OUTCOME_OPTIONS,
		change: (value) => change({ outcome: value as AuditFilters['outcome'] }),
		set: () => !!props.view.outcome,
	},
	{
		label: 'HTTP status code',
		icon: '',
		searchable: true,
		value: () => props.view.status,
		options: () => statusOptions.value,
		change: (value) => change({ status: value }),
		set: () => !!props.view.status,
	},
];

const active = computed(() => ADVANCED.filter((el) => el.set()).length);
const activeText = computed(() =>
	active.value === 0
		? 'none set'
		: `${active.value} ${active.value === 1 ? 'filter' : 'filters'} set`,
);

// Only those of the dialog: the search, the time and the order stay
const clearMore = () =>
	change({
		user: '',
		entity: '',
		method: '',
		notMethod: '',
		outcome: '',
		status: '',
	});
</script>

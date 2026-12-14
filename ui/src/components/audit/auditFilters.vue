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
			<filter-select
				:model-value="view.user"
				:options="userOptions"
				class="tower-audit-filters__field"
				icon="sym_o_person"
				label="User"
				searchable
				@update:model-value="change({ user: $event })"
			/>
			<filter-select
				:model-value="view.entity"
				:options="entityOptions"
				class="tower-audit-filters__field"
				icon="sym_o_stacks"
				label="Entity"
				searchable
				@update:model-value="change({ entity: $event })"
			/>
			<filter-select
				:model-value="methodValue"
				:options="methodOptions"
				class="tower-audit-filters__field"
				icon="sym_o_code"
				label="Method"
				@update:model-value="changeMethod"
			/>
			<filter-select
				:model-value="view.outcome"
				:options="OUTCOME_OPTIONS"
				class="tower-audit-filters__field"
				icon="sym_o_check"
				label="Outcome"
				@update:model-value="
					change({ outcome: $event as AuditFilters['outcome'] })
				"
			/>
		</div>

		<!-- Less used filters, the quick ones, and what acts on all of them -->
		<div class="tower-audit-filters__row">
			<filter-select
				:model-value="view.status"
				:options="statusOptions"
				class="tower-audit-filters__field"
				label="HTTP status code"
				searchable
				@update:model-value="change({ status: $event })"
			/>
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
import { computed, useId } from 'vue';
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
</script>

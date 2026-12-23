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
	<div
		ref="page"
		:class="{ 'tower-audit--compact': compact }"
		class="tower-audit"
	>
		<header class="tower-audit__header">
			<h2 class="tower-audit__title">Audit log</h2>
			<p class="tower-audit__description">
				Review recorded API requests and administrative activity.
			</p>
		</header>

		<audit-filters
			:compact="compact"
			:facets="facets"
			:facets-error="facetsError"
			:loading="loading"
			:view="view"
			@change="changeFilters"
			@refresh="load"
			@reset="reset"
			@retry-facets="loadFacets"
		/>

		<!-- The events, and beside them the one opened, while one is -->
		<div ref="workspace" class="tower-audit__workspace">
			<section
				aria-label="Audit events"
				class="tower-data-card tower-audit__card"
			>
				<div class="tower-data-card__header tower-audit__summary">
					<span aria-live="polite" class="tower-audit__count">{{
						countText
					}}</span>
					<span class="tower-filter-count">Times in {{ zone }}</span>
					<!-- Narrow, the events are cards without column headings:
					     their order is chosen here -->
					<div v-if="compact" class="tower-audit__sort">
						<filter-select
							:model-value="view.sort"
							:options="SORT_OPTIONS"
							icon="sym_o_sort"
							label="Sort by"
							@update:model-value="sortOn($event as AuditSort)"
						/>
						<q-btn
							:aria-label="`Sort ${view.descending ? 'ascending' : 'descending'}, now ${view.descending ? 'descending' : 'ascending'}`"
							:icon="
								view.descending ? 'sym_o_arrow_downward' : 'sym_o_arrow_upward'
							"
							class="tower-btn-secondary tower-audit__direction"
							flat
							@click="sortBy(view.sort)"
						/>
					</div>
				</div>
				<q-linear-progress
					v-if="loading"
					aria-hidden="true"
					class="tower-audit__progress"
					indeterminate
					size="2px"
				/>
				<div class="tower-data-card__scroll tower-audit__scroll">
					<empty-state
						v-if="rangeProblem"
						icon="sym_o_date_range"
						text="Events are loaded once the start and the end are valid."
						title="Check the custom range"
					/>
					<empty-state
						v-else-if="error"
						error
						icon="sym_o_error"
						:text="errorText"
						title="Audit events could not be loaded"
					>
						<q-btn
							class="tower-btn-secondary"
							flat
							label="Try again"
							no-caps
							@click="load"
						/>
					</empty-state>
					<empty-state
						v-else-if="!loaded"
						icon="sym_o_hourglass_empty"
						title="Loading audit events"
					/>
					<empty-state
						v-else-if="events.length === 0"
						:icon="filtered ? 'sym_o_filter_alt_off' : 'sym_o_receipt_long'"
						:text="emptyText"
						:title="emptyTitle"
					>
						<q-btn
							v-if="view.range !== 'all'"
							class="tower-btn-secondary"
							flat
							label="Show all history"
							no-caps
							@click="
								changeFilters({ ...view, range: 'all', from: '', to: '' })
							"
						/>
						<q-btn
							v-if="filtered"
							class="tower-btn-secondary"
							flat
							label="Reset filters"
							no-caps
							@click="reset"
						/>
					</empty-state>
					<audit-table
						:compact="compact"
						v-else
						:events="events"
						:loading="loading"
						:view="view"
						:selected="selectedEvent?.id ?? ''"
						:zone="zone"
						@open="openEvent"
						@sort="sortBy"
					/>
				</div>
				<nav
					v-if="loaded && !error && total > 0"
					aria-label="Pages of audit events"
					class="tower-data-card__header tower-audit__pages"
				>
					<span class="tower-filter-count">{{ rangeText }}</span>
					<span class="tw:flex-1"></span>
					<label :for="`${id}-rows`" class="tower-filter-count"
						>Rows per page</label
					>
					<q-select
						:for="`${id}-rows`"
						:model-value="view.rows"
						:options="ROWS_PER_PAGE"
						aria-label="Rows per page"
						borderless
						class="tower-audit__rows"
						dense
						dropdown-icon="sym_o_keyboard_arrow_down"
						options-dense
						@update:model-value="go({ ...view, rows: $event, page: 1 })"
					/>
					<q-btn
						:disable="view.page <= 1 || loading"
						aria-label="First page"
						flat
						icon="sym_o_first_page"
						padding="xs"
						@click="go({ ...view, page: 1 })"
					/>
					<q-btn
						:disable="view.page <= 1 || loading"
						aria-label="Previous page"
						flat
						icon="sym_o_chevron_left"
						padding="xs"
						@click="go({ ...view, page: view.page - 1 })"
					/>
					<span class="tower-filter-count tower-audit__page"
						>Page {{ view.page }} of {{ pageCount }}</span
					>
					<q-btn
						:disable="view.page >= pageCount || loading"
						aria-label="Next page"
						flat
						icon="sym_o_chevron_right"
						padding="xs"
						@click="go({ ...view, page: view.page + 1 })"
					/>
					<q-btn
						:disable="view.page >= pageCount || loading"
						aria-label="Last page"
						flat
						icon="sym_o_last_page"
						padding="xs"
						@click="go({ ...view, page: pageCount })"
					/>
				</nav>
			</section>
			<aside
				v-if="selectedEvent && !narrow"
				aria-label="Audit event"
				class="tower-audit__inspector"
				@keydown.esc="closeEvent"
			>
				<audit-inspector
					ref="inspector"
					:event="selectedEvent"
					@close="closeEvent"
				/>
			</aside>
		</div>

		<!-- In a narrow window the event takes the whole width, as a dialog -->
		<q-dialog
			:model-value="!!selectedEvent && narrow"
			:maximized="$q.screen.lt.sm"
			aria-label="Audit event"
			position="right"
			@hide="narrow && closeEvent()"
		>
			<div v-if="selectedEvent" class="tower-audit__dialog">
				<audit-inspector :event="selectedEvent" @close="closeEvent" />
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
	useId,
	watch,
} from 'vue';
import { useQuasar } from 'quasar';
import { useRoute, useRouter } from 'vue-router';
import { AxiosError } from 'axios';
import { towerAxios } from 'boot/axios';
import EmptyState from 'components/basic/emptyState.vue';
import AuditFilters from 'components/audit/auditFilters.vue';
import FilterSelect, { FilterOption } from 'components/basic/filterSelect.vue';
import AuditTable from 'components/audit/auditTable.vue';
import AuditInspector from 'components/audit/auditInspector.vue';
import {
	AuditEventSummary,
	AuditFacets,
	AuditFilters as Filters,
	AuditSort,
	AuditView,
	customRangeProblem,
	DEFAULT_VIEW,
	eventsText,
	hasFilters,
	queryOf,
	rangeText as textOfRange,
	requestOf,
	ROWS_PER_PAGE,
	timeZone,
	viewOf,
} from 'components/audit/audit';

const route = useRoute();
const router = useRouter();
const id = useId();
const zone = timeZone();

//====================================================
// The view: what the URL says
//====================================================
const view = computed(() => viewOf(route.query));
const filtered = computed(() => hasFilters(view.value));
const rangeProblem = computed(() => customRangeProblem(view.value));

const sameQuery = (a: Record<string, unknown>, b: Record<string, unknown>) =>
	JSON.stringify(Object.entries(a).sort()) ===
	JSON.stringify(Object.entries(b).sort());

/**
 * Shows a view. Typing a search replaces the entry of history; other changes
 * add one, so Back returns to the previous filters.
 */
const go = async (next: AuditView, replace = false) => {
	const query = queryOf(next);

	if (sameQuery(query, route.query)) {
		return;
	}

	await (replace ? router.replace({ query }) : router.push({ query }));
};

const changeFilters = (filters: Filters) =>
	go({ ...view.value, ...filters, page: 1 }, filters.q !== view.value.q);

const reset = () =>
	// Sorting and rows per page are not filters: they stay
	go({
		...DEFAULT_VIEW,
		sort: view.value.sort,
		descending: view.value.descending,
		rows: view.value.rows,
	});

// The order chosen from the list, in its first direction (as a heading)
const SORT_OPTIONS: FilterOption[] = [
	{ value: 'date', label: 'Timestamp' },
	{ value: 'user', label: 'User' },
	{ value: 'method', label: 'Method' },
	{ value: 'entity', label: 'Resource' },
	{ value: 'outcome', label: 'Outcome' },
];

const sortOn = (sort: AuditSort) =>
	sort !== view.value.sort &&
	go({ ...view.value, sort, descending: sort === 'date', page: 1 });

const sortBy = (sort: AuditSort) =>
	go({
		...view.value,
		sort,
		descending:
			view.value.sort === sort ? !view.value.descending : sort === 'date',
		page: 1,
	});

//====================================================
// Events
//====================================================
const events = ref<AuditEventSummary[]>([]);
const total = ref(0);
const loading = ref(false);
const loaded = ref(false);
const error = ref<number | null>(null);

let controller: AbortController | null = null;
let requestNumber = 0;

const load = async () => {
	controller?.abort();

	if (rangeProblem.value) {
		loading.value = false;
		return;
	}

	const number = ++requestNumber;
	controller = new AbortController();
	loading.value = true;

	try {
		const response = await towerAxios.get(
			`/audits/events?${requestOf(view.value)}`,
			{ signal: controller.signal },
		);

		// An answer to an older request is dropped
		if (number !== requestNumber) {
			return;
		}

		events.value = response.data.items;
		total.value = response.data.total;
		error.value = null;
		loaded.value = true;

		// The event opened is not among the results any more: it is closed,
		// never replaced by another
		if (view.value.event && !selectedEvent.value) {
			await go({ ...view.value, event: '' }, true);
		}

		// The page is past the end, for example after events expired
		if (view.value.page > 1 && events.value.length === 0 && total.value > 0) {
			await go(
				{ ...view.value, page: Math.ceil(total.value / view.value.rows) },
				true,
			);
		}
	} catch (e) {
		if (
			number !== requestNumber ||
			(e instanceof AxiosError && e.code === 'ERR_CANCELED')
		) {
			return;
		}

		error.value = e instanceof AxiosError ? (e.response?.status ?? 0) : 0;
	} finally {
		if (number === requestNumber) {
			loading.value = false;
		}
	}
};

const errorText = computed(() => {
	if (error.value === 403) {
		return 'You may not view the audit log.';
	}

	if (error.value === 400) {
		return 'The filters are not valid. Reset them and try again.';
	}

	return 'Check your connection and try again. The filters are kept.';
});

const countText = computed(() => {
	if (rangeProblem.value) {
		return 'No events loaded';
	}

	if (!loaded.value || (loading.value && events.value.length === 0)) {
		return 'Loading audit events';
	}

	return error.value !== null
		? 'Events could not be loaded'
		: eventsText(total.value);
});

const pageCount = computed(() =>
	Math.max(1, Math.ceil(total.value / view.value.rows)),
);

const rangeText = computed(() => {
	const first = (view.value.page - 1) * view.value.rows + 1;
	const last = first + events.value.length - 1;

	return `Showing ${first.toLocaleString()}–${last.toLocaleString()} of ${eventsText(total.value)}`;
});

const emptyTitle = computed(() => {
	if (filtered.value) {
		return 'No audit events match the current filters';
	}

	return view.value.range === 'all'
		? 'No audit events recorded'
		: `No audit events in the ${textOfRange(view.value.range).toLowerCase()}`;
});

const emptyText = computed(() => {
	if (view.value.range === 'all') {
		return filtered.value ? 'Change or reset the filters.' : '';
	}

	return view.value.range === 'custom'
		? 'Only events between the start and the end are shown.'
		: `Only events of the ${textOfRange(view.value.range).toLowerCase()} are shown. Older events may match.`;
});

//====================================================
// The event opened
//====================================================
const $q = useQuasar();

// Beside the events only when both fit, the table at its full width: an
// inspector must not make the table unreadable. Otherwise it is a dialog.
const SIDE_BY_SIDE = 76 * 16;
const workspace = ref<HTMLElement | null>(null);
const narrow = ref(false);
const observer = new ResizeObserver(([entry]) => {
	narrow.value = (entry?.contentRect.width ?? 0) < SIDE_BY_SIDE;
});

// Narrow, the filters but the search and the time are in a dialog, and the
// events are cards
const COMPACT = 48 * 16;
const page = ref<HTMLElement | null>(null);
const compact = ref(false);
const pageObserver = new ResizeObserver(([entry]) => {
	compact.value = (entry?.contentRect.width ?? 0) < COMPACT;
});

watch(page, (element, previous) => {
	if (previous) {
		pageObserver.unobserve(previous);
	}

	if (element) {
		compact.value = element.clientWidth < COMPACT;
		pageObserver.observe(element);
	}
});

watch(workspace, (element, previous) => {
	if (previous) {
		observer.unobserve(previous);
	}

	if (element) {
		narrow.value = element.clientWidth < SIDE_BY_SIDE;
		observer.observe(element);
	}
});
const inspector = ref<InstanceType<typeof AuditInspector> | null>(null);

const selectedEvent = computed(() =>
	view.value.event
		? (events.value.find((el) => el.id === view.value.event) ?? null)
		: null,
);

// Back closes it again
const openEvent = async (event: AuditEventSummary) => {
	await go({ ...view.value, event: event.id });
	await nextTick();
	await inspector.value?.focus();
};

const closeEvent = async () => {
	const id = view.value.event;

	if (!id) {
		return;
	}

	await go({ ...view.value, event: '' });
	await nextTick();
	// The focus goes back to the row it came from
	document
		.querySelector<HTMLElement>(`[data-details="${CSS.escape(id)}"]`)
		?.focus();
};

//====================================================
// Values of the filters
//====================================================
const facets = ref<AuditFacets | null>(null);
const facetsError = ref(false);

const loadFacets = async () => {
	facetsError.value = false;

	try {
		facets.value = (await towerAxios.get('/audits/facets')).data;
	} catch (e) {
		facetsError.value = true;
	}
};

//====================================================
// Lifecycle
//====================================================
watch(
	() => JSON.stringify(requestOf(view.value, 0).toString()) + view.value.range,
	() => load(),
);

onMounted(async () => {
	// A link with values that are not valid opens with them left out
	const query = queryOf(view.value);

	if (!sameQuery(query, route.query)) {
		await router.replace({ query });
	}

	await Promise.all([load(), loadFacets()]);
});

onBeforeUnmount(() => {
	controller?.abort();
	observer.disconnect();
	pageObserver.disconnect();
});
</script>

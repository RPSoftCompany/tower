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
	<div class="tw:h-full tw:max-h-full tw:flex tw:flex-col tw:overflow-auto">
		<h1>Deliveries</h1>
		<p class="tower-page-description tw:flex-none">
			Deliveries of configurations to SCP servers and Kubernetes clusters, the
			newest first. A delivery records its outcome, never the values sent.
		</p>
		<section aria-label="Deliveries" class="tower-data-card">
			<div class="tower-data-card__header tower-deliveries-filters">
				<q-select
					v-model="outcome"
					:options="OUTCOME_OPTIONS"
					class="tower-deliveries-filters__field"
					dense
					emit-value
					label="Outcome"
					map-options
					outlined
				/>
				<q-select
					v-model="integration"
					:options="INTEGRATION_OPTIONS"
					class="tower-deliveries-filters__field"
					dense
					emit-value
					label="Integration"
					map-options
					outlined
				/>
				<q-select
					v-model="trigger"
					:options="TRIGGER_OPTIONS"
					class="tower-deliveries-filters__field"
					dense
					emit-value
					label="Started by"
					map-options
					outlined
				/>
				<q-input
					v-model="destination"
					:debounce="300"
					class="tower-deliveries-filters__field"
					clearable
					dense
					label="Destination"
					outlined
				>
					<template #prepend>
						<q-icon name="sym_o_search" size="1rem" />
					</template>
				</q-input>
				<span
					v-for="chip of scopeChips"
					:key="chip.key"
					class="tower-deliveries-filters__scope"
				>
					{{ chip.text }}
					<q-btn
						:aria-label="`Show all deliveries, not only ${chip.text}`"
						flat
						icon="sym_o_close"
						padding="none"
						size="sm"
						@click="clearScope(chip.key)"
					/>
				</span>
				<span aria-live="polite" class="tower-filter-count tw:ml-auto">{{
					countText
				}}</span>
			</div>
			<div class="tower-data-card__scroll tower-stack-frame">
				<empty-state
					v-if="error"
					error
					icon="sym_o_error"
					text="Check your connection and try again."
					title="Deliveries could not be loaded"
				>
					<q-btn
						class="tower-btn-secondary"
						flat
						label="Try again"
						@click="load"
					/>
				</empty-state>
				<empty-state
					v-else-if="!loading && records.length === 0"
					icon="sym_o_local_shipping"
					:text="
						filtered
							? 'No delivery matches the filters.'
							: 'Saving a configuration that an SCP upload or a Kubernetes definition matches delivers it.'
					"
					:title="filtered ? 'No results' : 'No deliveries yet'"
				/>
				<table
					v-else
					:aria-busy="loading"
					aria-label="Deliveries"
					class="tower-token-table tower-stack-table tower-deliveries-table"
					role="table"
				>
					<!-- The roles keep it a table when narrow, where its rows are
					     cards: a display other than a table's drops them in WebKit -->
					<thead role="rowgroup">
						<tr role="row">
							<th role="columnheader" scope="col">Time</th>
							<th role="columnheader" scope="col">Configuration</th>
							<th role="columnheader" scope="col">Version</th>
							<th role="columnheader" scope="col">Destination</th>
							<th role="columnheader" scope="col">Outcome</th>
							<th role="columnheader" scope="col">Started by</th>
						</tr>
					</thead>
					<tbody role="rowgroup">
						<tr v-for="record of records" :key="record._id" role="row">
							<td
								class="tower-deliveries-table__time"
								data-label="Time"
								role="cell"
							>
								{{ timeText(record.createdAt) }}
							</td>
							<td data-label="Configuration" role="cell">
								<router-link
									class="tower-link"
									:to="configurationLink(record)"
									>{{
										configurationText(record.bases, basesSt.getBases)
									}}</router-link
								>
							</td>
							<td data-label="Version" role="cell">
								<span :title="`Revision ${record.revision}`"
									>#{{ record.version }}</span
								>
							</td>
							<td data-label="Destination" role="cell">
								<div>
									{{ INTEGRATION[record.integration] ?? record.integration }}
								</div>
								<div class="tower-delivery__destination">
									{{ record.destination }}
								</div>
							</td>
							<td data-label="Outcome" role="cell">
								<span
									:class="`tower-outcome--${record.outcome}`"
									:title="OUTCOME_TEXT[record.outcome]"
									class="tower-outcome"
									>{{ OUTCOME[record.outcome] }}</span
								>
								<div v-if="record.error" class="tower-deliveries__error">
									{{ record.error }}
								</div>
							</td>
							<td data-label="Started by" role="cell">
								<div>{{ TRIGGER[record.trigger ?? ''] ?? record.trigger }}</div>
								<div class="tower-deliveries__detail">{{ record.user }}</div>
							</td>
						</tr>
					</tbody>
				</table>
			</div>
			<div
				v-if="total > PAGE_SIZE"
				class="tower-data-card__header tower-deliveries-pages"
			>
				<q-btn
					:disable="page === 0 || loading"
					class="tower-btn-secondary"
					flat
					icon="sym_o_chevron_left"
					label="Newer"
					@click="page--"
				/>
				<span class="tower-filter-count"
					>Page {{ page + 1 }} of {{ pageCount }}</span
				>
				<q-btn
					:disable="page + 1 >= pageCount || loading"
					class="tower-btn-secondary"
					flat
					icon-right="sym_o_chevron_right"
					label="Older"
					@click="page++"
				/>
			</div>
		</section>
	</div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, Ref, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { towerAxios } from 'boot/axios';
import EmptyState from 'components/basic/emptyState.vue';
import { basesStore } from 'stores/bases';
import {
	configurationText,
	Delivery,
	INTEGRATION,
	isOpen,
	OUTCOME,
	OUTCOME_TEXT,
	timeText,
	TRIGGER,
} from 'components/configuration/delivery';

const PAGE_SIZE = 50;
const POLL_MS = 3000;

const ANY = '';
const OUTCOME_OPTIONS = [
	{ value: ANY, label: 'Any' },
	...Object.entries(OUTCOME).map(([value, label]) => ({ value, label })),
];
const INTEGRATION_OPTIONS = [
	{ value: ANY, label: 'Any' },
	...Object.entries(INTEGRATION).map(([value, label]) => ({ value, label })),
];
const TRIGGER_OPTIONS = [
	{ value: ANY, label: 'Anyone' },
	...Object.entries(TRIGGER).map(([value, label]) => ({ value, label })),
];

const basesSt = basesStore();
const route = useRoute();
const router = useRouter();

const records: Ref<Array<Delivery>> = ref([]);
const total = ref(0);
const page = ref(0);
const loading = ref(false);
const error = ref(false);
const outcome = ref(ANY);
const integration = ref(ANY);
const trigger = ref(ANY);
const destination: Ref<string | null> = ref('');
let request = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

// A configuration, or one save, chosen by a link
const scopeBases = computed((): Record<string, string | null> | null => {
	try {
		const value = route.query.bases;
		return typeof value === 'string' ? JSON.parse(value) : null;
	} catch {
		return null;
	}
});

const correlationId = computed(() =>
	typeof route.query.correlationId === 'string'
		? route.query.correlationId
		: null,
);

const scopeChips = computed(() => {
	const chips: Array<{ key: string; text: string }> = [];
	if (scopeBases.value) {
		chips.push({
			key: 'bases',
			text:
				configurationText(scopeBases.value, basesSt.getBases) ||
				'No base values',
		});
	}
	if (correlationId.value) {
		chips.push({ key: 'correlationId', text: 'One save' });
	}
	return chips;
});

const filtered = computed(
	() =>
		!!outcome.value ||
		!!integration.value ||
		!!trigger.value ||
		!!destination.value ||
		scopeChips.value.length > 0,
);

const pageCount = computed(() =>
	Math.max(1, Math.ceil(total.value / PAGE_SIZE)),
);

const countText = computed(() =>
	total.value === 1 ? '1 delivery' : `${total.value} deliveries`,
);

const where = computed(() => {
	const result: Record<string, unknown> = {};
	if (outcome.value) {
		result.outcome = outcome.value;
	}
	if (integration.value) {
		result.integration = integration.value;
	}
	if (trigger.value) {
		result.trigger = trigger.value;
	}
	if (destination.value) {
		result.destination = { ilike: destination.value };
	}
	if (scopeBases.value) {
		for (const base of basesSt.getBases) {
			result[`bases.${base.name}`] = scopeBases.value[base.name] ?? null;
		}
	}
	if (correlationId.value) {
		result.correlationId = correlationId.value;
	}
	return result;
});

const configurationLink = (record: Delivery) =>
	`/configuration/${basesSt.getBases
		.map((base) => record.bases?.[base.name])
		.filter((el) => el)
		.map((el) => encodeURIComponent(`${el}`))
		.join('/')}`;

const clearScope = (key: string) => {
	const query = { ...route.query };
	delete query[key];
	router.replace({ query });
};

const load = async () => {
	const current = ++request;
	if (timer) {
		clearTimeout(timer);
		timer = undefined;
	}
	loading.value = true;
	error.value = false;
	try {
		const filter = {
			where: where.value,
			skip: page.value * PAGE_SIZE,
			limit: PAGE_SIZE,
		};
		const [list, count] = await Promise.all([
			towerAxios.get(
				`/executions?filter=${encodeURIComponent(JSON.stringify(filter))}`,
			),
			towerAxios.get(
				`/executions/count?filter=${encodeURIComponent(JSON.stringify({ where: where.value }))}`,
			),
		]);
		if (current !== request) {
			return;
		}
		records.value = list.data;
		total.value = count.data?.count ?? 0;
	} catch (e) {
		if (current === request) {
			error.value = true;
		}
	}
	if (current === request) {
		loading.value = false;
		// Outcomes follow while deliveries run
		if (records.value.some((el) => isOpen(el.outcome))) {
			timer = setTimeout(load, POLL_MS);
		}
	}
};

watch(
	() => JSON.stringify(where.value),
	() => {
		if (page.value === 0) {
			load();
		} else {
			page.value = 0;
		}
	},
);

watch(page, load, { immediate: true });

onBeforeUnmount(() => {
	request++;
	if (timer) {
		clearTimeout(timer);
	}
});
</script>

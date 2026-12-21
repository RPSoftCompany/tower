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
	<!--
		The comparison workspace of Archive and Time archive. The pages load the
		configurations and give their version or time controls ("when", and
		"header" for the table); this chooses how they are shown, from its own
		width:
		- wide: the configuration path, then the table;
		- narrow (under 40 rem): what is compared, Add configuration opening the
		  path in a dialog;
		- the table where it fits at readable widths, otherwise the stacked view
		  (Auto); Table and Stacked can be chosen, and are kept in the browser.
		Changing the view changes only how the same results are shown.
	-->
	<div ref="root" class="tower-comparison">
		<comparison-navigator
			v-if="!narrow"
			:count="configs.length"
			:max="max"
			class="tw:flex-none"
			@add="emit('add', $event)"
		/>
		<comparison-summary
			v-if="narrow || (view === 'stacked' && configs.length > 0)"
			:addable="narrow"
			:configs="configs"
			:max="max"
			@add="adding = true"
			@remove="emit('removeConfiguration', $event)"
			@switch-places="emit('switchPlaces', $event)"
		>
			<template #when="config"><slot name="when" v-bind="config" /></template>
		</comparison-summary>
		<q-dialog v-model="adding" @hide="adding = false">
			<q-card
				aria-labelledby="tower-comparison-add-title"
				class="tower-comparison-add"
				role="dialog"
			>
				<div class="tower-comparison-add__head">
					<h2 id="tower-comparison-add-title" class="tower-finder__title">
						Add configuration
					</h2>
				</div>
				<comparison-navigator
					:count="configs.length"
					:max="max"
					class="tower-comparison-add__navigator"
					@add="added"
				/>
				<q-card-actions align="right">
					<q-btn
						v-close-popup
						class="tower-btn-secondary"
						flat
						label="Cancel"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>
		<section aria-label="Comparison" class="tower-data-card">
			<search-toolbar
				v-if="configs.length > 0"
				v-model:filter="filter"
				v-model:showDiff="showDiff"
				:export-enabled="false"
				:import-enabled="false"
				:show-title="false"
				:title="title"
				class="tower-data-card__header"
				filter-label="Filter variables"
			>
				<template v-if="choosable" #afterFilter>
					<div class="tower-comparison__view">
						<span aria-hidden="true" class="tower-search__label">View</span>
						<segmented-control
							v-model="preference"
							:options="viewOptions"
							label="View"
						/>
					</div>
				</template>
			</search-toolbar>
			<div
				v-if="configs.length > 0"
				:class="{ 'tower-data-card__scroll--stacked': view === 'stacked' }"
				class="tower-data-card__scroll"
			>
				<compare-table
					v-if="view === 'table'"
					:compact="narrow"
					:configs="configs"
					:filter="filter"
					:scroll="!fits"
					:showDiff="showDiff"
					:variables="variables"
					@removeConfiguration="emit('removeConfiguration', $event)"
					@switchPlaces="emit('switchPlaces', $event)"
					@versionChanged="emit('versionChanged', $event)"
				>
					<template v-if="$slots.header" #header="config">
						<slot name="header" v-bind="config" />
					</template>
				</compare-table>
				<compare-stacked
					v-else
					:configs="configs"
					:filter="filter"
					:showDiff="showDiff"
					:variables="variables"
				/>
			</div>
			<empty-state
				v-else
				:text="emptyText"
				icon="sym_o_compare_arrows"
				title="No configurations selected"
			/>
		</section>
	</div>
</template>

<script lang="ts" setup>
import {
	ArchiveConfig,
	SwitchPlacesEvent,
	VersionChangeEvent,
} from 'components/basic/basics';
import CompareTable from 'components/basic/compareTable.vue';
import EmptyState from 'components/basic/emptyState.vue';
import SegmentedControl from 'components/basic/segmentedControl.vue';
import CompareStacked from 'components/comparison/compareStacked.vue';
import ComparisonSummary from 'components/comparison/comparisonSummary.vue';
import { tableWidth } from 'components/comparison/comparison';
import SearchToolbar from 'components/configuration/searchToolbar.vue';
import ComparisonNavigator, {
	ComparisonPath,
} from 'components/navigator/comparisonNavigator.vue';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

type Preference = 'auto' | 'table' | 'stacked';

const props = withDefaults(
	defineProps<{
		configs: Array<ArchiveConfig>;
		variables: Array<string>;
		title: string;
		emptyText: string;
		max?: number;
	}>(),
	{ max: 4 },
);

const emit = defineEmits<{
	add: [path: ComparisonPath];
	removeConfiguration: [id: string];
	switchPlaces: [event: SwitchPlacesEvent];
	versionChanged: [event: VersionChangeEvent];
}>();

defineSlots<{
	when?: (config: ArchiveConfig) => unknown;
	header?: (config: ArchiveConfig) => unknown;
}>();

const STORED = 'tower.comparison.view';
// Narrow: the path no longer fits beside its actions
const NARROW = 40;

const filter = ref('');
const showDiff = ref(true);
const adding = ref(false);

const stored = localStorage.getItem(STORED);
const preference = ref<Preference>(
	stored === 'table' || stored === 'stacked' ? stored : 'auto',
);
watch(preference, (value) => {
	if (value === 'auto') {
		localStorage.removeItem(STORED);
	} else {
		localStorage.setItem(STORED, value);
	}
});

//====================================================
// Width of the workspace
//====================================================
const root = ref<HTMLElement>();
const width = ref(0);
const rem = () =>
	parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

let observer: ResizeObserver | undefined;
onMounted(() => {
	if (!root.value) return;
	width.value = root.value.getBoundingClientRect().width / rem();
	observer = new ResizeObserver(([entry]) => {
		if (entry) {
			width.value = entry.contentRect.width / rem();
		}
	});
	observer.observe(root.value);
});
onBeforeUnmount(() => observer?.disconnect());

const narrow = computed(() => width.value > 0 && width.value < NARROW);

// The table's room: the card without its borders and the padding around
// the table
const fits = computed(
	() => width.value - 2.125 >= tableWidth(Math.max(props.configs.length, 1)),
);

const view = computed<'table' | 'stacked'>(() =>
	preference.value === 'auto'
		? fits.value
			? 'table'
			: 'stacked'
		: preference.value,
);

// Both views are useful when the table does not fit; a choice made stays
// visible, so that Auto can be chosen again
const choosable = computed(() => !fits.value || preference.value !== 'auto');

const viewOptions = [
	{ value: 'auto', label: 'Auto' },
	{ value: 'table', label: 'Table' },
	{ value: 'stacked', label: 'Stacked' },
];

const added = (path: ComparisonPath) => {
	adding.value = false;
	emit('add', path);
};
</script>

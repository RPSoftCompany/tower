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
	<!-- The headings of the columns, of the table and of the tree: which
	     configuration each one is. Dragging one onto another moves it. -->
	<div
		:class="{
			'tower-compare--scroll': scroll,
			'tower-compare-header--compact': compact,
		}"
		:style="columns"
		class="tower-compare-header tower-table-header tw:grid tw:gap-3 tw:sticky tw:px-2 tw:top-0 tw:z-10 tw:bg-workspace tw:overflow-auto tw:max-h-full"
	>
		<slot name="name"
			><div class="tower-compare-name tw:self-center">Name</div></slot
		>
		<q-card
			v-for="config of configs"
			:id="config.id"
			:key="config.id"
			:aria-label="
				cells ? describe(config, configs.indexOf(config)) : undefined
			"
			:draggable="configs.length > 1"
			class="tower-compare-head tw:bg-transparent tw:h-full tw:text-secondary tw:text-xs tw:font-normal tw:py-1 tw:col-span-2"
			:class="{ 'tw:cursor-grab': configs.length > 1 }"
			flat
			:role="cells ? 'columnheader' : undefined"
			square
			@dragend="dragged = undefined"
			@dragstart="onDragStart"
			@drop="onDrop"
		>
			<div
				v-if="dragged !== undefined"
				:id="config.id"
				class="tw:absolute dropCover"
				@dragover="allowDrop"
			></div>
			<q-inner-loading :showing="config.loading">
				<q-spinner-clock color="secondary" size="2rem" />
			</q-inner-loading>
			<!-- A narrow window: the letter and the path; the version and the
			     actions are in the summary above -->
			<div
				v-if="compact && !config.loading"
				class="tower-compare-header__compact"
			>
				<span aria-hidden="true" class="tower-compare-reference">{{
					config.reference
				}}</span>
				<span aria-hidden="true" class="tower-path-text">{{
					config.path
				}}</span>
				<span class="sr-only">{{
					describe(config, configs.indexOf(config))
				}}</span>
			</div>
			<comparison-header
				v-else-if="!config.loading"
				:config="config"
				:index="configs.indexOf(config)"
				@remove="emit('removeConfiguration', $event)"
			>
				<template #when="when"><slot name="when" v-bind="when" /></template>
			</comparison-header>
		</q-card>
		<div
			:role="cells ? 'columnheader' : undefined"
			class="tower-compare-actions"
		>
			<span v-if="cells" class="sr-only">Actions</span>
		</div>
	</div>
</template>

<script lang="ts" setup>
import { ArchiveConfig, SwitchPlacesEvent } from 'components/basic/basics';
import { columnsOf, describe } from 'components/comparison/comparison';
import ComparisonHeader from 'components/comparison/comparisonHeader.vue';
import { computed } from 'vue';

const props = defineProps<{
	configs: Array<ArchiveConfig>;
	/** Readable column widths, scrolled sideways when wider than the window */
	scroll?: boolean;
	/** The letter and the path only: the summary has the rest */
	compact?: boolean;
	/** The headings are cells of a grid */
	cells?: boolean;
}>();

const emit = defineEmits<{
	removeConfiguration: [id: string];
	switchPlaces: [event: SwitchPlacesEvent];
}>();

/** The configuration being dragged */
const dragged = defineModel<string | undefined>('dragged');

defineSlots<{
	name?: () => unknown;
	when?: (config: ArchiveConfig) => unknown;
}>();

// Readable widths: the names stay in sight when the table scrolls sideways
const columns = computed(() => columnsOf(props.configs.length, props.scroll));

const idOf = (event: DragEvent) => (event.target as HTMLElement).id;

const onDragStart = (event: DragEvent) => {
	dragged.value = idOf(event);
};

const onDrop = (event: DragEvent) => {
	event.preventDefault();
	const sourceId = dragged.value;
	dragged.value = undefined;
	if (sourceId !== undefined) {
		emit('switchPlaces', { sourceId, targetId: idOf(event) });
	}
};

// Onto another configuration only
const allowDrop = (event: DragEvent) => {
	if (idOf(event) && idOf(event) !== dragged.value) {
		event.preventDefault();
	}
};
</script>

<style scoped>
.dropCover {
	left: 0;
	right: 0;
	top: 0;
	bottom: 0;
	z-index: 2;
}
</style>

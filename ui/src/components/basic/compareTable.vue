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
	<compare-header
		v-model:dragged="dragged"
		:compact="compact"
		:configs="configs ?? []"
		:scroll="scroll"
		@remove-configuration="emit('removeConfiguration', $event)"
		@switch-places="emit('switchPlaces', $event)"
	>
		<template #when="when"><slot name="when" v-bind="when" /></template>
	</compare-header>
	<div
		:class="{ 'tower-compare--scroll': scroll }"
		:style="columns"
		class="tw:grid tw:gap-x-3 tw:max-h-full tw:px-2"
	>
		<template v-for="variableName of filteredVariables" :key="variableName">
			<div
				:data-variable="variableName"
				class="tower-compare-cell tower-compare-name tw:self-stretch fullWordWrap tower-mono"
			>
				<span class="tower-compare-name__text">{{ variableName }}</span>
				<!-- Drawn once in view, as the values are -->
				<q-intersection class="tower-compare-name__actions" once>
					<actions-button :target="targetOf(variableName)" />
				</q-intersection>
			</div>
			<q-intersection
				once
				v-for="(config, index) of configs"
				:key="config.id"
				class="tw:col-span-2 tw:min-h-8 tower-compareTableIntersection"
				transition="fade"
			>
				<q-card
					class="tower-compare-cell tw:bg-transparent fullWordWrap tower-mono tw:flex tw:flex-wrap tw:h-full"
					flat
					square
				>
					<q-inner-loading :showing="config.loading || dragged === config.id">
						<span></span>
					</q-inner-loading>
					<template v-if="config && !config.loading && dragged !== config.id">
						<compare-cell
							v-if="config.configuration"
							:baseline="configs?.[0]"
							:config="config"
							:index="index"
							:name="variableName"
							:show-diff="showDiff"
						/>
					</template>
				</q-card>
			</q-intersection>
		</template>
	</div>
</template>

<script lang="ts" setup>
import { ArchiveConfig } from 'components/basic/basics';
import {
	columnsOf,
	filterVariables,
	targetOf,
} from 'components/comparison/comparison';
import CompareCell from 'components/comparison/compareCell.vue';
import CompareHeader from 'components/comparison/compareHeader.vue';
import ActionsButton from 'components/variableActions/actionsButton.vue';
import { computed, ref } from 'vue';

//====================================================
// Interface
//====================================================
interface CompareTable {
	variables?: Array<string>;
	configs?: Array<ArchiveConfig>;
	showDiff?: boolean;
	filter?: string;
	/** Readable column widths, scrolled sideways when wider than the window */
	scroll?: boolean;
	/** Headers with the letter and the path only: the summary has the rest */
	compact?: boolean;
}

//====================================================
// Props
//====================================================
const props = defineProps<CompareTable>();

//====================================================
// Data
//====================================================
const dragged = ref<string>();

//====================================================
// Emits
//====================================================
const emit = defineEmits(['removeConfiguration', 'switchPlaces']);

//====================================================
// Computed
//====================================================
/**
 * A computed variable that filters a list of variables based on a given filter string and optional configuration.
 *
 * The filter is applied case-insensitively. If no filter is provided, the original list of variables is returned.
 * The filtering also supports checking against configuration-specific variables when a configuration is present.
 *
 * Dependency: This computed property depends on `props.filter`, `props.variables`, and optionally `props.configs` and their nested structures.
 *
 * @type {ComputedRef<Array<string>>} - A reactive reference that contains the filtered list of variables.
 */

const filteredVariables = computed(() =>
	filterVariables(props.variables, props.configs, props.filter),
);

// Readable widths: the names stay in sight when the table scrolls sideways
const columns = computed(() =>
	columnsOf(props.configs?.length ?? 0, props.scroll),
);
</script>

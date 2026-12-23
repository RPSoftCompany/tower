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
	<!-- A variable of the stacked view and of the tree in a narrow window: its
	     name, status and types, then a line for each configuration -->
	<div :role="cells ? 'rowheader' : undefined" class="tower-stacked__top">
		<div class="tw:flex-1 tw:min-w-0">
			<div class="tower-stacked__head">
				<span :id="labelId" class="tower-stacked__name tower-mono"
					><slot name="name">{{ row.name }}</slot></span
				>
				<span
					v-if="row.status"
					:class="`tower-compare-status--${row.tone}`"
					class="tower-compare-status"
					>{{ row.status }}</span
				>
			</div>
			<div v-if="row.types.length > 0" class="tower-stacked__type">
				{{ types }}
			</div>
		</div>
		<actions-button
			class="tower-stacked__actions"
			:target="targetOf(row.name)"
		/>
	</div>
	<dl :role="cells ? 'none' : undefined" class="tower-stacked__values">
		<div
			v-for="cell of row.cells"
			:key="cell.config.id"
			:class="`tower-stacked__line--${cell.state}`"
			:role="cells ? 'gridcell' : undefined"
			class="tower-stacked__line"
		>
			<dt :role="cells ? 'none' : undefined" class="tower-stacked__reference">
				<span aria-hidden="true" class="tower-compare-reference">{{
					cell.config.reference
				}}</span>
				<span class="sr-only">{{ describe(cell.config, cell.index) }}</span>
			</dt>
			<dd :role="cells ? 'none' : undefined" class="tower-stacked__value">
				<span v-if="cell.state === 'loading'" class="tower-stacked__note"
					>Loading</span
				>
				<span v-else-if="cell.state === 'missing'" class="tower-stacked__note"
					>Variable doesn't exist in this version</span
				>
				<template v-else-if="cell.state === 'notCompared'">
					<span class="tower-mono">{{ cell.text }}</span>
					<span class="tower-stacked__note">Not compared</span>
				</template>
				<span
					v-else-if="cell.text === '' || cell.text === undefined"
					class="tower-stacked__note"
					>Empty value</span
				>
				<!-- One text, its parts inline, as in the table -->
				<span
					v-else-if="showDiff && cell.state === 'different'"
					class="tower-stacked__text tower-mono"
					><span
						v-for="(diff, diffIndex) of diffOf(cell)"
						:key="diffIndex"
						:class="{
							'tower-diff-removed': diff.removed,
							'tower-diff-added': diff.added,
						}"
						>{{ diff.value }}</span
					></span
				>
				<span v-else class="tower-stacked__text tower-mono">{{
					cell.text
				}}</span>
			</dd>
		</div>
	</dl>
</template>

<script lang="ts" setup>
import {
	ComparisonCell,
	ComparisonRow,
	describe,
	diffStrings,
	targetOf,
} from 'components/comparison/comparison';
import { typeLabel } from 'components/constantVariables/constantVariable';
import ActionsButton from 'components/variableActions/actionsButton.vue';
import { computed } from 'vue';

const props = defineProps<{
	row: ComparisonRow;
	showDiff?: boolean;
	/** Names the group of its lines, outside of a grid */
	labelId?: string;
	/** Its parts are cells of a grid */
	cells?: boolean;
}>();

/** One type, or each configuration's when they differ */
const types = computed(() =>
	props.row.types.length === 1
		? typeLabel(props.row.types[0] as string)
		: props.row.cells
				.filter((el) => el.type)
				.map(
					(el) => `${typeLabel(el.type as string)} in ${el.config.reference}`,
				)
				.join(', '),
);

const diffOf = (cell: ComparisonCell) =>
	diffStrings(cell.text ?? '', props.row.cells[0]?.text ?? '');
</script>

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
		The comparison a variable at a time: its name, type and status, then a
		line for each configuration, named by its letter. The results are those
		of the table (comparison.ts); a variable is drawn once it comes near the
		window, and then keeps its height, whatever its values hold.
	-->
	<ol aria-label="Variables compared" class="tower-stacked">
		<li
			v-for="(row, index) of rows"
			:key="row.name"
			:data-variable="row.name"
			class="tower-stacked__item"
		>
			<q-intersection once class="tower-stacked__lazy" margin="400px">
				<div
					:aria-labelledby="`${id}-${index}`"
					class="tower-stacked__variable"
					role="group"
				>
					<compare-stacked-variable
						:label-id="`${id}-${index}`"
						:row="row"
						:show-diff="showDiff"
					/>
				</div>
			</q-intersection>
		</li>
	</ol>
</template>

<script lang="ts" setup>
import { ArchiveConfig } from 'components/basic/basics';
import { compare, filterVariables } from 'components/comparison/comparison';
import CompareStackedVariable from 'components/comparison/compareStackedVariable.vue';
import { computed, useId } from 'vue';

const props = defineProps<{
	variables?: Array<string>;
	configs: Array<ArchiveConfig>;
	showDiff?: boolean;
	filter?: string;
}>();

const id = `stacked-${useId()}`;

const rows = computed(() =>
	compare(
		filterVariables(props.variables, props.configs, props.filter) ?? [],
		props.configs,
	),
);
</script>

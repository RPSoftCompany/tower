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
					<div class="tower-stacked__head">
						<span
							:id="`${id}-${index}`"
							class="tower-stacked__name tower-mono"
							>{{ row.name }}</span
						>
						<span
							v-if="row.status"
							:class="`tower-compare-status--${row.tone}`"
							class="tower-compare-status"
							>{{ row.status }}</span
						>
					</div>
					<div v-if="row.types.length > 0" class="tower-stacked__type">
						{{ typesOf(row) }}
					</div>
					<dl class="tower-stacked__values">
						<div
							v-for="cell of row.cells"
							:key="cell.config.id"
							:class="`tower-stacked__line--${cell.state}`"
							class="tower-stacked__line"
						>
							<dt class="tower-stacked__reference">
								<span aria-hidden="true" class="tower-compare-reference">{{
									cell.config.reference
								}}</span>
								<span class="sr-only">{{
									describe(cell.config, cell.index)
								}}</span>
							</dt>
							<dd class="tower-stacked__value">
								<span
									v-if="cell.state === 'loading'"
									class="tower-stacked__note"
									>Loading</span
								>
								<span
									v-else-if="cell.state === 'missing'"
									class="tower-stacked__note"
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
										v-for="(diff, diffIndex) of diffOf(row.name, cell.config)"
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
				</div>
			</q-intersection>
		</li>
	</ol>
</template>

<script lang="ts" setup>
import { ArchiveConfig } from 'components/basic/basics';
import {
	compare,
	comparedText,
	ComparisonRow,
	describe,
	diffStrings,
	filterVariables,
} from 'components/comparison/comparison';
import { typeOptions } from 'components/constantVariables/constantVariable';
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

const label = (type: string) =>
	typeOptions.find((el) => el.value === type)?.label ?? type;

/** One type, or each configuration's when they differ */
const typesOf = (row: ComparisonRow) =>
	row.types.length === 1
		? label(row.types[0] as string)
		: row.cells
				.filter((el) => el.type)
				.map((el) => `${label(el.type as string)} in ${el.config.reference}`)
				.join(', ');

const diffOf = (name: string, config: ArchiveConfig) =>
	diffStrings(comparedText(name, config), comparedText(name, props.configs[0]));
</script>

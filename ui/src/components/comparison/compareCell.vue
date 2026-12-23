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
	<!-- What a configuration holds for a variable, in a column of the table or
	     of the tree. Values of passwords stay masked and are not compared. -->
	<div
		v-if="value === undefined"
		class="tw:text-muted tw:self-center tw:font-sans"
	>
		Variable doesn't exist in this version
	</div>
	<div
		v-else-if="
			index > 0 && passwordComparisonUnavailable(name, config, baseline)
		"
		class="tw:self-center tw:flex tw:gap-2 tw:flex-wrap"
	>
		<span>{{ value }}</span>
		<span class="tw:text-muted tw:font-sans">Not compared</span>
	</div>
	<!-- One text, the parts inline: a part with a line break must not become a
	     block of its own -->
	<div
		v-else
		class="tw:text-start tw:self-center tw:min-w-0 tw:w-full tw:whitespace-pre-wrap"
	>
		<template v-if="index > 0 && showDiff"
			><span
				v-for="(diff, diffIndex) of diffStrings(
					comparedText(name, config),
					comparedText(name, baseline),
				)"
				:key="diffIndex"
				:class="{
					'tower-diff-removed': diff.removed,
					'tower-diff-added': diff.added,
				}"
				>{{ diff.value }}</span
			></template
		><template v-else>{{ value }}</template
		><span
			v-if="nameEmpty && value === ''"
			class="tw:text-muted tw:font-sans"
			>{{
				index > 0 && showDiff && comparedText(name, baseline) !== ''
					? ' Empty value'
					: 'Empty value'
			}}</span
		>
	</div>
</template>

<script lang="ts" setup>
import { ArchiveConfig } from 'components/basic/basics';
import {
	comparedText,
	diffStrings,
	getVariableFromConfiguration,
	passwordComparisonUnavailable,
	variablesOf,
} from 'components/comparison/comparison';
import { computed } from 'vue';

const props = defineProps<{
	name: string;
	config: ArchiveConfig;
	index: number;
	/** The first configuration, which the others are compared with */
	baseline: ArchiveConfig | undefined;
	showDiff?: boolean;
	/** Says that a value is empty, instead of showing nothing */
	nameEmpty?: boolean;
}>();

const value = computed(() =>
	getVariableFromConfiguration(props.name, variablesOf(props.config)),
);
</script>

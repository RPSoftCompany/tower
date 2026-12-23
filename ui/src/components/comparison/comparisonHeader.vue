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
		The heading of a configuration's column, in rows its neighbours share
		(the column is a subgrid): letter, Baseline and remove; the path; the
		page's version or time and its date (the "when" slot, two rows); Version
		details. Read in that order, it says which configuration it is. The comment is in the details, so it never makes a column
		taller.
	-->
	<div class="tower-compare-head__top">
		<span class="tower-compare-reference">{{ config.reference }}</span>
		<span v-if="index === 0" class="tower-comparison-summary__baseline"
			>Baseline</span
		>
		<q-btn
			:aria-label="`Remove ${config.reference ?? ''}: ${config.path} from comparison`"
			class="tower-compare-head__remove"
			dense
			flat
			icon="sym_o_close"
			padding="0.125rem"
			@click="emit('remove', config.id)"
		/>
	</div>
	<div class="tower-compare-head__path tower-path-text">
		{{ config.path }}
	</div>
	<slot name="when" v-bind="config" />
	<div class="tower-compare-head__details">
		<version-details :config="config" />
	</div>
</template>

<script lang="ts" setup>
import { ArchiveConfig } from 'components/basic/basics';
import VersionDetails from 'components/comparison/versionDetails.vue';

defineProps<{ config: ArchiveConfig; index: number }>();

const emit = defineEmits<{ remove: [id: string] }>();
</script>

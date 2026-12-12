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
	<div
		class="tower-rule"
		role="group"
		:aria-label="`Allowed combination ${position}`"
	>
		<div
			class="tw:grid tw:flex-1 tw:gap-3 tw:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]"
		>
			<tower-select
				v-for="(base, index) of basesInThisRestriction"
				:key="base.name"
				v-model="localModel[base.name]"
				:clearable="true"
				:disable="readOnly"
				:label="base.name"
				:loading="false"
				:options="baseModels[index]"
				displayAsEmpty="Any"
			/>
		</div>
		<q-btn
			v-if="!readOnly"
			aria-label="Remove combination"
			class="tw:self-end tw:mb-0.5"
			flat
			icon="sym_o_delete"
			padding="xs"
			@click="emit('deleteRestriction', localModel.__id)"
		>
			<q-tooltip :delay="500">Remove combination</q-tooltip>
		</q-btn>
	</div>
</template>

<script lang="ts" setup>
/**
 * One restriction of a configuration model: a combination of values of the
 * bases before it. An empty field ("Any") matches every value.
 */
import { basesStore } from 'stores/bases';
import { computed } from 'vue';
import TowerSelect from 'components/basic/towerSelect.vue';

//====================================================
// Const
//====================================================
const basesSt = basesStore();

//====================================================
// Props
//====================================================
const props = defineProps<{
	baseModels: Array<Array<string>>;
	readOnly?: boolean;
	position?: number;
	modelValue: any;
}>();

//====================================================
// Emit
//====================================================
const emit = defineEmits(['update:modelValue', 'deleteRestriction']);

//====================================================
// Computed
//====================================================
/**
 * Bases before the current one: a restriction combines their values
 */
const basesInThisRestriction = computed(() => {
	return [...basesSt.getBases].splice(0, props.baseModels.length);
});

/**
 * Two-way binding for the restriction
 */
const localModel = computed({
	get: () => props.modelValue,
	set: (value) => emit('update:modelValue', value),
});
</script>

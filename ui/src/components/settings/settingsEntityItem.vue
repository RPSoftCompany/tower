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
	<li>
		<button
			:aria-current="active ? 'true' : undefined"
			:class="{ 'tower-entity-item--active': active }"
			class="tower-entity-item"
			type="button"
			@click="emit('select')"
		>
			<q-icon
				:name="icon"
				aria-hidden="true"
				class="tower-entity-item__icon"
				size="1.125rem"
			/>
			<span class="tw:flex-1 tw:min-w-0">
				<span :title="name" class="tower-entity-item__name">{{ name }}</span>
				<span
					v-if="detail"
					:title="detail"
					class="tower-entity-item__meta tower-entity-item__detail"
					>{{ detail }}</span
				>
				<span class="tower-entity-item__meta">{{ meta }}</span>
			</span>
			<!-- Kept while the list is shown instead of the entity -->
			<span v-if="active && context?.dirty()" class="tower-entity-item__unsaved"
				>Unsaved</span
			>
			<slot />
		</button>
	</li>
</template>

<script lang="ts" setup>
import { inject } from 'vue';
import { MASTER_DETAIL } from './masterDetail';

defineProps<{
	icon: string;
	name: string;
	meta: string;
	// A technical identifier under the name, such as an address
	detail?: string | undefined;
	active: boolean;
}>();

const emit = defineEmits(['select']);

const context = inject(MASTER_DETAIL, null);
</script>

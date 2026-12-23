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
	<!-- One administrative task: a heading that says what it is for, then its content -->
	<section :aria-labelledby="headingId" class="tower-settings-section">
		<header class="tower-settings-section__header">
			<q-icon
				v-if="icon"
				:name="icon"
				aria-hidden="true"
				class="tower-settings-section__icon"
				size="1.25rem"
			/>
			<div class="tower-flow-text">
				<h3 :id="headingId" class="tower-settings-section__title">
					{{ title }}
				</h3>
				<p v-if="description" class="tower-settings-section__description">
					{{ description }}
				</p>
			</div>
			<div v-if="$slots.actions" class="tower-settings-section__actions">
				<slot name="actions" />
			</div>
		</header>
		<div class="tower-settings-section__body">
			<slot />
		</div>
	</section>
</template>

<script lang="ts" setup>
import { useId } from 'vue';

defineProps<{
	title: string;
	description?: string;
	icon?: string;
}>();

const headingId = useId();
</script>

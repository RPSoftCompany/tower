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
	<!-- An operation: what it does, next to the control that does it -->
	<div class="tower-action-row">
		<q-icon
			v-if="icon"
			:name="icon"
			aria-hidden="true"
			class="tower-action-row__icon"
			size="1.125rem"
		/>
		<div class="tw:flex-1 tw:min-w-0">
			<div class="tower-action-row__title">{{ title }}</div>
			<div class="tower-action-row__description">
				<slot name="description">{{ description }}</slot>
			</div>
			<slot />
		</div>
		<div class="tower-action-row__action">
			<slot name="action" />
		</div>
	</div>
</template>

<script lang="ts" setup>
defineProps<{
	title: string;
	description?: string;
	icon?: string;
}>();
</script>

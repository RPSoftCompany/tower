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

<!-- Frame of the pages shown before the login: login, password, initialization -->
<template>
	<q-page class="tw:flex tw:items-center tw:justify-center tw:p-6">
		<div class="tw:w-full tw:max-w-90">
			<div class="tw:flex tw:items-center tw:gap-3 tw:mb-8">
				<img
					alt=""
					class="tw:size-10 tw:flex-none"
					height="384"
					src="../../assets/tower.png"
					width="384"
				/>
				<div class="tw:leading-tight">
					<div class="tw:font-semibold">Tower</div>
					<div class="tw:text-xs tw:text-secondary">Configuration server</div>
				</div>
			</div>
			<h1 class="tw:text-xl! tw:mb-1">{{ title }}</h1>
			<p v-if="description" class="tw:text-sm tw:text-secondary tw:mb-6">
				{{ description }}
			</p>
			<div v-else class="tw:mb-6"></div>
			<slot />
		</div>
	</q-page>
</template>

<script lang="ts" setup>
defineProps<{
	title: string;
	description?: string;
}>();
</script>

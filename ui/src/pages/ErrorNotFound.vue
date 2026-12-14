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
	<auth-panel
		description="There is nothing at this address. It may have been mistyped, or the page may have moved."
		title="Page not found"
	>
		<q-btn
			class="tw:bg-action tower-btn-large tw:w-full"
			flat
			label="Go to Tower"
			no-caps
			to="/"
		/>
	</auth-panel>
</template>

<script lang="ts" setup>
import AuthPanel from 'components/basic/authPanel.vue';
</script>

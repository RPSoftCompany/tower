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
		v-if="noAccess"
		description="You are signed in, but an administrator of Tower has to give you access. Contact them, then sign in again."
		title="You have no access yet"
	>
		<q-btn
			class="tower-btn-secondary tower-btn-large tw:w-full"
			flat
			label="Back to sign in"
			no-caps
			to="/login"
		/>
	</auth-panel>
	<auth-panel
		v-else
		description="Your account does not have the permissions this page needs. An administrator of Tower can give them to you."
		title="You cannot see this page"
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
import { useRoute } from 'vue-router';
import AuthPanel from 'components/basic/authPanel.vue';

const noAccess = useRoute().query.reason === 'noAccess';
</script>

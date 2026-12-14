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
		class="tw:fixed tw:inset-0 tw:flex tw:items-center tw:justify-center tw:p-6"
	>
		<div class="tw:max-w-110">
			<template v-if="noAccess">
				<h1 class="tw:text-xl! tw:mb-2">You have no access yet</h1>
				<p class="tw:text-sm tw:text-secondary">
					You have logged in, but an administrator of Tower has to give you
					access. Contact them and sign in again afterwards.
				</p>
			</template>
			<template v-else>
				<div class="tw:text-sm tw:text-muted tw:mb-1">Error 403</div>
				<h1 class="tw:text-xl! tw:mb-2">You cannot see this page</h1>
				<p class="tw:text-sm tw:text-secondary">
					You have insufficient permissions to view this page.
				</p>
			</template>

			<q-btn
				:label="noAccess ? 'Back to sign in' : 'Go to Tower'"
				class="tw:bg-action tw:mt-6"
				flat
				to="/login"
			/>
		</div>
	</div>
</template>

<script lang="ts" setup>
import { useRoute } from 'vue-router';

const noAccess = useRoute().query.reason === 'noAccess';
</script>

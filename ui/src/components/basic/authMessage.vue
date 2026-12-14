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
	<!-- What happened, in a page before signing in: an error is read at once
	     (alert), information when there is a pause (status) -->
	<div
		:class="`tower-auth__message--${tone}`"
		:role="tone === 'error' ? 'alert' : 'status'"
		class="tower-auth__message"
	>
		<q-icon
			:name="
				tone === 'error'
					? 'sym_o_error'
					: tone === 'success'
						? 'sym_o_check_circle'
						: 'sym_o_info'
			"
			aria-hidden="true"
			size="1rem"
		/>
		<div>
			<div class="tower-auth__message-title">{{ title }}</div>
			<div v-if="text">{{ text }}</div>
		</div>
	</div>
</template>

<script lang="ts" setup>
import { AuthMessage } from 'components/basic/authMessage';

defineProps<AuthMessage>();
</script>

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
	<!-- A password in search results: never loaded, so the same mask for
	     every length, and nothing to reveal or copy -->
	<span class="tower-password-mask">
		<q-icon aria-hidden="true" name="sym_o_lock" size="0.875rem" />
		<span aria-hidden="true" class="tower-mono">{{ PASSWORD_MASK }}</span>
		<span class="tw:sr-only">Password, value hidden</span>
	</span>
</template>

<script lang="ts" setup>
import { PASSWORD_MASK } from 'components/findVariable/findResults';
</script>

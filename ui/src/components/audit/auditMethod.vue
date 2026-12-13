<!--
  - Copyright RPSoft 2019,2026. All Rights Reserved.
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
	<!-- The method is its text; the color only adds to it -->
	<span :class="`tower-method--${tone}`" class="tower-method">{{
		method
	}}</span>
</template>

<script lang="ts" setup>
import { computed } from 'vue';

const props = defineProps<{ method: string }>();

const tone = computed(() => {
	if (['GET', 'HEAD', 'OPTIONS'].includes(props.method)) {
		return 'read';
	}

	return props.method === 'DELETE' ? 'delete' : 'write';
});
</script>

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
	<!--
		Instructions for a field, kept visible while it is edited and when it
		shows an error, and read with it: the field gets describedBy as its
		aria-describedby.
	-->
	<div class="tower-field-help-group">
		<slot :described-by="shown ? id : undefined" />
		<div v-if="shown" :id="id" class="tower-field-help">
			<slot name="help">{{ text }}</slot>
		</div>
	</div>
</template>

<script lang="ts" setup>
import { computed, useId, useSlots } from 'vue';

const props = defineProps<{
	// The instructions, unless given in the help slot; none: nothing shown
	text?: string | undefined;
}>();

const slots = useSlots();

const shown = computed(() => !!props.text || !!slots.help);

const id = `tower-help-${useId()}`;
</script>

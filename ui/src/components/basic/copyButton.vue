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
	<!--
		Copies a value. Whether it worked is said next to the button, and to
		screen readers, for a moment.
	-->
	<span class="tower-copy">
		<q-btn
			:aria-label="label"
			:icon="state === 'copied' ? 'sym_o_check' : 'sym_o_content_copy'"
			:tabindex="tabindex"
			class="tower-copy__button"
			flat
			padding="xs"
			size="sm"
			@click="copy"
		/>
		<span
			:class="{ 'tower-copy__status--error': state === 'failed' }"
			aria-live="polite"
			class="tower-copy__status"
			>{{ statusText }}</span
		>
	</span>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, ref } from 'vue';
import { copyToClipboard } from 'quasar';

const props = defineProps<{
	value: string;
	/** The name of the button, such as Copy request path */
	label: string;
	/** -1 where Tab should not stop at it, as in rows of a treegrid */
	tabindex?: number | undefined;
}>();

const state = ref<'idle' | 'copied' | 'failed'>('idle');
let timer: ReturnType<typeof setTimeout> | undefined;

const statusText = computed(() =>
	state.value === 'copied'
		? 'Copied'
		: state.value === 'failed'
			? 'Could not copy'
			: '',
);

const copy = async () => {
	clearTimeout(timer);

	try {
		await copyToClipboard(props.value);
		state.value = 'copied';
	} catch (e) {
		state.value = 'failed';
	}

	timer = setTimeout(() => (state.value = 'idle'), 2500);
};

onBeforeUnmount(() => clearTimeout(timer));
</script>

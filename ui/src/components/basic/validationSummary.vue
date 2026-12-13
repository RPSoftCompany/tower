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
	<!-- What stops saving: the current state, until every problem is fixed -->
	<div
		v-if="problems.length > 0"
		aria-label="Validation errors"
		class="tower-validation-summary"
		role="region"
	>
		<div class="tw:flex tw:items-center tw:gap-2">
			<q-icon class="tw:flex-none" name="sym_o_error" size="1.125rem" />
			<div aria-live="polite" class="tw:flex-1 tw:min-w-0">
				<span class="tw:font-semibold">{{
					problems.length === 1 ? problems[0] : countText
				}}</span>
				<span class="tower-validation-summary__text">
					· Fix before saving.</span
				>
			</div>
			<q-btn
				v-if="problems.length === 1"
				class="tower-validation-summary__link"
				flat
				icon-right="sym_o_arrow_downward"
				label="Go to error"
				no-caps
				padding="xs sm"
				@click="goTo(0)"
			/>
			<template v-else>
				<span v-if="fieldCount > 0" class="tw:text-xs"
					>{{ position + 1 }} of {{ fieldCount }}</span
				>
				<q-btn
					aria-label="Previous error"
					class="tower-validation-summary__btn"
					flat
					icon="sym_o_keyboard_arrow_up"
					padding="2px"
					round
					@click="goTo(position - 1)"
				/>
				<q-btn
					aria-label="Next error"
					class="tower-validation-summary__btn"
					flat
					icon="sym_o_keyboard_arrow_down"
					padding="2px"
					round
					@click="goTo(fieldCount > 0 ? position + 1 : 0)"
				/>
			</template>
		</div>
		<ul
			v-if="problems.length > 1"
			class="tower-validation-summary__list tower-validation-summary__text"
		>
			<li v-for="problem of problems" :key="problem">{{ problem }}</li>
		</ul>
	</div>
</template>

<script lang="ts" setup>
import { computed, nextTick, ref } from 'vue';

//====================================================
// Props and emits
//====================================================
const props = defineProps<{
	// Every problem, as a sentence
	problems: Array<string>;
	// Where the invalid fields are
	scope?: HTMLElement | null;
}>();

// Before moving, the page shows the errors of every field (and may switch tab)
const emit = defineEmits(['reveal']);

//====================================================
// Data
//====================================================
const position = ref(0);
const fieldCount = ref(0);

const countText = computed(() => {
	return `${props.problems.length} problems`;
});

//====================================================
// Methods
//====================================================
/**
 * Shows the errors of every field, then scrolls to and focuses one of them
 */
const goTo = async (index: number) => {
	emit('reveal');
	await nextTick();
	await new Promise((resolve) => setTimeout(resolve, 50));

	const scope = props.scope;
	if (!scope) {
		return;
	}

	const fields = Array.from(
		// Invalid fields, and places marked as errors, such as an empty list
		// that needs an item
		scope.querySelectorAll<HTMLElement>('.q-field--error, [data-error-target]'),
	);
	fieldCount.value = fields.length;

	if (fields.length === 0) {
		scope.scrollIntoView({ block: 'start', behavior: 'smooth' });
		return;
	}

	position.value = (index + fields.length) % fields.length;
	const field = fields[position.value];
	field?.scrollIntoView({ block: 'center', behavior: 'smooth' });
	// The text box itself, not the frame around it
	const target =
		field?.querySelector<HTMLElement>('input, textarea') ??
		field?.querySelector<HTMLElement>('[tabindex]:not([tabindex="-1"])');
	target?.focus({ preventScroll: true });
};
</script>

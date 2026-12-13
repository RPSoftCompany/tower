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
	<!-- One base's values, opened from a button of the path -->
	<q-btn
		:aria-label="label"
		:class="extend ? 'tower-path__extend' : 'tower-path-segment__change'"
		:data-base="base.name"
		flat
		no-caps
		:padding="extend ? undefined : '0 0.375rem'"
	>
		<template v-if="extend">
			<q-icon aria-hidden="true" name="sym_o_add" size="1rem" />
			<span>{{ text }}</span>
		</template>
		<q-icon
			v-else
			aria-hidden="true"
			name="sym_o_keyboard_arrow_down"
			size="1.125rem"
		/>
		<q-menu
			v-model="open"
			:offset="[0, 4]"
			anchor="bottom left"
			class="tower-value-menu"
			self="top left"
			@hide="search = ''"
			@show="focusFirst"
		>
			<div class="tower-value-menu__body">
				<q-input
					v-if="options.length > SEARCH_FROM"
					ref="searchInput"
					v-model="search"
					:label="`Filter ${base.name} values`"
					autocomplete="off"
					class="tower-value-menu__search"
					dense
					outlined
					@keydown.down.prevent="focusOption(0)"
				/>
				<ul
					ref="list"
					:aria-label="`Values of ${base.name}`"
					class="tower-value-menu__list"
					role="listbox"
				>
					<li
						v-for="(name, index) of shown"
						:key="name"
						:aria-selected="name === current"
						:class="{
							'tower-value-menu__option--selected': name === current,
							'tower-value-menu__option--empty': name === EMPTY,
						}"
						class="tower-value-menu__option"
						role="option"
						tabindex="-1"
						@click="choose(name)"
						@keydown="onKey($event, index)"
					>
						<q-icon
							:name="name === current ? 'sym_o_check' : ''"
							aria-hidden="true"
							class="tower-value-menu__check"
							size="1rem"
						/>
						<span class="tower-value-menu__text">{{ valueText(name) }}</span>
					</li>
				</ul>
				<p v-if="shown.length === 0" class="tower-value-menu__none">
					No matching values.
				</p>
			</div>
		</q-menu>
	</q-btn>
</template>

<script lang="ts" setup>
import { computed, nextTick, ref } from 'vue';
import { Base } from 'components/bases/base';
import { EMPTY, valueText } from 'components/navigator/configurationPath';

// Shorter lists are read at a glance
const SEARCH_FROM = 10;

const props = defineProps<{
	base: Base;
	// Accessible name of the button
	label: string;
	options: Array<string>;
	current?: string | undefined;
	// The button adds the base to the path, with this text
	extend?: boolean;
	text?: string;
}>();

const emit = defineEmits<{ select: [name: string] }>();

const open = ref(false);
const search = ref('');
const list = ref<HTMLElement | null>(null);
const searchInput = ref<{ focus: () => void } | null>(null);

const shown = computed(() => {
	const words = search.value.trim().toLowerCase();
	return words
		? props.options.filter((el) => valueText(el).toLowerCase().includes(words))
		: props.options;
});

const optionElements = () =>
	Array.from(list.value?.querySelectorAll<HTMLElement>('[role=option]') ?? []);

const focusOption = (index: number) => {
	const all = optionElements();
	all[Math.max(0, Math.min(index, all.length - 1))]?.focus();
};

// The chosen value, or the filter of a long list
const focusFirst = async () => {
	await nextTick();
	if (searchInput.value) {
		searchInput.value.focus();
		return;
	}
	const index = shown.value.indexOf(props.current ?? '');
	focusOption(index >= 0 ? index : 0);
};

const choose = (name: string) => {
	open.value = false;
	emit('select', name);
};

const onKey = (event: KeyboardEvent, index: number) => {
	const moves: Record<string, number> = {
		ArrowDown: index + 1,
		ArrowUp: index - 1,
		Home: 0,
		End: shown.value.length - 1,
	};
	if (event.key in moves) {
		event.preventDefault();
		if (event.key === 'ArrowUp' && index === 0 && searchInput.value) {
			searchInput.value.focus();
		} else {
			focusOption(moves[event.key] as number);
		}
	} else if (event.key === 'Enter' || event.key === ' ') {
		event.preventDefault();
		choose(shown.value[index] as string);
	}
};
</script>

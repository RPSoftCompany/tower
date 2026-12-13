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
	<!-- The configuration path: the values chosen, in the order of the bases.
	     Each value opens the level it ends (as the page decides) and has its
	     own button to change it; the rest of the path stays. -->
	<section :aria-labelledby="headingId" class="tower-navigator">
		<div class="tower-navigator__head">
			<h2 :id="headingId" class="tower-navigator__title">{{ heading }}</h2>
			<div v-if="$slots.actions" class="tower-navigator__actions">
				<slot name="actions" />
			</div>
		</div>
		<div class="tower-navigator__body">
			<div
				v-if="modelsSt.error && !modelsSt.loaded"
				class="tower-navigator__state"
				role="alert"
			>
				<q-icon aria-hidden="true" name="sym_o_error" size="1rem" />
				The values of the bases could not be loaded.
				<q-btn
					class="tower-btn-secondary"
					flat
					label="Try again"
					no-caps
					padding="xs sm"
					@click="modelsSt.load(towerAxios)"
				/>
			</div>
			<div
				v-else-if="!modelsSt.loaded"
				aria-live="polite"
				class="tower-navigator__state"
			>
				<q-spinner aria-hidden="true" size="1rem" />
				Loading the values of the bases
			</div>
			<!-- Clips the separator at the start of each row -->
			<div v-else class="tower-path">
				<ol class="tower-path__list">
					<li
						v-for="(segment, index) of segments"
						:key="segment.base.name"
						class="tower-path__item"
					>
						<div
							:class="{
								'tower-path-segment--current': index === segments.length - 1,
								'tower-path-segment--problem': !!segment.problem,
							}"
							class="tower-path-segment"
						>
							<component
								:is="openLabel(index) ? 'button' : 'span'"
								:aria-current="
									index === segments.length - 1 ? 'location' : undefined
								"
								:aria-describedby="
									segment.problem ? `${headingId}-problem-${index}` : undefined
								"
								:aria-label="openLabel(index) ?? undefined"
								:type="openLabel(index) ? 'button' : undefined"
								class="tower-path-segment__open"
								@click="openLabel(index) && openAt(index)"
							>
								<q-icon
									v-if="segment.base.icon"
									:name="segment.base.icon"
									aria-hidden="true"
									class="tower-path-segment__icon"
									size="1rem"
								/>
								<span class="tower-path-segment__text">
									<span class="tower-path-segment__base">{{
										segment.base.name
									}}</span>
									<span
										:class="{
											'tower-path-segment__value--empty':
												segment.name === EMPTY,
										}"
										class="tower-path-segment__value"
										>{{ valueText(segment.name) }}</span
									>
								</span>
								<q-icon
									v-if="segment.problem"
									aria-hidden="true"
									class="tower-path-segment__warning"
									name="sym_o_error"
									size="1rem"
								/>
							</component>
							<base-value-menu
								:base="segment.base"
								:current="segment.name"
								:label="`Change ${segment.base.name} value`"
								:options="optionsOf(index)"
								@select="change(segment.base.name, $event)"
							/>
						</div>
					</li>
					<li v-if="nextBase" class="tower-path__item">
						<base-value-menu
							:base="nextBase"
							:label="
								segments.length === 0
									? `Select ${nextBase.name}`
									: `Add ${nextBase.name} to the path`
							"
							:options="optionsOf(segments.length)"
							:text="
								segments.length === 0
									? `Select ${nextBase.name}`
									: nextBase.name
							"
							extend
							@select="change(nextBase.name, $event)"
						/>
					</li>
				</ol>
			</div>
			<ul v-if="problems.length > 0" class="tower-navigator__problems">
				<li
					v-for="item of problems"
					:id="`${headingId}-problem-${item.index}`"
					:key="item.index"
				>
					<q-icon aria-hidden="true" name="sym_o_error" size="1rem" />
					{{ item.text }}
				</li>
			</ul>
			<slot name="message" />
			<div class="sr-only" role="status">{{ announcement }}</div>
		</div>
		<div v-if="$slots.footer" class="tower-context-bar__footer">
			<slot name="footer" />
		</div>
	</section>
</template>

<script lang="ts" setup>
import { computed, ref, useId, watch } from 'vue';
import { towerAxios } from 'boot/axios';
import { basesStore } from 'stores/bases';
import { configurationModelsStore } from 'stores/configurationModels';
import BaseValueMenu from 'components/navigator/baseValueMenu.vue';
import {
	applicableBases,
	EMPTY,
	optionsAt,
	PathContext,
	PathSegment,
	PathSelection,
	pathText,
	segmentsOf,
	truncated,
	valueText,
	withValue,
} from 'components/navigator/configurationPath';

const props = withDefaults(
	defineProps<{
		selection: PathSelection;
		// Accessible name of opening the path up to a value, or null where the
		// page opens nothing there. The last value is what is shown.
		openLabelOf?: (prefix: Array<PathSegment>) => string | null;
		heading?: string;
	}>(),
	{ heading: 'Configuration path', openLabelOf: () => null },
);

const emit = defineEmits<{
	// open: the path up to a value; value: one value changed, the rest kept;
	// extend: a value added at the end
	change: [selection: PathSelection, how: 'open' | 'value' | 'extend'];
}>();

const baseSt = basesStore();
const modelsSt = configurationModelsStore();
const headingId = useId();

const context = computed<PathContext>(() => ({
	bases: baseSt.getBases,
	models: modelsSt.byBase,
}));

const segments = computed(() => segmentsOf(props.selection, context.value));

const nextBase = computed(() => {
	const bases = applicableBases(context.value, props.selection.values);
	return bases[segments.value.length] ?? null;
});

const problems = computed(() =>
	segments.value
		.map((el, index) => ({ index, text: el.problem ?? '' }))
		.filter((el) => el.text),
);

const openLabel = (index: number) =>
	index < segments.value.length - 1
		? props.openLabelOf(segments.value.slice(0, index + 1))
		: null;

// The values a position can have; a value no longer allowed stays listed
// while it is chosen, to be changed
const optionsOf = (index: number) => {
	const base = applicableBases(context.value, props.selection.values)[index];
	if (!base) {
		return [];
	}
	const options = optionsAt(
		context.value,
		base.name,
		segments.value.slice(0, index),
	);
	const current = segments.value[index]?.name;
	return current && !options.includes(current)
		? [...options, current]
		: options;
};

const openAt = (index: number) =>
	emit('change', truncated(props.selection, context.value, index + 1), 'open');

const change = (base: string, name: string) => {
	const extending = !segments.value.some((el) => el.base.name === base);
	emit(
		'change',
		withValue(props.selection, context.value, base, name),
		extending ? 'extend' : 'value',
	);
};

// Said when the path changes, with what cannot be used
const announcement = ref('');
watch(
	() =>
		pathText(segments.value) + problems.value.map((el) => el.text).join(' '),
	() => {
		const path = pathText(segments.value) || 'nothing selected';
		announcement.value = [
			`Path: ${path}.`,
			...problems.value.map((el) => el.text),
		].join(' ');
	},
);
</script>

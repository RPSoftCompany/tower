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
		The configurations compared, in their order: each with its letter, its
		full path and its version or time (from the page, the "when" slot). The
		first is the baseline. Its menu reorders and removes; in a narrow window
		Add configuration opens the path in a dialog.
	-->
	<section :aria-labelledby="`${id}-title`" class="tower-comparison-summary">
		<div class="tower-comparison-summary__head">
			<h2 :id="`${id}-title`" class="tower-navigator__title">Compared</h2>
			<span aria-live="polite" class="tower-comparison-summary__count"
				>{{ configs.length }} of {{ max }}</span
			>
			<q-btn
				v-if="addable"
				:id="`${id}-add`"
				:disable="configs.length >= max"
				class="tower-btn-secondary tower-comparison-summary__add"
				flat
				icon="sym_o_add"
				label="Add configuration"
				@click="emit('add')"
			/>
		</div>
		<p
			v-if="addable && configs.length >= max"
			class="tower-comparison-summary__limit"
		>
			At most {{ max }} configurations are compared: remove one to add another.
		</p>
		<ol v-if="configs.length > 0" class="tower-comparison-summary__list">
			<li
				v-for="(config, index) of configs"
				:key="config.id"
				:aria-label="describe(config, index)"
				class="tower-comparison-summary__item"
			>
				<span aria-hidden="true" class="tower-compare-reference">{{
					config.reference
				}}</span>
				<div class="tower-comparison-summary__body">
					<div class="tower-comparison-summary__path">{{ config.path }}</div>
					<div v-if="index === 0" class="tower-comparison-summary__baseline">
						Baseline
					</div>
					<div v-if="config.loading" class="tower-meta">Loading</div>
					<template v-else>
						<slot name="when" v-bind="config" />
						<version-details :config="config" />
					</template>
				</div>
				<q-btn
					:id="`${id}-actions-${config.id}`"
					:aria-label="`Actions for ${config.reference}: ${config.path}`"
					class="tower-comparison-summary__menu"
					flat
					icon="sym_o_more_vert"
					round
				>
					<!-- The action runs once its menu has closed, then the focus is
						back on the configuration's button wherever it went -->
					<q-menu anchor="bottom right" self="top right" @hide="run">
						<q-list class="tw:min-w-48" dense role="menu">
							<q-item
								v-if="index > 0"
								v-close-popup
								clickable
								role="menuitem"
								@click="later(() => move(config, configs[0]), config.id)"
							>
								<q-item-section>Set as baseline</q-item-section>
							</q-item>
							<q-item
								v-if="index > 0"
								v-close-popup
								clickable
								role="menuitem"
								@click="
									later(() => move(config, configs[index - 1]), config.id)
								"
							>
								<q-item-section>Move up</q-item-section>
							</q-item>
							<q-item
								v-if="index < configs.length - 1"
								v-close-popup
								clickable
								role="menuitem"
								@click="
									later(() => move(config, configs[index + 1]), config.id)
								"
							>
								<q-item-section>Move down</q-item-section>
							</q-item>
							<q-item
								v-close-popup
								clickable
								role="menuitem"
								@click="later(() => emit('remove', config.id), removed(index))"
							>
								<q-item-section>Remove configuration</q-item-section>
							</q-item>
						</q-list>
					</q-menu>
				</q-btn>
			</li>
		</ol>
	</section>
</template>

<script lang="ts" setup>
import { ArchiveConfig, SwitchPlacesEvent } from 'components/basic/basics';
import { describe } from 'components/comparison/comparison';
import VersionDetails from 'components/comparison/versionDetails.vue';
import { nextTick, useId } from 'vue';

const props = withDefaults(
	defineProps<{
		configs: Array<ArchiveConfig>;
		max?: number;
		/** Add configuration, in a narrow window */
		addable?: boolean;
	}>(),
	{ max: 4 },
);

const emit = defineEmits<{
	add: [];
	remove: [id: string];
	switchPlaces: [event: SwitchPlacesEvent];
}>();

const id = `summary-${useId()}`;

/** The action chosen in a menu, and where the focus goes after it */
let pending: { action: () => void; focus: string | undefined } | undefined;

const later = (action: () => void, focus: string | undefined) => {
	pending = { action, focus };
};

/**
 * After a removal: the next configuration, else the one before, else Add
 * configuration
 */
const removed = (index: number) =>
	(props.configs[index + 1] ?? props.configs[index - 1])?.id;

const run = async () => {
	const chosen = pending;
	pending = undefined;
	if (!chosen) {
		return;
	}
	chosen.action();
	await nextTick();
	const target =
		(chosen.focus &&
			document.getElementById(`${id}-actions-${chosen.focus}`)) ||
		document.getElementById(`${id}-add`);
	target?.focus();
};

/**
 * Moves a configuration to the place of another, as dragging a column does:
 * before it when it goes up, after it when it goes down.
 */
const move = (config: ArchiveConfig, target?: ArchiveConfig) => {
	if (target) {
		emit('switchPlaces', { sourceId: config.id, targetId: target.id });
	}
};
</script>

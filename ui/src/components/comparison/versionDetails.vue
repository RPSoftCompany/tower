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
		What a compared version is: its number, path, time, author and whole
		comment, from what the comparison loaded. A popover by its column on a
		wide screen, a dialog on a narrow one. A missing comment or author is
		left out, as in History.
	-->
	<q-btn
		:aria-label="`Version details of ${config.reference ?? ''}: ${config.path}`"
		:aria-expanded="shown"
		aria-haspopup="dialog"
		class="tower-version-details__open"
		dense
		flat
		icon="sym_o_info"
		label="Version details"
		no-caps
		@click="shown = !shown"
	>
		<component
			:is="dialog ? QDialog : QMenu"
			v-model="shown"
			v-bind="
				dialog
					? {}
					: { anchor: 'bottom left', self: 'top left', noParentEvent: true }
			"
		>
			<div
				:aria-labelledby="`${id}-title`"
				:class="{ 'tower-version-details--dialog': dialog }"
				class="tower-version-details"
				role="dialog"
			>
				<div class="tower-version-details__head">
					<h3 :id="`${id}-title`" class="tower-version-details__title">
						Version #{{ version.number }}
					</h3>
					<q-btn
						v-close-popup
						aria-label="Close version details"
						dense
						flat
						icon="sym_o_close"
						padding="xs"
						round
					/>
				</div>
				<dl class="tower-version-details__list">
					<div>
						<dt>Configuration</dt>
						<dd class="tower-mono">{{ config.path }}</dd>
					</div>
					<div v-if="version.requested">
						<dt>Requested time</dt>
						<dd>{{ version.requested }}</dd>
					</div>
					<div v-if="version.created">
						<dt>Saved</dt>
						<dd>{{ version.created }}</dd>
					</div>
					<div v-if="version.by">
						<dt>Created by</dt>
						<dd>{{ version.by }}</dd>
					</div>
					<div v-if="version.comment">
						<dt>Comment</dt>
						<dd class="tower-version-details__comment" tabindex="0">
							{{ version.comment }}
						</dd>
					</div>
				</dl>
			</div>
		</component>
	</q-btn>
</template>

<script lang="ts" setup>
import { ArchiveConfig } from 'components/basic/basics';
import { versionOf } from 'components/comparison/comparison';
import { QDialog, QMenu, useQuasar } from 'quasar';
import { computed, ref, useId } from 'vue';

const props = defineProps<{ config: ArchiveConfig }>();

const $q = useQuasar();
const id = `version-${useId()}`;
const shown = ref(false);
// A phone: a dialog, not a popover beside a column
const dialog = computed(() => $q.screen.lt.sm);
const version = computed(() => versionOf(props.config));
</script>

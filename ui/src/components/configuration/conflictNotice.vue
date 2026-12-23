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
	<!-- A save refused because another version was saved meanwhile. The draft
	     stays; the user chooses what happens to it -->
	<section
		aria-labelledby="tower-conflict-title"
		class="tower-conflict"
		data-testid="conflict-notice"
	>
		<div class="tower-conflict__header">
			<q-icon
				aria-hidden="true"
				class="tower-conflict__icon"
				name="sym_o_warning"
				size="1.25rem"
			/>
			<div class="tw:flex-1 tw:min-w-0">
				<div id="tower-conflict-title" class="tower-conflict__title">
					Version #{{ conflict.current }} was saved while you were editing
				</div>
				<div class="tower-conflict__text" role="alert">
					Your changes, based on version #{{ conflict.basedOn }}, were not
					saved. They are still here.
				</div>
			</div>
		</div>
		<div v-if="conflict.unknown" class="tower-conflict__text">
			What version #{{ conflict.current }} changed could not be loaded.
		</div>
		<template v-else>
			<div class="tower-conflict__subtitle">
				Changed in version #{{ conflict.current }}
			</div>
			<div v-if="conflict.changes.length === 0" class="tower-conflict__text">
				No variable changed.
			</div>
			<ul v-else class="tower-conflict__list">
				<li v-for="change of conflict.changes" :key="change.name">
					<span class="tower-conflict__name">{{ change.name }}</span>
					<span class="tower-conflict__kind">{{ KIND[change.kind] }}</span>
					<span v-if="change.kind === 'changed'" class="tower-conflict__value"
						>{{ change.before }} → {{ change.after }}</span
					>
					<span v-else class="tower-conflict__value">{{
						change.after ?? change.before
					}}</span>
				</li>
			</ul>
		</template>
		<div class="tower-conflict__text">
			Saving your changes replaces version #{{ conflict.current }} with them,
			including the variables it changed.
		</div>
		<div class="tower-conflict__actions">
			<q-btn
				:label="`Save my changes as version #${conflict.current + 1}`"
				:loading="saving"
				class="tw:bg-action"
				flat
				no-caps
				@click="emit('keep-mine')"
			/>
			<q-btn
				:disable="saving"
				:label="`Discard my changes and load version #${conflict.current}`"
				class="tower-btn-secondary"
				flat
				no-caps
				@click="emit('load-theirs')"
			/>
		</div>
	</section>
</template>

<script lang="ts" setup>
import { Conflict } from 'components/configuration/conflict';

defineProps<{
	conflict: Conflict;
	saving?: boolean | undefined;
}>();

const emit = defineEmits(['keep-mine', 'load-theirs']);

const KIND: Record<string, string> = {
	added: 'Added',
	removed: 'Removed',
	changed: 'Changed',
	unknown: 'Not compared',
};
</script>

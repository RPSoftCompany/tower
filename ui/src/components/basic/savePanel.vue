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
	<!-- Space is reserved, so that the page does not move when the bar appears -->
	<div class="tw:flex tw:items-end tw:justify-center tw:min-h-16 tw:flex-none">
		<transition
			enter-active-class="animated fadeInUp tower-save-bar--animated"
			leave-active-class="animated fadeOut tower-save-bar--animated"
		>
			<div
				v-if="hasErrors || saveEnabled || loading"
				class="tower-save-bar"
				role="status"
			>
				<!-- Same geometry in every state, so Save does not move -->
				<span class="tower-save-bar__lead">
					<q-spinner v-if="loading" size="1rem" />
					<q-icon
						v-else-if="reason && !incomplete"
						class="tower-save-bar__error"
						name="sym_o_error"
					/>
					<span v-else class="tower-save-bar__dot" />
				</span>
				<div class="tower-save-bar__text">
					<div>
						{{
							loading
								? 'Saving changes…'
								: !saveEnabled && reason
									? 'Cannot be saved yet'
									: changeCount
										? `${changeCount} unsaved ${changeCount === 1 ? 'change' : 'changes'}`
										: 'Unsaved changes'
						}}
					</div>
					<div
						v-if="reason && !loading"
						:class="{ 'tower-save-bar__context': incomplete }"
						class="tower-save-bar__reason"
					>
						{{ reason }}
					</div>
					<div v-else-if="context && !loading" class="tower-save-bar__context">
						{{ context }}
					</div>
				</div>
				<q-btn
					v-if="discardable && !loading"
					class="tower-save-bar__discard"
					flat
					label="Discard"
					no-caps
					@click="emit('discard')"
				/>
				<q-btn
					:disable="!saveEnabled || !!reason || loading"
					:label="loading ? 'Saving…' : 'Save changes'"
					class="tower-save-bar__action"
					flat
					no-caps
					@click="emit('saveClicked')"
				/>
			</div>
		</transition>
	</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';

//====================================================
// Props
//====================================================
const props = defineProps<{
	saveEnabled: boolean;
	hasErrors?: boolean;
	errorText?: string;
	blockedText?: string;
	changeCount?: number;
	// Offer to throw the changes away
	discardable?: boolean;
	loading?: boolean;
	// What the changes belong to, such as the base being edited
	context?: string;
	// The reason is missing input of a new entity, not an error yet
	incomplete?: boolean;
}>();
// What stops saving, if anything
const reason = computed(() => {
	if (props.blockedText) {
		return props.blockedText;
	}

	return props.hasErrors ? props.errorText || 'Fix the highlighted fields' : '';
});

//====================================================
// Emits
//====================================================
const emit = defineEmits(['saveClicked', 'discard']);
</script>

<style scoped></style>

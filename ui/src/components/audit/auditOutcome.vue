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
	<!-- The recorded outcome with its code: icon and text, color adds to them -->
	<span
		:class="`tower-audit-outcome--${outcome.tone}`"
		class="tower-audit-outcome"
	>
		<q-icon :name="ICON[outcome.tone]" aria-hidden="true" size="1rem" />
		{{ outcome.text }}
	</span>
	<div v-if="outcome.detail && !inline" class="tower-audit-table__secondary">
		{{ outcome.detail }}
	</div>
	<span v-else-if="outcome.detail" class="tower-audit-table__secondary">
		· {{ outcome.detail }}</span
	>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import {
	AuditEventSummary,
	OutcomeView,
	outcomeOf,
} from 'components/audit/audit';

const props = defineProps<{
	event: Pick<AuditEventSummary, 'status' | 'statusCode'>;
	/** The detail on the same line */
	inline?: boolean;
}>();

const ICON: Record<OutcomeView['tone'], string> = {
	success: 'sym_o_check_circle',
	failure: 'sym_o_cancel',
	mismatch: 'sym_o_warning',
	other: 'sym_o_help',
};

const outcome = computed(() => outcomeOf(props.event));
</script>

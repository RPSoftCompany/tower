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
	<table :aria-busy="loading" class="tower-audit-table">
		<caption class="tw:sr-only">
			Audit events, times in
			{{
				zone
			}}
		</caption>
		<thead>
			<tr>
				<th
					v-for="column of COLUMNS"
					:key="column.sort"
					:aria-sort="ariaSortOf(column.sort)"
					:class="`tower-audit-table__${column.sort}`"
					scope="col"
				>
					<button
						:aria-label="`${column.label}: sort ${nextDirectionOf(column.sort)}`"
						class="tower-audit-table__sort"
						type="button"
						@click="emit('sort', column.sort)"
					>
						{{ column.label }}
						<q-icon
							v-if="view.sort === column.sort"
							:name="
								view.descending ? 'sym_o_arrow_downward' : 'sym_o_arrow_upward'
							"
							aria-hidden="true"
							size="0.875rem"
						/>
					</button>
				</th>
				<slot name="header" />
			</tr>
		</thead>
		<tbody>
			<tr
				v-for="event of events"
				:key="event.id"
				:class="rowClass?.(event)"
				:data-event="event.id"
			>
				<td class="tower-audit-table__date">
					<div class="tower-audit-table__time">
						{{ timeOf(event.date).time }}
					</div>
					<div class="tower-audit-table__secondary">
						{{ timeOf(event.date).date }}
					</div>
				</td>
				<td class="tower-audit-table__user">
					<div
						:class="{ 'tower-audit-table__muted': !userOf(event.user).isName }"
						class="tower-audit-table__name"
					>
						{{ userOf(event.user).text }}
					</div>
					<div
						v-if="userOf(event.user).detail"
						class="tower-audit-table__secondary"
					>
						{{ userOf(event.user).detail }}
					</div>
				</td>
				<td class="tower-audit-table__method">
					<span
						:class="`tower-method--${methodTone(event.method)}`"
						class="tower-method"
						>{{ event.method }}</span
					>
				</td>
				<td class="tower-audit-table__entity">
					<div class="tower-audit-table__resource">
						{{ entityText(event.entity) }}
					</div>
					<div class="tower-audit-table__path tower-mono">{{ event.url }}</div>
				</td>
				<td class="tower-audit-table__outcome">
					<span
						:class="`tower-audit-outcome--${outcomeOf(event).tone}`"
						class="tower-audit-outcome"
					>
						<q-icon
							:name="OUTCOME_ICON[outcomeOf(event).tone]"
							aria-hidden="true"
							size="1rem"
						/>
						{{ outcomeOf(event).text }}
					</span>
					<div
						v-if="outcomeOf(event).detail"
						class="tower-audit-table__secondary"
					>
						{{ outcomeOf(event).detail }}
					</div>
				</td>
				<slot :event="event" name="row" />
			</tr>
		</tbody>
	</table>
</template>

<script lang="ts" setup>
import {
	AuditEventSummary,
	AuditSort,
	AuditView,
	entityText,
	OutcomeView,
	outcomeOf,
	timeOf,
	userOf,
} from 'components/audit/audit';

const props = defineProps<{
	events: AuditEventSummary[];
	view: AuditView;
	loading: boolean;
	zone: string;
	rowClass?: (event: AuditEventSummary) => Record<string, boolean>;
}>();

const emit = defineEmits<{ sort: [sort: AuditSort] }>();

const COLUMNS: Array<{ sort: AuditSort; label: string }> = [
	{ sort: 'date', label: 'Timestamp' },
	{ sort: 'user', label: 'User' },
	{ sort: 'method', label: 'Method' },
	{ sort: 'entity', label: 'Resource' },
	{ sort: 'outcome', label: 'Outcome' },
];

const OUTCOME_ICON: Record<OutcomeView['tone'], string> = {
	success: 'sym_o_check_circle',
	failure: 'sym_o_cancel',
	mismatch: 'sym_o_warning',
	other: 'sym_o_help',
};

const ariaSortOf = (sort: AuditSort) =>
	props.view.sort === sort
		? props.view.descending
			? 'descending'
			: 'ascending'
		: 'none';

// The time is newest first at first; the others alphabetical
const nextDirectionOf = (sort: AuditSort) => {
	if (props.view.sort === sort) {
		return props.view.descending ? 'ascending' : 'descending';
	}

	return sort === 'date' ? 'descending' : 'ascending';
};

const methodTone = (method: string) => {
	if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
		return 'read';
	}

	return method === 'DELETE' ? 'delete' : 'write';
};
</script>

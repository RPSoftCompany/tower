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
	  Compact, the rows are cards: the headings stay for screen readers, as
	  text (Sort by sorts), and explicit roles keep it a table in WebKit
	-->
	<table
		:aria-busy="loading"
		:role="compact ? 'table' : undefined"
		class="tower-audit-table"
	>
		<caption class="tw:sr-only">
			Audit events, times in
			{{
				zone
			}}
		</caption>
		<thead :role="compact ? 'rowgroup' : undefined">
			<tr :role="compact ? 'row' : undefined">
				<th
					v-for="column of COLUMNS"
					:key="column.sort"
					:aria-sort="ariaSortOf(column.sort)"
					:class="`tower-audit-table__${column.sort}`"
					:role="compact ? 'columnheader' : undefined"
					scope="col"
				>
					<template v-if="compact">{{ column.label }}</template>
					<button
						v-else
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
				<th
					:role="compact ? 'columnheader' : undefined"
					class="tower-audit-table__details"
					scope="col"
				>
					<span class="tw:sr-only">Details</span>
				</th>
			</tr>
		</thead>
		<tbody :role="compact ? 'rowgroup' : undefined">
			<!-- A click on a row opens it too; the button is the way for the keyboard -->
			<tr
				v-for="event of events"
				:key="event.id"
				:class="{ 'tower-audit-table__row--selected': event.id === selected }"
				:data-event="event.id"
				:role="compact ? 'row' : undefined"
				class="tower-audit-table__row"
				@click="open(event, $event)"
			>
				<td
					:role="compact ? 'cell' : undefined"
					class="tower-audit-table__date"
				>
					<div class="tower-audit-table__time">
						{{ timeOf(event.date).time }}
					</div>
					<div class="tower-audit-table__secondary">
						{{ timeOf(event.date).date }}
					</div>
				</td>
				<td
					:role="compact ? 'cell' : undefined"
					class="tower-audit-table__user"
				>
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
				<td
					:role="compact ? 'cell' : undefined"
					class="tower-audit-table__method"
				>
					<audit-method :method="event.method" />
				</td>
				<td
					:role="compact ? 'cell' : undefined"
					class="tower-audit-table__entity"
				>
					<div class="tower-audit-table__resource">
						{{ entityText(event.entity) }}
					</div>
					<div class="tower-audit-table__path tower-mono">{{ event.url }}</div>
				</td>
				<td
					:role="compact ? 'cell' : undefined"
					class="tower-audit-table__outcome"
				>
					<audit-outcome :event="event" />
				</td>
				<td
					:role="compact ? 'cell' : undefined"
					class="tower-audit-table__details"
				>
					<q-btn
						:aria-label="`Details of ${event.method} ${event.url}, ${timeOf(event.date).time}`"
						:aria-pressed="event.id === selected"
						:data-details="event.id"
						flat
						icon="sym_o_chevron_right"
						padding="xs"
						@click.stop="emit('open', event)"
					/>
				</td>
			</tr>
		</tbody>
	</table>
</template>

<script lang="ts" setup>
import AuditMethod from 'components/audit/auditMethod.vue';
import AuditOutcome from 'components/audit/auditOutcome.vue';
import {
	AuditEventSummary,
	AuditSort,
	AuditView,
	entityText,
	timeOf,
	userOf,
} from 'components/audit/audit';

const props = defineProps<{
	events: AuditEventSummary[];
	view: AuditView;
	loading: boolean;
	zone: string;
	/** The id of the event in the inspector */
	selected: string;
	/** The rows are cards */
	compact?: boolean;
}>();

const emit = defineEmits<{
	sort: [sort: AuditSort];
	open: [event: AuditEventSummary];
}>();

const COLUMNS: Array<{ sort: AuditSort; label: string }> = [
	{ sort: 'date', label: 'Timestamp' },
	{ sort: 'user', label: 'User' },
	{ sort: 'method', label: 'Method' },
	{ sort: 'entity', label: 'Resource' },
	{ sort: 'outcome', label: 'Outcome' },
];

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

// Selecting text of a row does not open it
const open = (event: AuditEventSummary, click: MouseEvent) => {
	if (
		window.getSelection()?.toString() ||
		(click.target as Element).closest('button, a')
	) {
		return;
	}

	emit('open', event);
};
</script>

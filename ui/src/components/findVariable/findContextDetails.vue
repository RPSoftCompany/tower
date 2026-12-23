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

<!-- The matching variables of the context chosen in the hierarchy: beside it,
     or full screen when narrow (stacked: each variable a card) -->
<template>
	<p v-if="!selected" class="tower-find__note">
		Choose a context to see its matching variables.
	</p>
	<template v-else-if="selected.direct.length === 0">
		<p class="tower-find__path tower-mono">
			{{ path }}
		</p>
		<p class="tower-find__note">
			No matching variable is defined at this level itself.
			{{ selected.belowCount }} matching
			{{ selected.belowCount === 1 ? 'variable is' : 'variables are' }}
			defined below it: expand it to see where.
		</p>
	</template>
	<div
		v-for="found of selected?.direct ?? []"
		:key="found.id"
		class="tower-find__context"
	>
		<div class="tower-find__context-head">
			<div>
				<div class="tower-find__kind">{{ kindText(found.kind) }}</div>
				<div class="tower-find__path tower-mono">
					{{ contextText(found) }}
				</div>
				<div class="tower-find__meta">
					{{ found.variables.length }} matching
					{{ found.variables.length === 1 ? 'variable' : 'variables' }}
				</div>
			</div>
			<q-btn
				:to="linkOf(found)"
				class="tower-btn-secondary"
				flat
				icon="sym_o_open_in_new"
				:label="
					found.kind === 'configuration'
						? 'Open configuration'
						: 'Open constants'
				"
				no-caps
			/>
		</div>
		<table
			:class="{ 'tower-stack-table': stacked }"
			:role="stacked ? 'table' : undefined"
			class="tower-token-table tower-find__table"
		>
			<caption class="tw:sr-only">
				Matching variables of
				{{
					contextText(found)
				}}
			</caption>
			<thead :role="stacked ? 'rowgroup' : undefined">
				<tr :role="stacked ? 'row' : undefined">
					<th :role="stacked ? 'columnheader' : undefined" scope="col">Name</th>
					<th :role="stacked ? 'columnheader' : undefined" scope="col">Type</th>
					<th :role="stacked ? 'columnheader' : undefined" scope="col">
						Value
					</th>
				</tr>
			</thead>
			<tbody :role="stacked ? 'rowgroup' : undefined">
				<tr
					v-for="variable of found.variables"
					:key="variable.name"
					:role="stacked ? 'row' : undefined"
				>
					<th
						:role="stacked ? 'rowheader' : undefined"
						class="tower-find__name"
						scope="row"
					>
						<router-link
							:aria-label="`${variable.name}, open in ${contextText(found)}`"
							:to="linkOf(found, variable.name)"
							class="tower-link tower-mono"
							>{{ variable.name }}</router-link
						>
					</th>
					<td
						:data-label="stacked ? 'Type' : undefined"
						:role="stacked ? 'cell' : undefined"
					>
						{{ typeText(variable.type) }}
					</td>
					<td
						:data-label="stacked ? 'Value' : undefined"
						:role="stacked ? 'cell' : undefined"
						class="tower-find__value"
					>
						<password-mask v-if="variable.type === 'password'" />
						<span v-else class="tower-mono">{{ valueText(variable) }}</span>
					</td>
				</tr>
			</tbody>
		</table>
	</div>
</template>

<script lang="ts" setup>
import PasswordMask from 'components/findVariable/passwordMask.vue';
import {
	contextText,
	kindText,
	linkOf,
	ResultNode,
	typeText,
	valueText,
} from 'components/findVariable/findResults';

defineProps<{
	selected: ResultNode | null;
	/** The path of the context chosen */
	path: string;
	/** Each variable a card, its type and value labelled */
	stacked?: boolean;
}>();
</script>

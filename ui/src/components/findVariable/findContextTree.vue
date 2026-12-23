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

<!-- The contexts that match, as their hierarchy: beside their variables, or
     alone when narrow -->
<template>
	<q-tree
		v-model:expanded="expanded"
		v-model:selected="selected"
		:nodes="tree"
		:virtual-scroll="large"
		:no-transition="large"
		:class="{
			'tower-find__tree--virtual': large,
		}"
		aria-labelledby="tower-find-contexts"
		children-key="children"
		class="tower-tree tower-find__tree"
		label-key="label"
		no-selection-unset
		node-key="id"
	>
		<template #default-header="{ node }">
			<div class="tower-find__node">
				<q-icon
					:name="node.icon"
					aria-hidden="true"
					class="tower-find__node-icon"
					size="1rem"
				/>
				<span
					:class="{ 'tower-find__empty': node.name === EMPTY }"
					class="tower-find__node-label"
				>
					<span class="tw:sr-only">{{ node.base.name }}:</span>
					{{ node.label }}
				</span>
				<span
					v-if="node.directCount > 0"
					class="tower-find__count"
					:title="`${node.directCount} defined here`"
					>{{ node.directCount }}
					<span class="tw:sr-only">defined here</span></span
				>
				<span
					v-if="node.belowCount > 0"
					class="tower-find__below"
					:title="`${node.belowCount} below`"
					>{{ node.belowCount }} below</span
				>
			</div>
		</template>
	</q-tree>
</template>

<script lang="ts" setup>
import { EMPTY } from 'components/navigator/configurationPath';
import { ResultNode } from 'components/findVariable/findResults';

defineProps<{
	tree: Array<ResultNode>;
	/** Many contexts: drawn as they come into view, without transitions */
	large: boolean;
}>();

const expanded = defineModel<Array<string>>('expanded', { required: true });
const selected = defineModel<string | null>('selected', { required: true });
</script>

<!-- The name of a row of a treegrid: the last part of a path, and the whole
     of it where that alone could be mistaken -->
<template>
	<span class="tower-treegrid__name">
		<span class="tower-treegrid__label"
			><span v-if="prefix" class="tower-treegrid__separator">{{ prefix }}</span
			><span v-if="text">{{ text }}</span
			><span v-else class="tower-treegrid__empty">(empty)</span
			><q-tooltip v-if="node.depth > 0" :delay="500" class="tw:max-w-xs">{{
				path
			}}</q-tooltip></span
		>
		<span v-if="count !== undefined" class="tower-treegrid__count"
			>{{ count }}
			<span class="sr-only">{{
				count === 1 ? 'variable' : 'variables'
			}}</span></span
		>
		<span
			v-if="node.depth > 0"
			aria-hidden="true"
			class="tower-treegrid__path"
			>{{ path }}</span
		>
	</span>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { getGroupPath } from 'components/configuration/variableHierarchy';
import type { VariableHierarchyNode } from 'components/configuration/variableHierarchy';

const props = defineProps<{
	node: VariableHierarchyNode<string>;
	/** What the names are split with */
	separator: string | undefined;
	/** Variables in a group */
	count?: number | undefined;
}>();

const path = computed(() =>
	props.node.kind === 'group' ? getGroupPath(props.node) : props.node.name,
);

// Labels below the first level begin with the separator they were split at
const prefix = computed(() =>
	props.node.depth > 0 ? props.separator : undefined,
);
const text = computed(() => props.node.label.slice(prefix.value?.length ?? 0));
</script>

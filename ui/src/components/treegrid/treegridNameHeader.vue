<!-- The heading of the names in a tree of variables, with the buttons of its
     groups -->
<template>
	<div class="tw:flex tw:items-center" role="columnheader">
		<span class="tw:flex-1">Name</span>
		<template v-if="hasGroups">
			<q-btn
				aria-label="Expand all groups"
				flat
				icon="sym_o_unfold_more"
				padding="2px"
				@click="emit('expandAll')"
			>
				<q-tooltip :delay="500">Expand all groups</q-tooltip>
			</q-btn>
			<q-btn
				aria-label="Collapse all groups"
				flat
				icon="sym_o_unfold_less"
				padding="2px"
				@click="emit('collapseAll')"
			>
				<q-tooltip :delay="500">Collapse all groups</q-tooltip>
			</q-btn>
		</template>
	</div>
</template>

<script lang="ts" setup>
defineProps<{ hasGroups: boolean }>();

const emit = defineEmits<{ expandAll: []; collapseAll: [] }>();
</script>

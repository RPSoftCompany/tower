<!--
	The comparison as a tree: one hierarchy of the names of every configuration
	compared, a row for each name and a cell for each configuration. The
	columns are those of the table; stacked, the lines of the stacked view.
-->
<template>
	<div
		:class="{
			'tower-compare-tree--stacked': stacked,
			'tower-compare-tree--wide': scroll,
		}"
		:style="{ '--tower-compare-width': columns.width }"
		class="tower-compare-tree"
	>
		<variable-treegrid
			:ref="(el) => (treegrid = el as unknown as Treegrid | null)"
			:aria-busy="configs.some((el) => el.loading)"
			:columns="configs.length + (stacked ? 1 : 2)"
			:counts="tree.counts.value"
			:expanded="tree.expanded.value"
			label="Variables compared"
			:nodes="tree.nodes.value"
			:separator="grouping.separator.value"
			:stacked="
				stacked
					? { below: Infinity, height: 105 + 31 * configs.length }
					: { below: 0, height: 36 }
			"
			@toggle="(id, open) => tree.setExpanded([id], open)"
		>
			<template #header>
				<div
					v-if="stacked"
					class="tower-table-header tower-compare-tree__names"
				>
					<treegrid-name-header
						class="tw:flex-1"
						:has-groups="tree.hasGroups.value"
						@collapse-all="tree.collapseAll"
						@expand-all="tree.expandAll"
					/>
					<span
						v-for="(config, index) of configs"
						:key="config.id"
						class="sr-only"
						role="columnheader"
						>{{ describe(config, index) }}</span
					>
				</div>
				<compare-header
					v-else
					v-model:dragged="dragged"
					cells
					:compact="compact"
					:configs="configs"
					:scroll="scroll"
					@remove-configuration="emit('removeConfiguration', $event)"
					@switch-places="emit('switchPlaces', $event)"
				>
					<template #name>
						<treegrid-name-header
							class="tower-compare-name"
							:has-groups="tree.hasGroups.value"
							@collapse-all="tree.collapseAll"
							@expand-all="tree.expandAll"
						/>
					</template>
					<template #when="when"><slot name="when" v-bind="when" /></template>
				</compare-header>
			</template>
			<template #variable="{ node }">
				<div v-if="stacked" class="tower-stacked__variable">
					<compare-stacked-variable
						cells
						:row="rowOf(node.name)"
						:show-diff="showDiff"
					>
						<template #name>
							<treegrid-name
								:node="node"
								:separator="grouping.separator.value"
							/>
						</template>
					</compare-stacked-variable>
				</div>
				<div
					v-else
					:class="{ 'tower-compare--scroll': scroll }"
					:style="columns"
					class="tw:grid tw:gap-x-3 tw:px-2"
				>
					<div
						class="tower-compare-cell tower-compare-name fullWordWrap tower-mono"
						role="rowheader"
					>
						<treegrid-name
							class="tower-compare-name__text"
							:node="node"
							:separator="grouping.separator.value"
						/>
					</div>
					<div
						v-for="(config, index) of configs"
						:key="config.id"
						:aria-busy="config.loading || undefined"
						class="tower-compare-cell tw:col-span-2 fullWordWrap tower-mono tw:flex"
						role="gridcell"
					>
						<compare-cell
							v-if="
								!config.loading && config.configuration && dragged !== config.id
							"
							:baseline="configs[0]"
							:config="config"
							:index="index"
							:name="node.name"
							name-empty
							:show-diff="showDiff"
						/>
					</div>
					<div class="tower-compare-cell tower-compare-actions" role="gridcell">
						<actions-button :target="targetOf(node.name)" />
					</div>
				</div>
			</template>
		</variable-treegrid>
	</div>
</template>

<script lang="ts" setup>
import { ArchiveConfig, SwitchPlacesEvent } from 'components/basic/basics';
import CompareCell from 'components/comparison/compareCell.vue';
import CompareHeader from 'components/comparison/compareHeader.vue';
import CompareStackedVariable from 'components/comparison/compareStackedVariable.vue';
import {
	columnsOf,
	compare,
	ComparisonRow,
	describe,
	targetOf,
} from 'components/comparison/comparison';
import type { ComparisonTree } from 'components/comparison/useComparisonTree';
import TreegridName from 'components/treegrid/treegridName.vue';
import TreegridNameHeader from 'components/treegrid/treegridNameHeader.vue';
import type { Treegrid } from 'components/treegrid/useVariableViews';
import VariableTreegrid from 'components/treegrid/variableTreegrid.vue';
import ActionsButton from 'components/variableActions/actionsButton.vue';
import { computed, ref } from 'vue';

const props = defineProps<{
	views: ComparisonTree;
	configs: Array<ArchiveConfig>;
	showDiff?: boolean;
	/** A line for each configuration instead of a column */
	stacked?: boolean;
	/** Readable column widths, scrolled sideways */
	scroll?: boolean;
	/** The letter and the path only in the headings */
	compact?: boolean;
}>();

const emit = defineEmits<{
	removeConfiguration: [id: string];
	switchPlaces: [event: SwitchPlacesEvent];
}>();

defineSlots<{ when?: (config: ArchiveConfig) => unknown }>();

const { grouping, tree, treegrid } = props.views;

const dragged = ref<string>();

const columns = computed(() => columnsOf(props.configs.length, props.scroll));

// Only of the rows drawn
const rowOf = (name: string) =>
	compare([name], props.configs)[0] as ComparisonRow;
</script>

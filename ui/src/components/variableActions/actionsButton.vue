<!-- Opens the menu of a variable or a group. The menu is one for the page
     (useVariableActions.ts), so a row costs only this button. -->
<template>
	<q-btn
		ref="button"
		:aria-expanded="isOpen"
		:aria-label="label"
		aria-haspopup="menu"
		class="tower-actions-button"
		flat
		icon="sym_o_more_vert"
		padding="xs"
		@click="onClick"
	/>
</template>

<script lang="ts" setup>
import {
	computed,
	onBeforeUnmount,
	onMounted,
	shallowRef,
	useTemplateRef,
} from 'vue';
import { getGroupPath } from 'components/configuration/variableHierarchy';
import { useMenuOwner } from './useVariableActions';
import type { ActionTarget } from './useVariableActions';

const props = defineProps<{ target: ActionTarget }>();

const owner = useMenuOwner();
const button = useTemplateRef<{ $el: HTMLElement }>('button');
const element = shallowRef<HTMLElement | null>(null);

const label = computed(() =>
	props.target.kind === 'group'
		? `Actions for group ${getGroupPath(props.target.group)}`
		: `Actions for variable ${props.target.name}`,
);
const isOpen = computed(() => owner?.isOpenAt(element.value) ?? false);

const onClick = () => {
	if (element.value) {
		owner?.toggle(element.value, () => props.target);
	}
};

onMounted(() => (element.value = button.value?.$el ?? null));
onBeforeUnmount(() => {
	if (element.value) {
		owner?.release(element.value);
	}
});
</script>

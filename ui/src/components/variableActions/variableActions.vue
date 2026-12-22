<!-- The one menu and the one details dialog of a page of variables. What they
     show is worked out while they are open. -->
<template>
	<q-menu
		:model-value="menu.open.value"
		:target="menu.anchor.value ?? false"
		anchor="bottom right"
		class="tower-actions-menu"
		no-parent-event
		no-refocus
		self="top right"
		@hide="menu.forget"
		@update:model-value="(open: boolean) => !open && menu.close()"
	>
		<q-list
			v-if="target"
			:aria-label="menuLabel"
			role="menu"
			@keydown="onKeydown"
		>
			<template v-for="(item, index) of items" :key="item.label">
				<q-separator v-if="item.destructive" class="tw:my-1" role="separator" />
				<q-item
					:class="{ 'tower-menu-destructive': item.destructive }"
					:data-autofocus="index === 0 || undefined"
					clickable
					role="menuitem"
					@click="item.action"
				>
					<q-item-section avatar>
						<q-icon :name="item.icon" />
					</q-item-section>
					<q-item-section>{{ item.label }}</q-item-section>
				</q-item>
			</template>
		</q-list>
	</q-menu>
	<variable-details-dialog
		v-model="detailsOpen"
		:details="details"
		@hide="actions.onDetailsClosed"
	/>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { copyToClipboard, useQuasar } from 'quasar';
import { getGroupPath } from 'components/configuration/variableHierarchy';
import VariableDetailsDialog from './variableDetailsDialog.vue';
import type { VariableActions } from './useVariableActions';

const props = defineProps<{ actions: VariableActions }>();

const $q = useQuasar();

const { menu, details, detailsOpen } = props.actions;
const { target } = menu;

const path = computed(() =>
	target.value?.kind === 'group'
		? getGroupPath(target.value.group)
		: (target.value?.name ?? ''),
);
const menuLabel = computed(() =>
	target.value?.kind === 'group'
		? `Actions for group ${path.value}`
		: `Actions for variable ${path.value}`,
);

interface Item {
	label: string;
	icon: string;
	destructive?: boolean;
	action: () => void;
}

const items = computed<Item[]>(() => {
	const about = target.value;
	if (!about) {
		return [];
	}
	if (about.kind === 'group') {
		const { group } = about;
		const nested = group.children.some((el) => el.kind === 'group');
		return [
			...(menu.canAdd()
				? [
						{
							label: 'Add variable',
							icon: 'sym_o_add',
							action: () => void menu.run(() => menu.addTo(group.id)),
						},
					]
				: []),
			...(nested
				? [
						{
							label: 'Expand descendants',
							icon: 'sym_o_unfold_more',
							action: () =>
								void menu.run(() => menu.setDescendants(group, true)),
						},
						{
							label: 'Collapse descendants',
							icon: 'sym_o_unfold_less',
							action: () =>
								void menu.run(() => menu.setDescendants(group, false)),
						},
					]
				: []),
			{
				label: 'Copy group path',
				icon: 'sym_o_content_copy',
				action: () => copy('Group path'),
			},
		];
	}
	const { id, deleted, revert, remove } = about;
	return [
		{
			label: 'Details',
			icon: 'sym_o_info',
			action: () => void menu.run(() => menu.showDetails(id)),
		},
		{
			label: 'Copy variable name',
			icon: 'sym_o_content_copy',
			action: () => copy('Variable name'),
		},
		...(revert
			? [
					{
						label: deleted ? 'Recreate variable' : 'Undo changes',
						icon: 'sym_o_undo',
						action: () => void menu.run(revert),
					},
				]
			: []),
		...(remove
			? [
					{
						label: 'Remove variable',
						icon: 'sym_o_delete',
						destructive: true,
						action: () => void menu.run(remove),
					},
				]
			: []),
	];
});

// At once: a browser allows it only as the answer to a click
const copy = async (what: string) => {
	if (!menu.open.value) {
		return;
	}
	const copied = copyToClipboard(path.value);
	void menu.close();
	try {
		await copied;
		$q.notify({ position: 'top', message: `${what} copied` });
	} catch {
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message: `${what} could not be copied`,
		});
	}
};

function onKeydown(event: KeyboardEvent) {
	const all = [
		...(event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>(
			'[role="menuitem"]',
		),
	];
	const index = all.indexOf(document.activeElement as HTMLElement);
	const last = all.length - 1;
	const next = {
		ArrowDown: index === last ? 0 : index + 1,
		ArrowUp: index <= 0 ? last : index - 1,
		Home: 0,
		End: last,
	}[event.key];
	if (next !== undefined) {
		event.preventDefault();
		all[next]?.focus();
	} else if (event.key === 'Tab') {
		event.preventDefault();
		void menu.close();
	}
}
</script>

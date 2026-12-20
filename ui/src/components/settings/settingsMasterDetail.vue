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

<template>
	<!-- A list of entities and the chosen one: side by side when both fit,
	     in turns otherwise. Both stay mounted, so edits survive resizing. -->
	<div
		ref="root"
		:class="{ 'tower-master-detail--stacked': stacked }"
		class="tower-master-detail"
	>
		<slot name="dialogs" />
		<div v-show="!stacked || !open" class="tower-master-detail__list">
			<slot name="list" />
		</div>
		<section
			v-show="!stacked || open"
			ref="detail"
			:aria-label="detailLabel"
			:class="detailClass"
			class="tower-detail"
			tabindex="-1"
		>
			<q-btn
				v-if="stacked"
				:label="backLabel"
				class="tower-master-detail__back"
				flat
				icon="sym_o_arrow_back"
				no-caps
				@click="back"
			/>
			<slot />
		</section>
	</div>
</template>

<script lang="ts" setup>
import {
	nextTick,
	onBeforeUnmount,
	onMounted,
	provide,
	ref,
	Ref,
	watch,
} from 'vue';
import { useQuasar } from 'quasar';
import { LocationQueryRaw, useRoute, useRouter } from 'vue-router';
import { navigationStore, UnsavedEditor } from 'stores/navigation';
import { itemChangeOnly } from '../../router/item';
import { itemOf, MASTER_DETAIL, SIDE_BY_SIDE } from './masterDetail';

const props = withDefaults(
	defineProps<{
		// The entity shown: its id, 'new' for one being added, or null
		selected: string | null;
		// In turns: the detail is shown instead of the list
		open: boolean;
		// The list is loaded, so that an entity of the address can be found
		ready: boolean;
		// The entity can be shown: it exists, and may be seen
		has: (id: string) => boolean;
		dirty: boolean;
		// The name of the detail, such as User details
		detailLabel: string;
		// Back to the list, such as All users
		backLabel: string;
		// When the entity of an address cannot be shown
		missingText: string;
		// Lets the question of Tower save the changes
		editor?: UnsavedEditor | undefined;
		// Throws the changes away, when the question is answered with Discard
		discard?: (() => void) | undefined;
		// Classes of the detail, besides tower-detail
		detailClass?: string | undefined;
	}>(),
	{ editor: undefined, discard: undefined, detailClass: undefined },
);

const emit = defineEmits<{
	'update:open': [open: boolean];
	'update:stacked': [stacked: boolean];
	// The address asks for another entity: Back, Forward, a link, a reload
	select: [id: string];
}>();

const $q = useQuasar();
const route = useRoute();
const router = useRouter();
const navigationSt = navigationStore();
const path = route.path;

const root: Ref<HTMLElement | null> = ref(null);
const detail: Ref<HTMLElement | null> = ref(null);
const stacked = ref(false);

// An entity of the address, waiting for the list
let waiting: string | null = itemOf(route.query.item);

//====================================================
// Width
//====================================================
const measure = (width: number) => {
	const next = width > 0 && width < SIDE_BY_SIDE;
	if (next !== stacked.value) {
		stacked.value = next;
		emit('update:stacked', next);
	}
};
const observer = new ResizeObserver(([entry]) =>
	measure(entry?.contentRect.width ?? 0),
);

//====================================================
// The address follows what is shown
//====================================================
const wanted = () =>
	(stacked.value && !props.open ? null : props.selected) ?? null;

const queryWith = (item: string | null): LocationQueryRaw => {
	const query: LocationQueryRaw = { ...route.query };
	if (item) {
		query.item = item;
	} else {
		delete query.item;
	}
	return query;
};

// The entity a page chooses by itself when its list arrives: side by side,
// an address without an entity stays so while it is shown
let initial: string | null = null;
watch(
	() => props.ready,
	(ready) => {
		if (ready && !itemOf(route.query.item)) {
			initial = props.selected;
		}
	},
	{ flush: 'post', immediate: true },
);

const write = () => {
	if (waiting || route.path !== path) {
		return;
	}
	const item = wanted();
	if (item === itemOf(route.query.item)) {
		return;
	}
	if (!stacked.value && !itemOf(route.query.item) && item === initial) {
		return;
	}
	// In turns the detail is a screen of its own: Back returns to the list
	if (stacked.value && item) {
		void router.push({ query: queryWith(item) });
	} else {
		void router.replace({ query: queryWith(item) });
	}
};

watch([() => props.selected, () => props.open, stacked], write, {
	flush: 'post',
});

//====================================================
// What is shown follows the address
//====================================================
const resolve = () => {
	if (route.path !== path) {
		return;
	}
	const item = itemOf(route.query.item);
	if (!item) {
		waiting = null;
		if (stacked.value && props.open) {
			emit('update:open', false);
		}
		return;
	}
	if (item === props.selected) {
		waiting = null;
		if (!props.open) {
			emit('update:open', true);
		}
		return;
	}
	if (!props.ready) {
		waiting = item;
		return;
	}
	waiting = null;
	if (props.has(item)) {
		emit('select', item);
		return;
	}
	// Invalid, deleted, or not allowed: the same answer, which tells nothing
	$q.notify({ position: 'top', message: props.missingText });
	void router.replace({ query: queryWith(wanted()) });
};

watch([() => route.query.item, () => props.ready], resolve, {
	immediate: true,
});

// With unsaved changes: showing the list keeps them; another entity is asked
// for by the page, with its own question
const local = (
	to: Parameters<NonNullable<typeof navigationSt.local>>[0],
	from: Parameters<NonNullable<typeof navigationSt.local>>[1],
) => {
	if (from.path !== path || !itemChangeOnly(to, from)) {
		return undefined;
	}
	const item = itemOf(to.query.item);
	if (item === props.selected || (!item && !props.dirty)) {
		return true;
	}
	if (!item) {
		// Back to the list: the question of Tower, which saves or discards first
		navigationSt.guard(props.backLabel.toLowerCase(), () => {
			if (props.dirty) {
				props.discard?.();
			}
			void nextTick(back);
		});
		return false;
	}
	void nextTick(() => emit('select', item));
	return false;
};

//====================================================
// Back to the list
//====================================================
const back = () => {
	const list = router.resolve({ query: queryWith(null) }).fullPath;
	if (window.history.state?.back === list) {
		router.back();
	} else {
		void router.replace({ query: queryWith(null) });
	}
};

// In turns: where the list was, and the focus where it is useful
let listScroll = { page: 0, list: 0 };
const listItems = () =>
	root.value?.querySelector<HTMLElement>('.tower-entity-list__items') ?? null;

watch(
	() => [stacked.value, props.open] as const,
	async ([nowStacked, open], [wasStacked, wasOpen]) => {
		// Resizing moves neither the focus nor the page
		if (!nowStacked || !wasStacked || open === wasOpen) {
			return;
		}
		if (open) {
			listScroll = {
				page: window.scrollY,
				list: listItems()?.scrollTop ?? 0,
			};
			await nextTick();
			window.scrollTo({ top: 0 });
			detail.value?.focus({ preventScroll: true });
			return;
		}
		await nextTick();
		const items = listItems();
		if (items) {
			items.scrollTop = listScroll.list;
		}
		window.scrollTo({ top: listScroll.page });
		const current =
			root.value?.querySelector<HTMLElement>(
				'.tower-entity-item[aria-current="true"]',
			) ?? root.value?.querySelector<HTMLElement>('.tower-entity-list input');
		current?.focus({ preventScroll: true });
	},
);

//====================================================
// Shared with the items and the question
//====================================================
provide(MASTER_DETAIL, {
	dirty: () => props.dirty,
	keep: () => {
		if (stacked.value && props.selected && !props.open) {
			emit('update:open', true);
		}
	},
});

// The detail, for pages that scroll or focus it themselves
defineExpose({ detail });

onMounted(() => {
	if (root.value) {
		measure(root.value.clientWidth);
		observer.observe(root.value);
	}
	navigationSt.local = local;
	if (props.editor) {
		navigationSt.registerEditor(props.editor);
	}
});

onBeforeUnmount(() => {
	observer.disconnect();
	if (navigationSt.local === local) {
		navigationSt.local = null;
	}
	if (props.editor) {
		navigationSt.unregisterEditor(props.editor);
	}
});
</script>

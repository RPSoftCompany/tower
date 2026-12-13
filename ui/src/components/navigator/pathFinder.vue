<template>
	<!-- Find path: saved configurations and levels of constants, by value -->
	<q-dialog v-model="finder.open" no-focus position="top" @hide="reset">
		<q-card
			:aria-labelledby="`${id}-title`"
			class="tower-finder tw:w-160 tw:max-w-full"
			role="dialog"
		>
			<div class="tower-finder__head">
				<h2 :id="`${id}-title`" class="tower-finder__title">Find path</h2>
				<segmented-control
					v-if="!finder.target"
					v-model="kind"
					:options="kinds"
					label="What to find"
				/>
				<span v-else class="tower-finder__scope">Configurations only</span>
			</div>
			<div class="tower-finder__field">
				<q-input
					v-model="query"
					:aria-activedescendant="
						active >= 0 && options.length > 0
							? `${id}-option-${active}`
							: undefined
					"
					:aria-controls="`${id}-list`"
					:aria-describedby="`${id}-help`"
					:aria-expanded="options.length > 0"
					aria-autocomplete="list"
					autocomplete="off"
					:for="`${id}-field`"
					dense
					label="Values or base names"
					outlined
					role="combobox"
					spellcheck="false"
					@keydown="onKeydown"
				>
					<template #prepend>
						<q-icon name="sym_o_search" size="1.125rem" />
					</template>
				</q-input>
				<p :id="`${id}-help`" class="tower-finder__help">
					Every word must match a value or a base name. Write
					<code>base:value</code> to match one base only.
				</p>
			</div>

			<div
				v-if="state !== 'idle' || options.length > 0 || preferencesSt.error"
				class="tower-finder__results"
			>
				<div
					v-if="state === 'loading' && items.length === 0"
					class="tower-finder__note"
				>
					<q-spinner size="1rem" /> Searching
				</div>
				<div v-else-if="state === 'error'" class="tower-finder__note">
					<q-icon
						class="tower-finder__error"
						name="sym_o_error"
						size="1.125rem"
					/>
					The paths could not be searched.
					<q-btn
						class="tower-link-btn"
						flat
						label="Try again"
						no-caps
						@click="search"
					/>
				</div>
				<div
					v-else-if="state === 'done' && items.length === 0"
					class="tower-finder__note"
				>
					No saved path matches “{{ searched }}”.
				</div>
				<div
					v-else-if="state === 'idle' && preferencesSt.error"
					class="tower-finder__note"
				>
					<q-icon
						class="tower-finder__error"
						name="sym_o_error"
						size="1.125rem"
					/>
					Pinned and recent paths could not be loaded.
					<q-btn
						class="tower-link-btn"
						flat
						label="Try again"
						no-caps
						@click="preferencesSt.load(towerAxios)"
					/>
				</div>
				<div
					v-show="options.length > 0"
					:id="`${id}-list`"
					:aria-label="
						state === 'idle'
							? 'Pinned and recent paths'
							: `Paths matching ${searched}`
					"
					class="tower-finder__list"
					role="listbox"
				>
					<div
						v-for="group of groups"
						:key="group.label"
						:aria-labelledby="group.label ? `${id}-${group.label}` : undefined"
						role="group"
					>
						<div
							v-if="group.label"
							:id="`${id}-${group.label}`"
							class="tower-finder__group"
						>
							{{ group.label }}
						</div>
						<div
							v-for="entry of group.entries"
							:id="`${id}-option-${entry.index}`"
							:key="keyOf(entry.item)"
							:aria-selected="entry.index === active"
							:class="{
								'tower-finder__option--active': entry.index === active,
							}"
							class="tower-finder__option"
							role="option"
							@click="open(entry.item)"
							@mousemove="active = entry.index"
						>
							<q-icon
								:name="
									entry.item.kind === 'constants'
										? 'sym_o_data_object'
										: 'sym_o_settings'
								"
								class="tower-finder__kind-icon"
								size="1.125rem"
							/>
							<span class="tower-finder__body">
								<span class="tower-finder__path">
									<span
										v-for="segment of entry.item.path"
										:key="segment.base"
										class="tower-finder__segment"
									>
										<span class="tower-finder__base">{{ segment.base }}</span>
										<span
											:class="{
												'tower-finder__value--empty': segment.value === EMPTY,
											}"
											class="tower-finder__value"
											>{{ valueText(segment.value) }}</span
										>
									</span>
								</span>
								<span class="tower-finder__meta">
									{{
										entry.item.kind === 'constants'
											? 'Constants'
											: 'Configuration'
									}}
									<template v-if="entry.item.version">
										· #{{ entry.item.version }}</template
									>
									<template v-if="entry.item.variables !== undefined">
										· {{ entry.item.variables }}
										{{ entry.item.variables === 1 ? 'variable' : 'variables' }}
									</template>
								</span>
							</span>
						</div>
					</div>
				</div>
				<p v-if="more && items.length > 0" class="tower-finder__note">
					Only the first {{ items.length }} are shown. Add words to narrow the
					search.
				</p>
			</div>
			<div class="tw:sr-only" role="status">{{ announcement }}</div>
		</q-card>
	</q-dialog>
</template>

<script lang="ts" setup>
import { computed, nextTick, ref, useId, watch } from 'vue';
import { useRouter } from 'vue-router';
import { towerAxios } from 'boot/axios';
import { pathFinderStore } from 'stores/pathFinder';
import { pathPreferencesStore, samePath } from 'stores/pathPreferences';
import SegmentedControl from 'components/basic/segmentedControl.vue';
import {
	EMPTY,
	urlOf,
	valueText,
} from 'components/navigator/configurationPath';

interface FoundPath {
	kind: 'configuration' | 'constants';
	path: Array<{ base: string; value: string }>;
	variables?: number;
	version?: number;
}

const DELAY = 200;

const finder = pathFinderStore();
const router = useRouter();
const id = useId();

const kinds = [
	{ label: 'All', value: 'all' },
	{ label: 'Configurations', value: 'configuration' },
	{ label: 'Constants', value: 'constants' },
];

const query = ref('');
const kind = ref('all');
const items = ref<FoundPath[]>([]);
const more = ref(false);
const active = ref(-1);
const searched = ref('');
const state = ref<'idle' | 'loading' | 'done' | 'error'>('idle');

const preferencesSt = pathPreferencesStore();

// On Archive pages only configurations can be chosen
const effectiveKind = computed(() =>
	finder.target ? 'configuration' : kind.value,
);

const ofKind = (item: FoundPath) =>
	effectiveKind.value === 'all' || item.kind === effectiveKind.value;

// Nothing typed: the pinned paths, then the recent ones not pinned
const groups = computed(() => {
	let index = 0;
	const entries = (list: FoundPath[]) =>
		list.map((item) => ({ item, index: index++ }));
	if (state.value !== 'idle') {
		return [{ label: '', entries: entries(items.value) }];
	}
	const pinned = preferencesSt.pinned.filter(ofKind);
	const recent = preferencesSt.recent
		.filter(ofKind)
		.filter((el) => !pinned.some((pin) => samePath(pin.path, el.path)));
	return [
		{ label: 'Pinned', entries: entries(pinned) },
		{ label: 'Recent', entries: entries(recent) },
	].filter((el) => el.entries.length > 0);
});

const options = computed(() =>
	groups.value.flatMap((el) => el.entries.map((entry) => entry.item)),
);

let timer: ReturnType<typeof setTimeout> | undefined;
let controller: AbortController | undefined;

const keyOf = (item: FoundPath) => `${item.kind}:${JSON.stringify(item.path)}`;

const announcement = computed(() => {
	if (state.value === 'loading') {
		return 'Searching';
	}
	if (state.value === 'error') {
		return 'The paths could not be searched.';
	}
	if (state.value === 'done') {
		const count = items.value.length;
		return count === 0
			? 'No saved path matches.'
			: `${count}${more.value ? ' or more' : ''} ${count === 1 ? 'path' : 'paths'} found.`;
	}
	return '';
});

const search = async () => {
	const q = query.value.trim();
	controller?.abort();
	if (!q) {
		items.value = [];
		more.value = false;
		active.value = -1;
		state.value = 'idle';
		return;
	}
	controller = new AbortController();
	const signal = controller.signal;
	state.value = 'loading';
	try {
		const response = await towerAxios.get('/configurations/paths', {
			params: { q, kind: effectiveKind.value, limit: 20 },
			signal,
		});
		items.value = response.data.items;
		more.value = response.data.more;
		searched.value = q;
		active.value = items.value.length > 0 ? 0 : -1;
		state.value = 'done';
	} catch (e) {
		if (!signal.aborted) {
			items.value = [];
			state.value = 'error';
		}
	}
};

watch([query, kind], () => {
	clearTimeout(timer);
	timer = setTimeout(search, DELAY);
});

// Focused at once, not after the dialog's transition: typing right after
// Ctrl+K is kept
watch(
	() => finder.open,
	(value) => {
		if (value) {
			void preferencesSt.load(towerAxios);
			void nextTick(() => document.getElementById(`${id}-field`)?.focus());
		}
	},
);

const open = (item: FoundPath) => {
	finder.open = false;
	if (finder.target) {
		finder.target.choose(item.path);
		return;
	}
	const url = urlOf(item.path.map((el) => ({ name: el.value })));
	void router.push(`/configuration${url}`);
};

const onKeydown = (event: KeyboardEvent) => {
	const count = options.value.length;
	if (event.key === 'ArrowDown' && count > 0) {
		active.value = (active.value + 1) % count;
	} else if (event.key === 'ArrowUp' && count > 0) {
		active.value = (active.value - 1 + count) % count;
	} else if (event.key === 'Enter' && active.value >= 0 && count > 0) {
		open(options.value[active.value]!);
	} else {
		return;
	}
	event.preventDefault();
	void nextTick(() =>
		document
			.getElementById(`${id}-option-${active.value}`)
			?.scrollIntoView({ block: 'nearest' }),
	);
};

// Opened again, it starts empty
const reset = () => {
	clearTimeout(timer);
	controller?.abort();
	query.value = '';
	items.value = [];
	more.value = false;
	active.value = -1;
	state.value = 'idle';
};
</script>
